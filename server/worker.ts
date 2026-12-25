import { dispatch } from './notifications'
import { Store } from './store'
import { Sync } from './sync'
import { tick } from './scheduler'
const store = new Store()
const sync = new Sync(store)
async function check() {
  const failures = await tick(sync, dispatch)
  if (failures) console.warn('Some accounts could not be checked. Will retry.')
  if (process.argv.includes('--once')) {
    store.close()
    if (failures) process.exitCode = 1
  } else setTimeout(check, 60000)
}
check().catch(() => {
  console.error('Worker unavailable. Check database and configuration.')
  process.exitCode = 1
})
