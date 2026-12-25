import { DateTime } from 'luxon'
import type { Assessment, Scheme } from './academic'
import { reschedule } from './fields'
import type { Course, Data, Task } from './types'
import type { Draft } from './syllabus'

export function blankScheme(): Scheme {
  return { mode: 'weighted', categories: [], scale: {}, policies: '', unsupported: '' }
}
export function issues(scheme: Scheme) {
  const { categories, scale, mode } = scheme
  const errors: string[] = []
  if (!categories.length) errors.push('Add a category to confirm grading rules.')
  if (
    categories.some(
      (c) =>
        !c.name.trim() ||
        !c.items.length ||
        c.items.some((i) => !i.name.trim() || !Number.isFinite(i.points) || i.points <= 0),
    )
  )
    errors.push('Name each category and item and give each item positive possible points.')
  const total = categories.reduce((sum, c) => sum + c.weight, 0)
  if (
    mode === 'weighted' &&
    (categories.some((c) => !Number.isFinite(c.weight) || c.weight <= 0) ||
      Math.abs(total - 100) > 0.000001)
  )
    errors.push('Weights must be positive and total 100%. Current total ' + total + '%.')
  if (
    Object.entries(scale).some(
      ([letter, cutoff]) =>
        !letter.trim() || !Number.isFinite(cutoff) || cutoff < 0 || cutoff > 100,
    )
  )
    errors.push('Use cutoffs between 0 and 100.')
  const keys = categories.flatMap((c) => c.items.map((i) => i.id))
  if (new Set(keys).size !== keys.length)
    errors.push('Duplicate grading items. Check each name and add distinct items.')
  return errors
}
const normalize = (s: string) => s.trim().toLowerCase().replace(/\W+/g, ' ')
export function matchExam(tasks: Task[], course: Course, e: Assessment) {
  return (
    tasks.find(
      (t) =>
        t.courseId === course.id &&
        t.kind === e.kind &&
        t.sources.some((s) => s.type === 'Syllabus' && s.externalId === normalize(e.title)),
    ) || tasks.find((t) => t.courseId === course.id && normalize(t.title) === normalize(e.title))
  )
}

// Keep IDs for unchanged material so replacing a syllabus cannot detach saved scores.
export function retainItemIds(previous: Scheme | undefined, scheme: Scheme) {
  const copy = structuredClone(scheme)
  for (const c of copy.categories) {
    const old = previous?.categories.find((o) => normalize(o.name) === normalize(c.name))
    if (!old) continue
    c.id = old.id
    for (const item of c.items) {
      const before = old.items.find((i) => normalize(i.name) === normalize(item.name))
      if (before) item.id = before.id
    }
  }
  return copy
}
export function applySyllabus(
  data: Data,
  course: Course,
  draft: Draft,
  targets: string[],
  applyRules: boolean,
) {
  const previous = course.academic ?? {}
  const scheme = retainItemIds(previous.scheme, draft.scheme)
  if (applyRules && issues(scheme).length) throw new Error(issues(scheme)[0])
  const archive = previous.history ?? []
  const history =
    applyRules && previous.scheme && JSON.stringify(previous.scheme) !== JSON.stringify(scheme)
      ? [previous.scheme, ...archive]
      : archive
  const academic = {
    ...previous,
    history,
    scheme: applyRules ? scheme : previous.scheme,
    assessments: draft.assessments,
  }
  let next: Data = {
    ...data,
    courses: data.courses.map((c) => (c.id === course.id ? { ...c, academic } : c)),
  }
  const used = new Set<string>()
  draft.assessments.forEach((item, index) => {
    const target = targets[index]
    if (!target || target === 'skip') return
    const start = DateTime.fromISO(item.due)
    if (!item.title.trim() || !start.isValid)
      throw new Error('Check the title and date for each selected assessment.')
    if (
      item.end &&
      (!DateTime.fromISO(item.end).isValid ||
        DateTime.fromISO(item.end) <= start ||
        item.due.length === 10)
    )
      throw new Error('Check the assessment end time.')
    const original =
      target === 'new'
        ? matchExam(next.tasks, course, item)
        : next.tasks.find((t) => t.id === target && t.courseId === course.id)
    if (target !== 'new' && !original)
      throw new Error('A selected task changed. Review the assessment again.')
    if (original && used.has(original.id))
      throw new Error('Check duplicate assessments before applying.')
    const id = original?.id ?? crypto.randomUUID()
    used.add(id)
    const source = {
      name: 'Course syllabus',
      type: 'Syllabus' as const,
      externalId: normalize(item.title),
      passage: item.evidence,
      zone: draft.zone,
      originalTime: item.due,
    }
    const sources = [
      ...(original?.sources ?? []).filter(
        (s) => s.type !== 'Syllabus' || s.externalId !== source.externalId,
      ),
      source,
    ]
    next = reschedule(next, {
      done: false,
      confirmed: false,
      notes: '',
      ...original,
      id,
      courseId: course.id,
      demo: course.demo,
      title: item.title,
      kind: item.kind,
      location: item.location || original?.location,
      due: item.due,
      end: item.end || undefined,
      sources,
    })
  })
  return next
}

export const pdfLimit = 10 * 1024 * 1024
export async function pdfText(bytes: Uint8Array) {
  if (bytes.byteLength > pdfLimit) throw new Error('Choose a PDF up to 10 MiB.')
  try {
    const pdf = await import('pdfjs-dist')
    pdf.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString()
    const task = pdf.getDocument({ data: bytes, stopAtErrors: true, useSystemFonts: false })
    const timer = setTimeout(() => void task.destroy(), 30000)
    try {
      const doc = await task.promise
      if (doc.numPages > 120) throw new Error()
      let text = ''
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p)
        const { items } = await page.getTextContent()
        const content = items
          .flatMap((i) => ('str' in i ? [i.str + (i.hasEOL ? '\n' : ' ')] : []))
          .join('')
          .trim()
        if (content) text += '[Page ' + p + ']\n' + content + '\n'
        page.cleanup()
        if (text.length > 200000) throw new Error()
      }
      if (!text.trim()) throw new Error()
      return text.trim()
    } finally {
      clearTimeout(timer)
      await task.destroy()
    }
  } catch {
    throw new Error(
      'No readable PDF text. For a scan, protected file or large syllabus, paste relevant sections or use manual setup.',
    )
  }
}
