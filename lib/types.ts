export const kinds = ['Assignment', 'Quiz', 'Project', 'Midterm', 'Final'] as const
export type Kind = (typeof kinds)[number]
export const colors = ['#7772e9', '#24a883', '#ec8464', '#529de2', '#dd679a', '#cc9425'] as const

export interface Course {
  id: string
  code: string
  name: string
  color: string
  demo?: boolean
}

export interface Source {
  type: 'Manual' | 'Calendar' | 'Announcement' | 'Demo'
  name: string
  externalId?: string
  originalTime?: string
  zone?: string
  url?: string
  submissionUrl?: string
  passage?: string
}

export interface Task {
  id: string
  courseId: string
  title: string
  kind: Kind
  due: string // ISO with offset for instants, YYYY-MM-DD for Time TBD
  end?: string
  late?: string
  location?: string
  notes: string
  done: boolean
  confirmed: boolean
  sources: Source[]
  demo?: boolean
}

export interface Change {
  taskId: string
  before: string
  after: string
  at: string
}

export interface Data {
  courses: Course[]
  tasks: Task[]
  changes: Change[]
  leads: number[] // minutes
  theme: 'system' | 'dark' | 'light'
  started: boolean
}
