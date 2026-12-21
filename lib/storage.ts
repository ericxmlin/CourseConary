import { openDB, type DBSchema } from 'idb'
import type { Data } from './types'

interface PlannerDB extends DBSchema {
  planner: { key: 'local'; value: { data: Data; version: number } }
}

const initial: Data = {
  tasks: [],
  courses: [],
  changes: [],
  leads: [60, 1440],
  theme: 'system',
  started: false,
}

// Commit a review batch (courses, tasks and history) as one transaction.
// Reject stale tabs rather than silently overwriting a newer change.
export async function connect() {
  const db = await openDB<PlannerDB>('course-canary', 1, {
    upgrade(db) {
      db.createObjectStore('planner')
    },
  })
  const state = await db.get('planner', 'local')
  let version = state?.version ?? 0
  return {
    data: state?.data ?? initial,
    async save(data: Data) {
      const tx = db.transaction('planner', 'readwrite')
      const current = await tx.store.get('local')
      if ((current?.version ?? 0) !== version) {
        throw new Error('This planner changed in another tab. Reload to see the latest data.')
      }
      await tx.store.put({ version: version + 1, data }, 'local')
      await tx.done
      version++
    },
    close() {
      db.close()
    },
  }
}
