import { analyze } from './analysis'
import { clearDrafts } from './calendar'
import { pairing, trigger } from './extension'
import { createApi } from './http'
import { notificationAction } from './notifications'
import { Sync } from './sync'

export function plannerApi(sync: Sync) {
  const { store, ai } = sync
  const api = createApi(
    store,
    async (account, session, op, input) => {
      if (op === 'pair' || op === 'unpair') return pairing(sync, account, op, input)
      if (op.startsWith('notify')) return notificationAction(store, account, op, input)
      if (op.startsWith('ai')) return ai.action(account, session, op, input)
      if (['publicSyllabus', 'analyzeSyllabus', 'study'].includes(op))
        return analyze(ai, store, account, session, op, input)
      return sync.action(account, session, op, input)
    },
    (session, owner) => {
      ai.clear(session, owner)
      clearDrafts(session)
    },
    async (req, res, account) => {
      if (req.url === '/api/extension') {
        await trigger(sync, req, res)
        return
      }
      if (req.url?.split('?')[0] === '/api/canvas/callback' && req.method === 'GET') {
        let status = 'failed'
        if (account) {
          try {
            const url = new URL(req.url, 'https://localhost')
            await sync.canvas.callback(account, url.searchParams)
            status = 'connected'
          } catch {
            // Never reflect a code, state, token or provider error.
          }
        }
        res.writeHead(303, { Location: '/?canvas=' + status }).end()
        return
      }
      res.writeHead(404).end()
    },
  )
  const timer = setInterval(() => clearDrafts(), 60000).unref()
  api.on('close', () => clearInterval(timer))
  return api
}
