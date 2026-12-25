import { feeds, type Sync } from './sync'
import type { Store } from './store'

export async function tick(sync: Sync, notify?: (store: Store, id: string) => Promise<void>) {
  const store = sync.store
  let failed = 0
  for (const id of store.ids()) {
    try {
      const sources = feeds(store.get(id))
      for (const f of sources) {
        if (!f.interval) continue
        const due = f.error ? f.nextCheck : (f.lastAttempt || 0) + f.interval * 60000
        if ((due || 0) <= Date.now()) await sync.run(id, f.id)
      }
      if (notify) await notify(store, id)
    } catch {
      failed++
    }
  }
  return failed
}
