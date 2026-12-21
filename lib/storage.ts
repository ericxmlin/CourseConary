import { openDB, type DBSchema } from 'idb'
import { isDemoBuild } from './site'
import { withDemo } from './demo'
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
  const name = isDemoBuild ? 'course-canary-pages' : 'course-canary'
  const db = await openDB<PlannerDB>(name, 1, {
    upgrade(db) {
      db.createObjectStore('planner')
    },
  })
  // Seed exactly once. A stored empty planner means the visitor cleared the example.
  const tx = db.transaction('planner', 'readwrite')
  let state = await tx.store.get('local')
  if (!state && isDemoBuild) {
    state = { data: withDemo(initial, Date.now()), version: 1 }
    await tx.store.add(state, 'local')
  }
  await tx.done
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
