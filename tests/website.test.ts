import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scan, websiteSuggestions } from '../server/website'
import type { Course } from '../lib/types'
import { type download } from '../server/public-fetch'

const course: Course = {
  id: 'cs',
  code: 'CS 101',
  color: '#fff',
  name: 'Computing',
  zone: 'America/New_York',
}
const root = 'https://courses.example.edu/cs101/work'
const fake =
  (body: string, type = 'text/html'): typeof download =>
  async (url) => ({ url, type, body: Buffer.from(body) })

test('public checks cover all authorized list pages and distinguish due, release, late and exam times', async () => {
  const first = `<table><tr><th>Assignment</th><th>Release</th><th>Due date</th><th>Late cutoff</th></tr>
 <tr data-id="lab3"><td><a href="/lab">Lab 3</a> <a href="https://www.gradescope.com/submit/3">Submit</a></td><td>2030-10-02</td><td>October 4, 2030 at 8 PM</td><td>October 5, 2030 at 9 PM</td></tr>
 </table><a rel="next" href="?page=2">Next</a>`
  const calls: string[] = []
  const second = `<script type="application/ld+json">{"@type":"Event","name":"Midterm exam","startDate":"2030-10-16T10:00:00-04:00","endDate":"2030-10-16T11:30:00-04:00","location":"Lab Hall 201"}</script>
 <article class="announcement"><h3>Quiz 1</h3> Deadline 2030-10-08</article>`
  const get: typeof download = async (url, kind) => {
    calls.push(url)
    return fake(url === root ? first : second)(url, kind)
  }
  const result = await scan(root, course, get)
  assert.deepEqual(calls, [root, root + '?page=2'])
  assert.equal(result.rows.length, 3)
  assert.match(result.coverage, /2 public/)
  const [lab, exam, quiz] = result.rows.map((r) => r.task)
  assert.equal(lab.courseId, course.id)
  assert.equal(lab.sources[0].url, 'https://courses.example.edu/lab')
  assert.equal(lab.sources[0].submissionUrl, 'https://www.gradescope.com/submit/3')
  assert.equal(lab.sources[0].zone, 'America/New_York')
  assert.equal(Date.parse(lab.due), Date.parse('2030-10-05T00:00Z'))
  assert.equal(Date.parse(lab.late!), Date.parse('2030-10-06T01:00Z'))
  assert.equal(exam.kind, 'Midterm')
  assert.equal(exam.location, 'Lab Hall 201')
  assert.equal(Date.parse(exam.end!), Date.parse('2030-10-16T15:30Z'))
  assert.equal(quiz.sources[0].name, 'Course announcement')
  assert.equal(quiz.due, '2030-10-08')
  assert.equal(result.ambiguous, '')
})

test('a changed date does not change identity and clear items do not require AI', async () => {
  const page =
    '<ul><li>Lab 3 released 2030-09-30 due 2030-10-04 at 8 PM. Late cutoff 2030-10-05 at 10 PM.</li></ul>'
  const first = await scan(root, course, fake(page))
  const again = await scan(root, course, fake(page))
  const moved = await scan(root, course, fake(page.replace('10-04', '10-05')))
  assert.equal(first.rows[0].task.title, 'Lab 3')
  assert.equal(Date.parse(first.rows[0].task.due), Date.parse('2030-10-05T00:00Z'))
  assert.equal(Date.parse(first.rows[0].task.late!), Date.parse('2030-10-06T02:00Z'))
  assert.equal(first.rows[0].task.sources[0].externalId, moved.rows[0].task.sources[0].externalId)
  assert.equal(first.hash, again.hash)
  assert.notEqual(first.hash, moved.hash)
  assert.equal(first.ambiguous, '')
})

test('JSON supports explicit offsets, course-local times, ungraded work and release-only notices', async () => {
  const page = JSON.stringify({
    assignments: [
      { id: 1, name: 'Project 1', due_at: '2030-12-10T12:00:00Z', html_url: 'javascript:bad' },
      { id: 2, name: 'Assignment 2', dueDate: '2030-12-10T12:00:00', timeZone: 'Asia/Shanghai' },
      { id: 3, title: 'Presentation', release: '2030-12-05' },
    ],
    announcements: [{ title: 'Lab 2 released 2030-12-10' }],
  })
  const { rows } = await scan(root, course, fake(page, 'application/json'))
  const [first, second, third, notice] = rows
  assert.equal(Date.parse(first.task.due), Date.parse('2030-12-10T12:00Z'))
  assert.equal(first.task.sources[0].url, root)
  assert.equal(Date.parse(second.task.due), Date.parse('2030-12-10T04:00Z'))
  assert.equal(third.task.due, '')
  assert.equal(notice.task.due, '')
  assert.ok(notice.warnings.length > 0)
})

test('incomplete, private, circular or external pagination cannot yield a partial scan', async () => {
  for (const page of [
    '<li>Lab 3 due 2030-03-03</li><input type=password>',
    '<html><body><li>Quiz 1 due 2030-03-03</li>',
    '<a rel="next" href="https://other.example.edu/schedule">Next</a>',
    '<a rel="next" href="?access_token=secret">Next</a>',
    '<a rel="next" href="/cs101/work">Next</a>',
  ]) {
    let count = 0
    await assert.rejects(
      scan(root, course, async (url, kind) => {
        count++
        return fake(page)(url, kind)
      }),
    )
    assert.equal(count, 1)
  }
  await assert.rejects(scan(root, course, fake('{"has_more":true}', 'application/json')))
})

test('only minimal ambiguous evidence can be reviewed, and model output cannot invent facts or links', async () => {
  const { ambiguous, rows } = await scan(
    root,
    course,
    fake(
      '<li>Lab 3 must be finished before October 5, 2030 at 8 PM</li><li>Lab 4 student Jane jane@example.edu</li><li>Quiz 3 due 2030-10-05</li>',
    ),
  )
  const ref = rows[0].task.sources[0].externalId
  const item = {
    ref,
    title: 'Lab 3',
    due: 'October 5, 2030 at 8 PM',
    evidence: 'Lab 3 must be finished before October 5, 2030 at 8 PM',
  }
  assert.doesNotMatch(ambiguous, /Jane|example.edu|Quiz 3/)
  const read = (extra = {}) =>
    websiteSuggestions(JSON.stringify({ items: [{ ...item, ...extra }] }), course, root, ambiguous)
  const [suggestion] = read()
  assert.equal(suggestion.task.sources[0].externalId, ref)
  assert.equal(Date.parse(suggestion.task.due), Date.parse('2030-10-06T00:00Z'))
  assert.match(suggestion.warnings.join(' '), /AI suggestion/)
  for (const bad of [
    { url: 'https://unknown.example.edu' },
    { title: 'Invented' },
    { due: '2030-10-12' },
    { ref: '000000000000000000000000' },
  ])
    assert.throws(() => read(bad))
})
