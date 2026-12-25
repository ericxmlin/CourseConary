import { expect, test } from '@playwright/test'

// Match the local object written by the pre-V3 planner. No account or network needed.
test('a version 1 planner survives upgrade, navigation and a later save intact', async ({
  page,
}) => {
  const due = '2030-10-06T20:00:00-04:00'
  const data = {
    started: true,
    theme: 'dark',
    leads: [60],
    courses: [{ id: 'original-course', code: 'CS 101', name: 'Algorithms', color: '#7772e9' }],
    tasks: [
      {
        id: 'original-task',
        courseId: 'original-course',
        title: 'Existing lab',
        kind: 'Assignment',
        due,
        notes: 'Keep my test results',
        done: true,
        confirmed: false,
        sources: [
          {
            name: 'School',
            type: 'Calendar',
            externalId: 'original-event',
            url: 'https://example.edu/lab',
          },
        ],
      },
    ],
    changes: [
      {
        taskId: 'original-task',
        before: '2030-10-04T20:00:00-04:00',
        after: due,
        at: '2030-10-02T18:00:00Z',
      },
    ],
  }
  await page.goto('/sample-syllabus.txt')
  const record = (seed?: typeof data) =>
    page.evaluate(async (data) => {
      return new Promise<unknown>((resolve, reject) => {
        const opening = indexedDB.open('course-canary', 1)
        opening.onerror = () => reject(opening.error)
        opening.onupgradeneeded = () => opening.result.createObjectStore('planner')
        opening.onsuccess = () => {
          const db = opening.result
          const tx = db.transaction('planner', 'readwrite')
          const store = tx.objectStore('planner')
          if (data) store.add({ data, version: 17 }, 'local')
          const result = store.get('local')
          tx.oncomplete = () => {
            db.close()
            resolve(result.result)
          }
          tx.onabort = () => reject(tx.error)
        }
      })
    }, seed)
  await record(data)
  await page.goto('/')
  await page.getByRole('button', { name: 'Courses', exact: true }).click()
  await page
    .locator('.courseGrid')
    .getByRole('button', { name: /Open CS 101/ })
    .click()
  await page.getByRole('tab', { name: 'Assignments' }).click()
  await expect(page.getByRole('article')).toContainText('Existing lab')
  expect(await record()).toEqual({ data, version: 17 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'light', exact: true }).click()
  await expect.poll(record).toEqual({ data: { ...data, theme: 'light' }, version: 18 })
})
