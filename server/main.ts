import { plannerApi } from './app'
import { Store } from './store'
import { Sync } from './sync'

plannerApi(new Sync(new Store())).listen(3113, '127.0.0.1', () =>
  console.log('Course Canary private API listening on loopback port 3113'),
)
