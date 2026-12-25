import { DateTime } from 'luxon'
import type { Data, Task } from './types'

export function webLink(value?: string) {
  if (!value) return
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password)
      return url.href
  } catch {
    /* show validation in the form */
  }
}

export function localField(value?: string) {
  if (!value || value.length === 10) return value ?? ''
  return DateTime.fromISO(value).toFormat("yyyy-MM-dd'T'HH:mm:ss").replace(/:00$/, '')
}

// Preserve imported offsets and precision if a local wall time wasn't edited.
export function toInstant(value: string, original?: string) {
  if (original && localField(original) === value) return original
  const date = DateTime.fromISO(value)
  if (!date.isValid || date.toFormat("yyyy-MM-dd'T'HH:mm") !== value.slice(0, 16))
    throw new Error('That local time does not exist. Check the date and daylight saving time.')
  if (date.getPossibleOffsets().length > 1)
    throw new Error(
      'That time occurs twice during the clock change. Choose an unambiguous time or import a timestamp with an offset.',
    )
  return date.toISO()!
}

export function reschedule(data: Data, task: Task): Data {
  const old = data.tasks.find((t) => t.id === task.id)
  const moved =
    old &&
    old.due !== task.due &&
    (old.due.length !== 10 && task.due.length !== 10
      ? Date.parse(old.due) !== Date.parse(task.due)
      : old.due !== task.due)
  return {
    ...data,
    started: true,
    tasks: [task, ...data.tasks.filter((t) => t.id !== task.id)],
    changes: moved
      ? [
          { taskId: task.id, before: old.due, after: task.due, at: new Date().toISOString() },
          ...data.changes,
        ]
      : data.changes,
  }
}
