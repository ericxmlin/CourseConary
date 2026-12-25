import { DateTime } from 'luxon'
import type { Task } from './types'

// Date-only values are local calendar dates. They have no instant, so they
// should neither move across zones nor trigger an alarm at midnight.
const dateOnly = (due: string) => /^\d{4}-\d{2}-\d{2}$/.test(due)
const local = (due: string) => DateTime.fromISO(due, { locale: 'en-US' })

export function dayOf(due: string): string {
  return dateOnly(due) ? due : (local(due).toISODate() ?? '')
}

export function clock(due: string): string {
  if (dateOnly(due)) return 'Time TBD'
  const dt = local(due)
  return dt.toFormat(dt.second ? 'h:mm:ss a ZZZZ' : 'h:mm a ZZZZ')
}

export function formatDue(due: string): string {
  if (!due) return 'No deadline'
  const dt = local(due)
  const date = dt.toFormat(dt.year === DateTime.now().year ? 'ccc, LLL d' : 'ccc, LLL d, yyyy')
  return `${date}, ${clock(due)}`
}

export function remaining(due: string, now: number): string {
  if (dateOnly(due)) return 'Time TBD'
  const delta = Date.parse(due) - now
  if (!delta) return 'Due now'
  const minutes = Math.floor(Math.abs(delta) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes / 60) % 24
  const parts = days
    ? [`${days}d`, hours && `${hours}h`]
    : [hours && `${hours}h`, minutes % 60 && `${minutes % 60}m`]
  const duration = parts.filter(Boolean).join(' ') || '<1m'
  return `${duration} ${delta < 0 ? 'overdue' : 'left'}`
}

export function groupOf(due: string, now: number) {
  if (!due) return 'Undated'
  const today = DateTime.fromMillis(now).startOf('day')
  const dt = local(due)
  if (dateOnly(due) ? dt < today : dt.toMillis() < now) return 'Overdue'
  // Count calendar days, not 24-hour intervals, across DST transitions.
  if (dt < today.plus({ days: 1 })) return 'Today'
  if (dt < today.plus({ days: 2 })) return 'Tomorrow'
  if (dt < today.plus({ days: 8 })) return 'Upcoming'
  return 'Later'
}

export function compareTasks(a: Task, b: Task): number {
  if (!a.due || !b.due) return Number(!a.due) - Number(!b.due)
  // Unknown times come after known times for the same day only.
  if (dateOnly(a.due) || dateOnly(b.due)) {
    return (
      dayOf(a.due).localeCompare(dayOf(b.due)) ||
      Number(dateOnly(a.due)) - Number(dateOnly(b.due)) ||
      a.title.localeCompare(b.title)
    )
  }
  return Date.parse(a.due) - Date.parse(b.due) || a.title.localeCompare(b.title)
}

// Derive the active lead from the current schedule on every read. This makes
// edits/reschedules effective immediately without retaining stale alarms.
export function reminderLead(task: Task, leads: number[], now: number): number | undefined {
  if (!task.due || task.cancelled || task.done || task.confirmed || dateOnly(task.due)) return
  const delta = Date.parse(task.due) - now
  if (delta < 0) return
  const lead = Math.min(...leads.filter((minutes) => delta <= minutes * 60_000))
  return Number.isFinite(lead) ? lead : undefined
}

export function reminders(tasks: Task[], leads: number[], now: number): Task[] {
  const active = new Map<string, Task>()
  for (const task of tasks) {
    if (reminderLead(task, leads, now) !== undefined) active.set(task.id, task)
  }
  return [...active.values()].sort(compareTasks)
}
