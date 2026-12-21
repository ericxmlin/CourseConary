import { DateTime } from 'luxon'
import { colors, type Course, type Data, type Task } from './types'

// Leave room for both examples even when someone starts the demo late at night.
function tonight(now: DateTime): [string, string] {
  const day = now.startOf('day')
  const eight = day.set({ hour: 20 })
  if (now < eight) return [eight.toISO()!, day.set({ hour: 22 }).toISO()!]

  const lastMinute = day.endOf('day').startOf('minute')
  const minutesLeft = Math.floor(lastMinute.diff(now, 'minutes').minutes)
  if (minutesLeft > 0) {
    const first = lastMinute.minus({ minutes: Math.floor(minutesLeft / 2) })
    return [first.toISO()!, lastMinute.toISO()!]
  }
  const end = day.endOf('day')
  return [end.toISO()!, end.toISO()!]
}

export function demo(now: number): Pick<Data, 'tasks' | 'courses' | 'changes'> {
  const time = DateTime.fromMillis(now)
  const at = (days: number, hour: number) => time.startOf('day').plus({ days }).set({ hour }).toISO()!
  const [labDue, quizDue] = tonight(time)

  const courses: Course[] = [
    { id: 'demo-cs', code: 'CS 101', name: 'Intro to Computer Science', color: colors[0], demo: true },
    { id: 'demo-math', code: 'MATH 201', name: 'Calculus II', color: colors[1], demo: true },
    { id: 'demo-psyc', code: 'PSYC 110', name: 'General Psychology', color: colors[2], demo: true },
  ]

  const task = (
    id: string,
    course: Course,
    kind: Task['kind'],
    title: string,
    due: string,
    source: string,
    fields: Pick<Task, 'end' | 'late' | 'location' | 'notes'> = { notes: '' },
  ): Task => ({
    id: `demo-${id}`,
    courseId: course.id,
    kind,
    title,
    due,
    done: false,
    confirmed: false,
    demo: true,
    sources: [
      {
        type: 'Demo',
        name: source,
        ...(source === 'Canvas' && { url: 'https://canvas.instructure.com/' }),
        ...(source === 'Gradescope' && { url: 'https://www.gradescope.com/' }),
        passage: `Fictional ${course.code} example. ${source} is not connected to Course Canary.`,
      },
    ],
    ...fields,
  })

  const [cs, math, psyc] = courses
  const project = task('project', cs, 'Project', 'Sorting Visualizer', at(4, 18), 'Course site')
  const tasks = [
    task('lab', cs, 'Assignment', 'Lab 3: Binary Search', labDue, 'Gradescope', {
      late: at(1, 12),
      notes: 'Demo only. The link opens the Gradescope homepage, not a real submission.',
    }),
    task('quiz', psyc, 'Quiz', 'Memory & Cognition Quiz', quizDue, 'Canvas'),
    task('exam', math, 'Midterm', 'Midterm Exam', at(1, 10), 'Course site', {
      end: at(1, 12),
      location: 'Newton Hall, Room 204',
      notes: 'Covers chapters 1–4.',
    }),
    task('reading', psyc, 'Assignment', 'Reading Reflection', at(1, 17), 'Canvas'),
    task('problem-set', math, 'Assignment', 'Problem Set 5', at(2, 16), 'Canvas'),
    project,
    task('report', psyc, 'Project', 'Research Proposal', at(6, 17), 'Canvas'),
  ]

  return {
    courses,
    tasks,
    changes: [{ taskId: project.id, before: at(2, 18), after: project.due, at: time.toISO()! }],
  }
}

/** Remove only fictional records, including their change history. */
export function withoutDemo(data: Data): Data {
  const courses = data.courses.filter((c) => !c.demo)
  const tasks = data.tasks.filter((t) => !t.demo)
  const retained = new Set(tasks.map((t) => t.id))
  return {
    ...data,
    started: courses.length > 0,
    courses,
    tasks,
    changes: data.changes.filter((c) => retained.has(c.taskId)),
  }
}

export function withDemo(data: Data, now: number): Data {
  const own = withoutDemo(data)
  const sample = demo(now)
  return {
    ...own,
    started: true,
    courses: [...own.courses, ...sample.courses],
    tasks: [...own.tasks, ...sample.tasks],
    changes: [...sample.changes, ...own.changes],
  }
}
