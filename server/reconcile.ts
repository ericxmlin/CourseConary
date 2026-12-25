import { findMatch, type Candidate } from '../lib/imports'
import { reschedule } from '../lib/fields'
import type { Data, Task, Source } from '../lib/types'
import type { Feed } from './sync'
import { PublicError } from './store'

export interface Review {
  key: string
  task: Task
  reason: string
  matches: string[]
}
const matches = (a: Source, b: Source) =>
  !!a.connectionId && a.connectionId === b.connectionId && a.externalId === b.externalId
const match = (t: Task, s: Source) => t.sources.find((p) => matches(p, s))
const manualDate = (t: Task) =>
  t.sources.some((s) => s.syncedDue !== undefined && s.syncedDue !== t.due)
const dateReview = 'The source deadline changed. Your chosen deadline was kept for review.'
function update(
  data: Data,
  t: Task,
  old?: Task,
  active?: ReadonlySet<string>,
  decision: 'automatic' | 'accept' | 'keep' | 'correct' = 'automatic',
) {
  const incoming = t.sources[0]
  if (!old) {
    incoming.syncedDue = decision === 'correct' ? null : t.due
    return reschedule(data, t)
  }
  const sources = [...old.sources]
  for (const s of t.sources) {
    const index = sources.findIndex((x) => matches(x, s))
    if (index < 0) sources.push(s)
    else {
      const prev = sources[index]
      if (
        (prev.url && s.url && prev.url !== s.url) ||
        (prev.submissionUrl && s.submissionUrl && prev.submissionUrl !== s.submissionUrl)
      ) {
        sources.push({
          type: 'Manual',
          name: 'Previous link',
          url: prev.url,
          submissionUrl: prev.submissionUrl,
        })
      }
      sources[index] = {
        ...s,
        url: s.url || prev.url,
        submissionUrl: s.submissionUrl || prev.submissionUrl,
        submitted: s.submitted ?? prev.submitted,
        syncedDue: prev.syncedDue,
      }
    }
  }
  // Keep disconnected sources as historical evidence. Only an active
  // personal deadline can take precedence over a general calendar date.
  const otherOverride =
    !incoming.personal &&
    old.sources.some(
      (s) =>
        s.personal &&
        s.connectionId &&
        (!active || active.has(s.connectionId)) &&
        !matches(s, incoming),
    )
  const retain =
    decision === 'keep' ||
    (decision === 'automatic' && manualDate(old)) ||
    (decision !== 'correct' && otherOverride)
  const due = retain ? old.due : t.due || old.due
  // Only the source that set the deadline has a marker. A later edit of
  // task.due in the planner also counts as a student-selected date.
  if ((!retain && t.due) || decision === 'keep') {
    const marker = decision === 'correct' || decision === 'keep' ? null : due
    for (const [i, source] of sources.entries()) {
      if (matches(source, incoming)) sources[i] = { ...source, syncedDue: marker }
      else if (source.syncedDue !== undefined) sources[i] = { ...source, syncedDue: undefined }
    }
  }
  return reschedule(data, {
    ...old,
    ...t,
    id: old.id,
    notes: old.notes,
    done: old.done,
    confirmed:
      incoming.type === 'Canvas'
        ? (incoming.submitted ?? (t.confirmed || old.confirmed))
        : old.confirmed,
    cancelled: t.cancelled ?? (old.cancelled ? false : old.cancelled),
    due,
    sources,
    end: retain ? old.end : t.end || (due === old.due ? old.end : undefined),
    location: t.location || old.location,
    late: t.late || old.late,
  })
}
export function resolve(
  data: Data,
  feed: Feed,
  key: string,
  choice: string,
  keepDate: boolean,
  due?: string,
  active?: ReadonlySet<string>,
) {
  const row = feed.review?.find((r) => r.key === key)
  if (!row) throw new PublicError('That review has already been handled.')
  let next = data
  if (choice !== 'ignore') {
    const old = data.tasks.find(
      (t) => t.id === choice && row.matches.includes(t.id) && t.courseId === row.task.courseId,
    )
    if (!old && choice !== 'new') throw new PublicError('Choose a matching assignment.')
    if (!old && data.tasks.some((t) => match(t, row.task.sources[0])))
      throw new PublicError('Update the existing item.')
    if (due) row.task.due = due
    next = update(
      data,
      row.task,
      old,
      active,
      keepDate && old ? 'keep' : due ? 'correct' : 'accept',
    )
  }
  feed.review = feed.review!.filter((r) => r !== row)
  feed.pending = feed.review.length
  return next
}

// Work on the latest account version after I/O. Neither absence nor a partial
// result is evidence of completion or permission to delete a student's work.
export function reconcile(data: Data, feed: Feed, rows: Candidate[], active?: ReadonlySet<string>) {
  feed.added = 0
  feed.changed = 0
  const review = new Map((feed.review || []).map((r) => [r.key, r]))
  const seen = new Set<string>()
  for (const { task, warnings } of rows) {
    const s = task.sources[0]
    if (!s?.externalId || !data.courses.some((c) => c.id === task.courseId && !c.demo)) continue
    s.connectionId = feed.id
    const key = s.externalId
    seen.add(key)
    const old = data.tasks.find((t) => match(t, s))
    const previous = old && match(old, s)
    if (previous && (previous.sequence ?? 0) > (s.sequence ?? 0)) continue
    if (task.cancelled) {
      review.delete(key)
      if (old && !old.cancelled) {
        if (
          old.sources.some(
            (p) =>
              p.connectionId &&
              p.connectionId !== feed.id &&
              (!active || active.has(p.connectionId)),
          )
        ) {
          review.set(key, {
            task: { ...old, cancelled: true, sources: [s] },
            reason: 'One source cancelled this item. Check the other sources.',
            matches: [old.id],
            key,
          })
        } else {
          data = {
            ...data,
            tasks: data.tasks.map((t) =>
              t === old
                ? {
                    ...old,
                    cancelled: true,
                    sources: old.sources.map((p) =>
                      matches(p, s) ? { ...p, sequence: s.sequence } : p,
                    ),
                  }
                : t,
            ),
          }
          feed.changed++
        }
      }
      continue
    }
    if (!task.title) continue
    const issue = warnings.filter((w) => !w.startsWith('Time TBD')).join(' ')
    const possible = old
      ? [old]
      : findMatch(data.tasks, task).possible.filter(
          (t) => !t.sources.some((p) => p.connectionId === feed.id),
        )
    if (issue || (!old && possible.length)) {
      review.set(key, {
        key,
        task,
        reason: issue || 'Possible duplicate. Compare the deadlines before merging.',
        matches: possible.map((t) => t.id),
      })
      continue
    }
    if (
      old &&
      manualDate(old) &&
      task.due &&
      task.due !== old.due &&
      (previous?.originalTime !== s.originalTime || review.get(key)?.reason === dateReview)
    ) {
      review.set(key, { key, task, reason: dateReview, matches: [old.id] })
    } else review.delete(key)
    const next = update(data, task, old, active)
    if (!old) feed.added++
    else if (JSON.stringify(next.tasks[0]) !== JSON.stringify(old)) feed.changed++
    data = next
  }
  if (feed.kind === 'calendar')
    for (const t of data.tasks) {
      const s = t.sources.find((s) => s.connectionId === feed.id)
      if (!s?.externalId || t.cancelled || seen.has(s.externalId)) continue
      review.set(s.externalId, {
        key: s.externalId,
        task: { ...t, sources: [s] },
        reason: 'Missing from this calendar window. Kept on your schedule.',
        matches: [t.id],
      })
    }
  feed.review = [...review.values()]
  feed.pending = review.size
  return data
}
