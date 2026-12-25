import type { ParsedComponents } from 'chrono-node'
import { parse } from 'chrono-node/en'
import ICAL from 'ical.js'
import { DateTime, FixedOffsetZone } from 'luxon'
import { reschedule, webLink } from './fields'
import { isPrivateUrl } from './course'
import type { Data, Kind, Source, Task } from './types'

export interface Candidate {
  task: Task
  warnings: string[]
  courseCode?: string
}

function kindOf(title: string): Kind {
  if (/\bproject\b/i.test(title)) return 'Project'
  if (/\bmid[- ]?term\b/i.test(title)) return 'Midterm'
  if (/\bfinals?(?: exam)?\b/i.test(title)) return 'Final'
  if (/\bquiz\b/i.test(title)) return 'Quiz'
  return 'Assignment'
}

function titleAndCourse(text: string) {
  const match = text.match(/\b([A-Z]{2,8})[ -]?(\d{2,4}[A-Z]?)\b/)
  if (
    !match ||
    /^(HW|HOMEWORK|LAB|ROOM|QUIZ|EXAM|PROJECT|DUE|FINAL|UNIT|MIDTERM|CHAPTER|WEEK|LESSON|MODULE)$/.test(
      match[1],
    )
  ) {
    return { title: text.trim() }
  }
  const title = text
    .replace(match[0], '')
    .replace(/\[\s*\]|\(\s*\)/g, '')
    .trim()
  return {
    title: title.replace(/^[\s:–—|-]+|[\s:–—|-]+$/g, ''),
    courseCode: match[1] + ' ' + match[2],
  }
}

function candidate(text: string, due: string, source: Source, warnings: string[]): Candidate {
  const { title, courseCode } = titleAndCourse(text)
  if (!title) warnings.push('Enter the event title.')
  if (!due) warnings.push('Enter a valid date.')
  else if (due.length === 10) warnings.push('Time TBD. Verify the time before setting reminders.')
  return {
    courseCode,
    warnings,
    task: {
      id: crypto.randomUUID(),
      title,
      due,
      kind: kindOf(title),
      courseId: '',
      sources: [source],
      notes: '',
      done: false,
      confirmed: false,
    },
  }
}

function readTime(raw: string, zone: string, warnings: string[]) {
  if (!raw) return ''
  const dateOnly = raw.length === 10
  const parsed = DateTime.fromISO(raw, { zone: dateOnly ? 'UTC' : zone })
  if (!parsed.isValid) {
    warnings.push(`Check “${raw}” (${zone}). The date or time zone could not be read.`)
    return ''
  }
  if (dateOnly) return parsed.toISODate()
  // Luxon shifts a nonexistent wall time forward during the spring DST change.
  if (!raw.startsWith(parsed.toFormat("yyyy-MM-dd'T'HH:mm"))) {
    warnings.push(`“${raw}” is not a valid local time in ${zone}.`)
    return ''
  }
  const offsets = parsed.getPossibleOffsets()
  if (offsets.length > 1) {
    warnings.push(`“${raw}” occurs twice in ${zone}. Check the daylight saving offset.`)
    // RFC 5545 §3.3.5 specifies the first occurrence of a repeated wall time.
    return DateTime.min(...offsets)!.toISO()
  }
  return parsed.toISO()
}

type EventComponent = InstanceType<typeof ICAL.Component>

function field(event: EventComponent, name: string) {
  return String(event.getFirstPropertyValue(name) ?? '').trim()
}

function calendarTime(event: EventComponent, key: string, warnings: string[], feedZone?: string) {
  const property = event.getFirstProperty(key)
  // Use ical.js's unfolded jCal value before it can normalize invalid dates.
  // Some exporters omit VALUE=DATE. In that case jCal has an empty clock.
  const originalTime = String(property?.toJSON()[3] ?? '').replace(/T::$/, '')
  const tzid = property?.getFirstParameter('tzid') || feedZone
  const zone = originalTime.endsWith('Z') ? 'UTC' : tzid || DateTime.local().zoneName
  if (originalTime.includes('T') && !tzid && !originalTime.endsWith('Z')) {
    if (feedZone !== undefined) {
      warnings.push('No time zone supplied. Confirm the original wall time before importing.')
      return { originalTime, zone: undefined, iso: '' }
    }
    warnings.push(`No time zone supplied. Confirm “${originalTime}” in ${zone}.`)
  }
  return {
    originalTime,
    zone: originalTime.length === 10 && !tzid ? undefined : zone,
    iso: readTime(originalTime, zone, warnings),
  }
}

function calendarCandidate(
  event: EventComponent,
  name: string,
  externalId: string,
  feedZone?: string,
) {
  const warnings: string[] = []
  const { originalTime, zone, iso } = calendarTime(
    event,
    event.name === 'vtodo' ? 'due' : 'dtstart',
    warnings,
    feedZone,
  )
  const link = field(event, 'url')
  const url = webLink(link)
  if (link && !url) warnings.push('An invalid source URL was omitted.')
  if (feedZone === undefined && (event.hasProperty('rrule') || event.hasProperty('rdate'))) {
    warnings.push('Repeating event. Only the listed start is included. Add other dates separately.')
  }
  const result = candidate(
    field(event, 'summary'),
    iso,
    {
      type: 'Calendar',
      name,
      externalId,
      originalTime,
      zone,
      url,
      passage: field(event, 'description') || undefined,
    },
    warnings,
  )
  result.task.location = field(event, 'location') || undefined
  if (iso && iso.length > 10 && event.hasProperty('dtend')) {
    const end = calendarTime(event, 'dtend', warnings, feedZone).iso
    if (end && Date.parse(end) > Date.parse(iso)) {
      if (['Midterm', 'Final', 'Quiz'].includes(result.task.kind)) result.task.end = end
      else warnings.push('We used the calendar start as the deadline. Check the end time: ' + end)
    } else if (end !== iso) warnings.push('Check the end time. It must follow the start.')
  }
  return result
}

export function parseCalendar(text: string, sourceName: string): Candidate[] {
  let calendar: EventComponent
  try {
    calendar = ICAL.Component.fromString(text.trim())
    if (calendar.name !== 'vcalendar') throw new Error()
  } catch {
    throw new Error('Could not read this calendar. Choose a valid .ics file.')
  }
  const byId = new Map<string, EventComponent>()
  for (const event of calendar.getAllSubcomponents()) {
    if (event.name !== 'vevent' && event.name !== 'vtodo') continue
    const uid = field(event, 'uid')
    if (!uid) throw new Error('An event has no UID. Export a new calendar or add it manually.')
    const recurrence = field(event, 'recurrence-id')
    const key = recurrence ? JSON.stringify([uid, recurrence]) : uid
    const existing = byId.get(key)
    if (!existing || Number(field(existing, 'sequence')) <= Number(field(event, 'sequence'))) {
      byId.set(key, event)
    }
  }
  const events = [...byId].filter(([, event]) => field(event, 'status') !== 'CANCELLED')
  if (!events.length || field(calendar, 'method') === 'CANCEL') {
    throw new Error('No active calendar events or tasks found in this file.')
  }
  const name = sourceName.trim() || field(calendar, 'x-wr-calname') || 'Calendar'
  return events.map(([id, event]) => calendarCandidate(event, name, id))
}

const maxEvents = 2000
const maxInstances = 512
class FeedError extends Error {}

function instanceKey(uid: string, due: string) {
  if (!due) throw new FeedError('A recurrence is missing a valid date or time zone.')
  const stamp =
    due.length === 10 ? due : DateTime.fromISO(due).toUTC().toISO({ suppressMilliseconds: true })
  return JSON.stringify([uid, stamp])
}

// Iterate only bounded academic patterns. Some combinations of contracting
// filters never produce a next value, so an output count alone would not suffice.
function* occurrences(event: EventComponent, start: Source) {
  const raw = start.originalTime!
  yield { raw, zone: start.zone }
  if (event.getAllProperties('rrule').length > 1)
    throw new FeedError('Multiple recurrence rules are unsupported.')
  const rule = event.getFirstPropertyValue('rrule')
  if (rule instanceof ICAL.Recur) {
    const days = rule.parts.BYDAY
    const supportedDays =
      (rule.freq === 'WEEKLY' || (rule.freq === 'DAILY' && rule.interval === 1)) &&
      days &&
      days.length <= 7 &&
      days.every((d) => /^(MO|TU|WE|TH|FR|SA|SU)$/.test(d))
    if (
      !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(rule.freq) ||
      rule.interval > 366 ||
      !rule.isFinite() ||
      (rule.count !== null && (rule.count < 1 || rule.count > maxInstances)) ||
      Object.keys(rule.parts).some((part) => part !== 'BYDAY' || !supportedDays)
    ) {
      throw new FeedError(
        'This calendar has an open-ended, excessive or unsupported recurrence. Use a finite calendar export.',
      )
    }
    // ical.js expands in wall time. Compare a UTC UNTIL in the same wall zone.
    const until = rule.until?.toString()
    if (until?.endsWith('Z') && start.zone && start.zone !== 'UTC') {
      rule.until = ICAL.Time.fromDateTimeString(
        DateTime.fromISO(until, { zone: start.zone }).toFormat("yyyy-MM-dd'T'HH:mm:ss"),
      )
    }
    const iterator = rule.iterator(ICAL.Time.fromString(raw, undefined))
    for (let instance = iterator.next(); instance; instance = iterator.next()) {
      yield { raw: instance.toString(), zone: start.zone }
    }
  }
  for (const prop of event.getAllProperties('rdate')) {
    for (const date of prop.toJSON().slice(3)) {
      if (typeof date !== 'string') throw new FeedError('Unsupported recurrence period.')
      yield { raw: date, zone: prop.getFirstParameter('tzid') || start.zone }
    }
  }
}

function calendarInstances(event: EventComponent, item: Candidate, uid: string) {
  const { task } = item
  const [source] = task.sources
  const omitted = new Set<string>()
  let exceptionCount = 0
  for (const prop of event.getAllProperties('exdate')) {
    for (const value of prop.toJSON().slice(3)) {
      if (++exceptionCount > maxInstances) throw new FeedError('Too many exceptions.')
      const zone = prop.getFirstParameter('tzid') || source.zone
      omitted.add(
        instanceKey(uid, readTime(value, value.endsWith('Z') ? 'UTC' : zone || 'UTC', [])),
      )
    }
  }
  const instances = new Map<string, Candidate>()
  let count = 0
  for (const { raw, zone } of occurrences(event, source)) {
    if (++count > maxInstances + 1) throw new FeedError('Too many recurring events.')
    const warnings = [...item.warnings]
    const tz = raw.endsWith('Z') ? 'UTC' : zone
    if (raw.includes('T') && !tz) throw new FeedError('A recurring event needs a time zone.')
    const due = readTime(raw, tz || 'UTC', warnings)
    const id = instanceKey(uid, due)
    if (omitted.has(id) || instances.has(id)) continue
    if (instances.size === maxInstances) throw new FeedError('Too many recurring events.')
    const end = task.end
      ? DateTime.fromISO(due, { setZone: true })
          .plus(Date.parse(task.end) - Date.parse(task.due))
          .toISO()!
      : undefined
    instances.set(id, {
      ...item,
      warnings,
      task: {
        ...task,
        id: crypto.randomUUID(),
        due,
        end,
        sources: [{ ...source, externalId: id, zone: tz, originalTime: raw }],
      },
    })
  }
  return instances
}

function feedText(value: string) {
  return value.replace(/(?:https?|webcal):\/\/[^\s<>"]+/gi, (url) =>
    /^webcal:/i.test(url) || isPrivateUrl(url) || !webLink(url) ? '[private link omitted]' : url,
  )
}

function subscriptionEvents(calendar: EventComponent, name: string) {
  const feedZone = field(calendar, 'x-wr-timezone')
  const cancelled = field(calendar, 'method').toUpperCase() === 'CANCEL'
  const rows = new Map<
    string,
    { event: EventComponent; uid: string; instance: string; sequence: number }
  >()
  for (const event of calendar.getAllSubcomponents()) {
    if (event.name !== 'vevent' && event.name !== 'vtodo') continue
    const uid = field(event, 'uid')
    if (!uid || uid.length > 512 || isPrivateUrl(uid) || uid.startsWith('["'))
      throw new FeedError('An event has no usable UID.')
    const sequence = Number(field(event, 'sequence'))
    if (!Number.isSafeInteger(sequence) || sequence < 0)
      throw new FeedError('Invalid calendar revision.')
    const instance = event.hasProperty('recurrence-id')
      ? instanceKey(uid, calendarTime(event, 'recurrence-id', [], feedZone).iso)
      : ''
    const id = instance || uid
    const old = rows.get(id)
    if (
      old &&
      (old.sequence > sequence ||
        (old.sequence === sequence && field(old.event, 'dtstamp') > field(event, 'dtstamp')))
    )
      continue
    rows.set(id, { event, uid, instance, sequence })
  }
  const results = new Map<string, Candidate>()
  // Materialize masters first, so an explicit replacement (including
  // cancellation without DTSTART) always addresses the original instance.
  for (const [id, { event, uid, instance, sequence }] of [...rows].sort(
    (a, b) => Number(!!a[1].instance) - Number(!!b[1].instance),
  )) {
    const item = calendarCandidate(event, name, id, feedZone)
    const { task } = item
    const [source] = task.sources
    source.sequence = sequence
    task.cancelled = cancelled || field(event, 'status').toUpperCase() === 'CANCELLED'
    if (source.url && (source.url.length > 2048 || isPrivateUrl(source.url))) source.url = undefined
    if (source.zone && (source.zone.length > 128 || /:\/\//.test(source.zone)))
      throw new FeedError('Invalid time zone.')
    if (source.passage) source.passage = feedText(source.passage).slice(0, 2048)
    if (task.location) task.location = feedText(task.location).slice(0, 512)
    task.title = feedText(task.title).slice(0, 512)
    if (
      source.originalTime &&
      !task.due &&
      (source.zone || source.originalTime.length === 10) &&
      !task.cancelled
    )
      throw new FeedError('Invalid event time or time zone.')
    if (instance) {
      const master = results.get(id)
      if (master) {
        item.courseCode ??= master.courseCode
        source.url ??= master.task.sources[0].url
        if (!task.title) {
          task.title = master.task.title
          task.kind = master.task.kind
          item.warnings = item.warnings.filter((w) => w !== 'Enter the event title.')
        }
        if (task.cancelled && !task.due) task.due = master.task.due
      }
      results.set(id, item)
    } else if (task.due && (event.hasProperty('rrule') || event.hasProperty('rdate'))) {
      for (const [key, occurrence] of calendarInstances(event, item, uid))
        results.set(key, occurrence)
    } else results.set(id, item)
    if (results.size > maxEvents) throw new FeedError('Calendar contains too many events.')
  }
  return [...results.values()]
}

// Empty feeds are valid and distinct from failed checks. Never interpolate
// untrusted parser errors or private subscription metadata into diagnostics.
export function parseSubscription(text: string, name: string): Candidate[] {
  try {
    const input = text.trim()
    if (
      input.length > 5 * 1024 * 1024 ||
      !/^BEGIN:VCALENDAR\r?\n/i.test(input) ||
      !/\nEND:VCALENDAR$/i.test(input) ||
      (input.match(/^BEGIN:V(?:EVENT|TODO)\r?$/gim)?.length ?? 0) > maxEvents ||
      (input.match(/^BEGIN:VCALENDAR\r?$/gim)?.length ?? 0) !== 1
    )
      throw new Error()
    const calendar = ICAL.Component.fromString(input)
    if (calendar.name !== 'vcalendar') throw new Error()
    return subscriptionEvents(calendar, name)
  } catch (e) {
    if (e instanceof FeedError) throw e
    throw new FeedError('Invalid, incomplete or oversized calendar. Previous tasks are unchanged.')
  }
}

function hasDate(value: ParsedComponents) {
  return value.isCertain('day') || value.isCertain('weekday')
}

function timestamp(
  day: ParsedComponents,
  clock: ParsedComponents,
  warnings: string[],
  zoneName?: string,
) {
  const date = [day.get('year'), day.get('month'), day.get('day')]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  const time = [clock.get('hour'), clock.get('minute'), clock.get('second')]
    .map((n) => String(n ?? 0).padStart(2, '0'))
    .join(':')
  const offset = clock.get('timezoneOffset')
  const zone =
    offset === null ? zoneName || DateTime.local().zoneName : FixedOffsetZone.instance(offset).name
  const raw = clock.isCertain('hour') ? date + 'T' + time : date
  return { zone, iso: readTime(raw, zone, warnings) }
}

function findLocation(text: string) {
  const explicit = text.match(/\b(?:location|where|venue)\s*:\s*([^\n;]+)/i)
  const room = text.match(/\b(?:room|rm\.?)\s+[\w-]+\b/i)
  const building = text.match(/\bin\s+((?:[A-Za-z]+[ -]){1,3}\d{1,4}[A-Z]?)\b/i)
  const meeting = text.match(
    /https?:\/\/(?:[\w.-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com)\/[^\s]+/i,
  )
  return (explicit?.[1] || building?.[1] || room?.[0] || meeting?.[0])?.trim()
}

export function parseAnnouncement(text: string, url: string): Candidate {
  const href = webLink(url)
  if (!href) throw new Error('Enter a valid http or https source URL.')
  const link = new URL(href)
  const passage = text.trim()
  if (!passage) throw new Error('Paste announcement text first.')
  const warnings: string[] = []
  const dates = parse(passage, new Date(), { forwardDate: true })
  const date = dates.find((d) => hasDate(d.start))
  const time = date?.start.isCertain('hour') ? date : dates.find((d) => d.start.isCertain('hour'))
  const source: Source = {
    type: 'Announcement',
    passage,
    url: link.href,
    name: /(^|\.)gradescope\.com$/.test(link.hostname) ? 'Gradescope' : link.hostname,
  }
  let due = ''
  let end: string | undefined
  if (date) {
    const { start, text: original } = date
    const clock = time?.start || start
    const zoneName = passage.match(
      /\b(?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[\w/-]+/,
    )?.[0]
    const parts = timestamp(start, clock, warnings, zoneName)
    if (time) source.zone = parts.zone
    source.originalTime = time && date !== time ? original + ' ' + time.text : original
    due = parts.iso
    if (
      !start.isCertain('year') ||
      /\b\d{1,2}\/\d{1,2}\b/.test(original) ||
      /today|tomorrow/i.test(original)
    ) {
      warnings.push(`Confirm the date for “${original}”.`)
    }
    if (time && (!clock.isCertain('meridiem') || !clock.isCertain('timezoneOffset'))) {
      warnings.push(`Confirm the time and zone for “${time.text}” (${source.zone}).`)
    }
    if (
      start.isCertain('weekday') &&
      due &&
      DateTime.fromISO(due, { setZone: true }).weekday % 7 !== start.get('weekday')
    ) {
      warnings.push(`The weekday and date disagree in “${original}”.`)
    }
    if (dates.length > 1 || date.end) {
      warnings.push(`Check which date and time to use: ${dates.map((d) => d.text).join(' / ')}.`)
    }
    if (time?.end?.isCertain('hour')) {
      end = timestamp(hasDate(time.end) ? time.end : start, time.end, warnings, zoneName).iso
    }
  }
  const lines = passage.slice(0, dates[0]?.index).trim().split(/\n+/)
  const heading = (titleAndCourse(lines[0]).title ? lines[0] : lines.slice(0, 2).join(' '))
    .replace(/^(?:subject|title):\s*/i, '')
    .replace(/\b(?:is due|due|starts?|moved|rescheduled|extended|deadline)\b.*$/i, '')
    .replace(/\b(?:on|by|at|from)\s*$/i, '')
    .replace(/[\s,:.–—|-]+$/, '')
  const result = candidate(heading, due, source, warnings)
  result.task.location = findLocation(passage)
  if (
    end &&
    Date.parse(end) > Date.parse(due) &&
    ['Midterm', 'Final', 'Quiz'].includes(result.task.kind)
  ) {
    result.task.end = end
  }
  return result
}

function sameCalendarItem(a: Source, b: Source) {
  return (
    a.type === 'Calendar' &&
    b.type === 'Calendar' &&
    !!a.externalId &&
    a.externalId === b.externalId &&
    (a.connectionId || b.connectionId
      ? a.connectionId === b.connectionId
      : a.name.trim().toLowerCase() === b.name.trim().toLowerCase())
  )
}

function matchTitle(value: string) {
  return (
    titleAndCourse(value.toUpperCase())
      .title.replace(/\bHOMEWORK\b/g, 'HW')
      .replace(/\b(?:DUE|SUBMISSION|ASSIGNMENT DUE)\b/g, '')
      .match(/\p{L}+|\p{N}+/gu)
      ?.join(' ') ?? ''
  )
}

function similarTitle(a: string, b: string) {
  if (a === b) return true
  // A platform may add a subtitle to "Lab 3". Match whole tokens so
  // "Lab 30" and unnumbered generic labels like "Quiz" stay separate.
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.includes(' ') && long.startsWith(short + ' ')
}

export function findMatch(tasks: Task[], task: Task): { exact?: Task; possible: Task[] } {
  const real = tasks.filter((t) => !t.demo)
  const exact = real.find((t) =>
    t.sources.some((s) => task.sources.some((incoming) => sameCalendarItem(s, incoming))),
  )
  const title = matchTitle(task.title)
  const possible =
    exact || !title
      ? []
      : real.filter((t) => {
          if (task.courseId && task.courseId !== t.courseId) return false
          return similarTitle(title, matchTitle(t.title))
        })
  return { exact, possible }
}

function combineSources(previous: Source[], incoming: Source[]) {
  const sources = [...previous]
  for (const source of incoming) {
    const index = sources.findIndex(
      (s) =>
        sameCalendarItem(s, source) ||
        (s.type === 'Announcement' && source.type === s.type && s.url === source.url),
    )
    if (index === -1) sources.push(source)
    else {
      const old = sources[index]
      sources[index] = {
        ...source,
        url: source.url || old.url,
        submissionUrl: source.submissionUrl || old.submissionUrl,
      }
    }
  }
  return sources
}

export function applyImport(data: Data, task: Task, mergeId?: string): Data {
  const old =
    findMatch(data.tasks, task).exact || data.tasks.find((t) => !t.demo && t.id === mergeId)
  if (!old) return reschedule(data, task)
  return reschedule(data, {
    ...old,
    ...task,
    id: old.id,
    courseId: task.courseId || old.courseId,
    notes: old.notes,
    done: old.done,
    confirmed: old.confirmed,
    sources: combineSources(old.sources, task.sources),
  })
}
