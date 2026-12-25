// Hermetic Playwright backend. No external school or provider requests.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Store } from '../server/store'
import { Sync } from '../server/sync'
import { plannerApi } from '../server/app'
process.env.CANARY_AI_PROVIDERS = ''
delete process.env.CANVAS_CLIENT_ID
delete process.env.CANARY_VAPID_PRIVATE_KEY
process.env.CANARY_ORIGIN = 'http://127.0.0.1:3101'
const store = new Store(':memory:', randomBytes(32).toString('hex'))
const sync = new Sync(store, async (url, kind) => {
  if (kind !== 'calendar' || url !== 'https://school.example.edu/fixtures.ics') throw new Error()
  return { body: readFileSync('tests/fixtures/lab-original.ics'), url, type: 'text/calendar' }
})
plannerApi(sync).listen(3113, '127.0.0.1')
