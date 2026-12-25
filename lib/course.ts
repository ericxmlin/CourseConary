import { IANAZone } from 'luxon'
import { webLink } from './fields'

export const linkLabels = {
  website: 'Course website',
  canvas: 'Canvas course URL',
  gradescope: 'Gradescope URL',
  assignments: 'Assignments page',
  schedule: 'Schedule page',
}
export type CourseTab = 'Overview' | 'Assignments' | 'Syllabus' | 'Grades' | 'Sources'
export type LinkName = keyof typeof linkLabels
export type Links = Partial<Record<LinkName, string>>

export function isPrivateUrl(value: string) {
  return /(?:\.ics(?:[?#]|$)|[/?&](?:feeds?|private|calendar_feed|access_token|apikey|api_key|key|token|signature|secret|password|auth|code)(?:[=/]|$))/i.test(
    value,
  )
}

export function readLinks(f: FormData) {
  const links: Links = {}
  for (const key of Object.keys(linkLabels) as LinkName[]) {
    const raw = String(f.get(key) || '').trim()
    if (!raw) continue
    const url = webLink(raw)
    if (!url?.startsWith('https:') || raw.length > 2048 || isPrivateUrl(url))
      throw new Error('Use a public HTTPS shortcut. Add private calendar subscriptions in Sources.')
    links[key] = url
  }
  const zone = String(f.get('zone') || Intl.DateTimeFormat().resolvedOptions().timeZone).trim()
  if (!IANAZone.isValidZone(zone))
    throw new Error('Choose a valid time zone such as America/New_York.')
  return { links, zone }
}

export interface Connection {
  pairedUntil?: number
  history?: { at: number; error?: string; added: number; changed: number; pending: number }[]
  excerpt?: string
  review?: { key: string; task: import('./types').Task; reason: string; matches: string[] }[]
  id: string
  courses: string[]
  kind: 'website' | 'calendar' | 'canvas'
  name: string
  coverage: string
  lastAttempt?: number
  lastSuccess?: number
  nextCheck?: number
  error?: string
  added: number
  changed: number
  pending: number
  interval: number
  url?: string
}
export function statusOf(items: Connection[]) {
  if (!items.length) return 'Shortcut only'
  if (items.some((c) => c.error)) return 'Check failed · Retry'
  if (items.some((c) => c.pending)) return 'Review changes'
  if (items.some((c) => !c.lastSuccess)) return 'Awaiting first check'
  return 'Checked ' + new Date(Math.min(...items.map((c) => c.lastSuccess!))).toLocaleString()
}

export function gradescopeLink(url?: string) {
  const parsed = webLink(url)
  return (
    !!parsed &&
    /^https:$/.test(new URL(parsed).protocol) &&
    /(^|\.)gradescope\.(?:com|ca|eu|com\.au)$/i.test(new URL(parsed).hostname)
  )
}
