import { DateTime } from 'luxon'
import { z } from 'zod'
import type { Data, Task } from './types'

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const hours = { start: clock, end: clock }
const day = z.number().int().min(0).max(7)
const range = z.strictObject({ weekday: day, ...hours })
export const studySchema = z.strictObject({
  // Weekday 0 means every day. The other values use Luxon's Monday-first order.
  free: z
    .array(range.refine((r) => r.start < r.end))
    .min(1)
    .max(20),
  busy: z
    .array(
      range
        .extend({ reason: z.enum(['Class', 'Sleep', 'Other']) })
        .refine((r) => r.start !== r.end),
    )
    .max(40),
  focus: z.number().int().min(10).max(180),
  pause: z.number().int().min(0).max(60),
  minutes: z.record(z.string(), z.number().int().min(1).max(6000)),
  fixed: z
    .array(
      z
        .strictObject({
          taskId: z.string(),
          start: z.number().int().nonnegative().max(8640000000000000),
          end: z.number().int().nonnegative().max(8640000000000000),
          completed: z.boolean().optional(),
        })
        .refine((b) => b.end > b.start && b.end - b.start <= 180 * 60_000),
    )
    .max(2000),
})
export type StudyPlan = z.infer<typeof studySchema>
export type Session = StudyPlan['fixed'][number]
type Period = Pick<Session, 'start' | 'end'>
const minute = 60_000
const days = 14
const duration = (p: Period) => Math.round((p.end - p.start) / minute)
const overlap = (a: Period, b: Period) => a.start < b.end && a.end > b.start

export function initialStudy(): StudyPlan {
  return {
    free: [{ start: '19:00', end: '21:00', weekday: 0 }],
    busy: [],
    focus: 45,
    pause: 5,
    minutes: {},
    fixed: [],
  }
}

function windows(ranges: StudyPlan['free'], today: DateTime) {
  const times: Period[] = []
  for (let index = -1; index < days; index++) {
    const date = today.plus({ days: index })
    for (const row of ranges) {
      if (row.weekday && date.weekday !== row.weekday) continue
      const next = row.end < row.start ? date.plus({ days: 1 }) : date
      const at = (when: DateTime, hm: string) =>
        DateTime.fromISO(when.toISODate() + 'T' + hm, { zone: date.zone })
      const start = at(date, row.start),
        end = at(next, row.end)
      if (start.isValid && end.isValid && start < end)
        times.push({ start: start.toMillis(), end: end.toMillis() })
    }
  }
  return times.sort((a, b) => a.start - b.start)
}

function cutoff(task: Task, zone: string) {
  // Today is not a safe study day if the instructor gave no time.
  if (!task.due) return NaN
  return DateTime.fromISO(task.due, { zone }).toMillis()
}

function subtract(periods: Period[], blocked: Period, pad = 0) {
  const start = blocked.start - pad,
    end = blocked.end + pad
  return periods.flatMap((p) => {
    if (!overlap(p, { start, end })) return [p]
    const pieces: Period[] = []
    if (p.start < start) pieces.push({ start: p.start, end: start })
    if (p.end > end) pieces.push({ start: end, end: p.end })
    return pieces
  })
}

export interface Schedule {
  sessions: (Session & { locked: boolean; conflict?: boolean })[]
  shortfalls: { taskId: string; minutes: number; reason: 'missing' | 'later' | 'short' }[]
}

// A projection is derived, never persisted over a personal commitment. A
// deadline edit or feed refresh therefore changes only unlocked future work.
export function studySchedule(data: Data, courseId: string, now: number): Schedule {
  const result: Schedule = { sessions: [], shortfalls: [] }
  const start = Math.ceil(now / minute) * minute
  const demo = !!data.courses.find((s) => s.id === courseId)?.demo
  const courses = data.courses.filter((c) => c.study && !!c.demo === demo)
  const plans = new Map(courses.map((c) => [c.id, c.study!]))
  const allowed = new Map<string, Period[]>()
  const occupied: Period[] = []
  const zones = new Map(data.courses.map((c) => [c.id, c.zone || DateTime.local().zoneName]))
  const tasks = data.tasks.filter((t) => !!t.demo === demo && !t.cancelled)
  for (const t of tasks) {
    if (!['Final', 'Midterm', 'Quiz'].includes(t.kind) || !t.due) continue
    const zone = zones.get(t.courseId)!
    const from = cutoff(t, zone)
    const until = t.end
      ? Date.parse(t.end)
      : DateTime.fromMillis(from, { zone }).endOf('day').toMillis() + 1
    if (Number.isFinite(from) && until > start) occupied.push({ start: from, end: until })
  }
  const fixed = courses.flatMap((c) => c.study!.fixed)
  for (const c of courses) {
    const today = DateTime.fromMillis(start, { zone: zones.get(c.id) }).startOf('day')
    const plan = plans.get(c.id)!
    let free = windows(plan.free, today).filter((p) => p.end > start)
    for (const busy of [...windows(plan.busy, today), ...occupied]) free = subtract(free, busy)
    if (c.id === courseId)
      for (const b of plan.fixed) {
        const t = tasks.find((t) => t.id === b.taskId)
        if (!t && !b.completed) continue
        const conflict =
          !b.completed &&
          (!t ||
            b.end > cutoff(t, zones.get(c.id)!) ||
            b.end <= start ||
            !free.some((p) => p.start <= b.start && p.end >= b.end) ||
            fixed.some((other) => other !== b && overlap(b, other)))
        result.sessions.push({ ...b, locked: true, conflict })
      }
    for (const b of fixed) free = subtract(free, b, plan.pause * minute)
    allowed.set(c.id, free)
  }
  // Earliest deadline first. Courses compete for the same minutes, even if
  // they were configured in different time zones.
  const candidates = tasks
    .filter((t) => !t.done && !t.confirmed && plans.get(t.courseId)?.minutes[t.id])
    .map((t) => ({ task: t, due: cutoff(t, zones.get(t.courseId)!) }))
    .sort(
      (a, b) =>
        (a.due || Infinity) - (b.due || Infinity) || a.task.title.localeCompare(b.task.title),
    )
  for (const { task, due } of candidates) {
    const plan = plans.get(task.courseId)!
    const local = task.courseId === courseId
    let left = plan.minutes[task.id]
    for (const b of plan.fixed)
      if (b.taskId === task.id && (b.completed || (b.end > start && b.end <= due)))
        left -= duration(b)
    while (left > 0 && Number.isFinite(due)) {
      const slot = allowed
        .get(task.courseId)!
        .find((p) => Math.min(due, p.end) - Math.max(p.start, start) >= minute)
      if (!slot) break
      const from = Math.max(slot.start, start)
      const amount = Math.min(
        left,
        plan.focus,
        Math.floor((Math.min(slot.end, due) - from) / minute),
      )
      const block = { taskId: task.id, start: from, end: from + amount * minute }
      if (local) result.sessions.push({ ...block, locked: false })
      left -= amount
      for (const [id, windows] of allowed) {
        allowed.set(
          id,
          subtract(windows, block, Math.max(plan.pause, plans.get(id)!.pause) * minute),
        )
      }
    }
    if (local && left > 0)
      result.shortfalls.push({
        taskId: task.id,
        minutes: left,
        reason: !Number.isFinite(due)
          ? 'missing'
          : due > start + days * 86400000
            ? 'later'
            : 'short',
      })
  }
  result.sessions.sort((a, b) => a.start - b.start)
  return result
}
