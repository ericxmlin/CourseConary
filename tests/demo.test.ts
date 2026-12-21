import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo, withDemo, withoutDemo } from '../lib/demo'
import type { Data } from '../lib/types'

test('reset moves only fictional deadlines, preserving personal progress, history and settings', () => {
  const now = Date.parse('2026-06-12T10:00:00Z')
  const seed = demo(now)
  const personal: Data = {
    courses: [{ ...seed.courses[0], id: 'own-course', demo: false }],
    tasks: [
      {
        ...seed.tasks[0],
        id: 'own',
        courseId: 'own-course',
        demo: false,
        done: true,
        notes: 'My own lab',
        sources: [{ type: 'Manual', name: 'Manual' }],
      },
    ],
    changes: [{ ...seed.changes[0], taskId: 'own' }],
    started: true,
    leads: [15],
    theme: 'dark',
  }
  const first = withDemo(personal, now)
  first.tasks.find((t) => t.id === 'demo-lab')!.done = true
  const later = withDemo(first, now + 86400000 * 14)
  assert.equal(later.tasks.length, 8)
  const lab = later.tasks.find((t) => t.id === 'demo-lab')!
  assert.equal(lab.done, false)
  assert.notEqual(lab.due, seed.tasks[0].due)
  assert.deepEqual(withoutDemo(later), personal)
})
