import type { Kind } from './types'
export type Category = {
  id: string
  name: string
  weight: number
  items: { id: string; name: string; points: number }[]
  evidence?: string
}
export type Scheme = {
  mode: 'weighted' | 'points'
  categories: Category[]
  scale: Record<string, number>
  policies: string
  unsupported: string
}
export type Assessment = {
  title: string
  kind: Kind
  due: string
  end?: string
  location?: string
  evidence: string
}
export interface Academic {
  grades?: import('./grades').GradeBook
  scheme?: Scheme
  history?: Scheme[]
  assessments?: Assessment[]
}
