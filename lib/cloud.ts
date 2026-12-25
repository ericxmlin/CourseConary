import { createContext, useContext } from 'react'
import type { Data } from './types'
import type { Connection } from './course'
import { isDemoBuild } from './site'

export interface Snapshot {
  stamp?: string
  id: string
  username: string
  data: Data
  revision: number
}
export type Call = <T>(op: string, fields?: Record<string, unknown>) => Promise<T>
export const request: Call = async (op, fields) => {
  if (isDemoBuild) throw new Error('The public demo has no account server.')
  const res = await fetch('/api/planner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, op }),
    cache: 'no-store',
    signal: AbortSignal.timeout(90000),
  }).catch(() => null)
  if (!res || !res.headers.get('content-type')?.includes('application/json'))
    throw new Error(
      'Sync service unavailable. Check your connection and start the private API server.',
    )
  const value = await res.json()
  if (res.status === 401 && fields?.owner && value?.error === 'Sign in again to continue.')
    window.dispatchEvent(new Event('canary-expired'))
  if (!res.ok) throw new Error(value?.error || 'Request failed. Try signing in again.')
  return value
}

export interface Cloud {
  username?: string
  call: Call
  run: (op: string, input?: Record<string, unknown>) => Promise<void>
  refresh: (courseId?: string, connectionId?: string) => void
  connections: Connection[]
  busy: boolean
  message: string
}
export const CloudContext = createContext<Cloud | null>(null)
export const useCloud = () => useContext(CloudContext)!
