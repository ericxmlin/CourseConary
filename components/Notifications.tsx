import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { useCloud } from '../lib/cloud'

type Status = {
  key?: string
  enabled: boolean
  zone?: string
  from?: string
  to?: string
  changes?: boolean
  attemptedAt?: number
  acceptedAt?: number
  error?: string
  retryAt?: number
}

function Controls() {
  const { call, run } = useCloud()
  const [status, update] = useState<Status>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let active = true
    call<Status>('notifyStatus')
      .then((s) => {
        if (active) update(s)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [call])
  const supported =
    process.env.NODE_ENV === 'production' &&
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  const denied = supported && Notification.permission === 'denied'
  async function save(form?: FormData) {
    if (busy) return
    fail('')
    wait(true)
    try {
      if (!form) {
        update(await call<Status>('notifyDisable'))
      } else {
        if ((await Notification.requestPermission()) !== 'granted') {
          fail('Push permission was not granted. In-app reminders remain available.')
          return
        }
        const registration = await navigator.serviceWorker.getRegistration()
        if (!registration?.active) {
          fail('The app is still installing. Stay online and try again.')
          return
        }
        const manager = registration.pushManager
        const subscription =
          (await manager.getSubscription()) ||
          (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: status!.key! }))
        update(
          await call<Status>('notifyEnable', {
            subscription: subscription.toJSON(),
            confirm: true,
            zone: form.get('zone'),
            from: form.get('from'),
            to: form.get('to'),
            changes: form.has('changes'),
          }),
        )
      }
      await run('state')
    } catch (e) {
      fail(
        e instanceof DOMException
          ? 'Unable to set up Web Push. Check browser permissions and try again.'
          : (e as Error).message,
      )
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!status && !error && <p role="status">Checking push availability…</p>}
      {status && (
        <>
          <p>
            {status.enabled
              ? 'A device is registered. Only the last device you enable receives pushes.'
              : 'Push is off. In-app reminders are still available.'}
          </p>
          {!status.key ? (
            <p className="muted">
              This server has no Web Push configuration. Scheduled checks can still update your
              account when the app is closed.
            </p>
          ) : !supported ? (
            <p className="muted">
              Use a production build over HTTPS with a supported browser. On iPhone and iPad, open
              the installed Home Screen app.
            </p>
          ) : denied ? (
            <p className="muted">
              Push permission is blocked. Allow notifications in your browser settings to enable
              this device.
            </p>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                void save(new FormData(e.currentTarget))
              }}
            >
              <p>
                Use the reminder times above. With permission, the worker can send a generic
                notification while the app is closed. No course or task names appear on your lock
                screen.
              </p>
              <label className="check">
                <input name="changes" type="checkbox" defaultChecked={status.changes ?? true} />{' '}
                Also notify me when deadlines change
              </label>
              <label>
                Quiet hours time zone
                <input
                  name="zone"
                  required
                  defaultValue={status.zone || Intl.DateTimeFormat().resolvedOptions().timeZone}
                />
              </label>
              <div className="fields">
                <label>
                  Quiet from
                  <input name="from" type="time" defaultValue={status.from || '22:00'} required />
                </label>
                <label>
                  Quiet until
                  <input name="to" type="time" defaultValue={status.to || '07:00'} required />
                </label>
              </div>
              <p className="muted">
                Use matching times to turn off quiet hours. Enabling this device replaces the
                previous one. Your push subscription is encrypted on the account server.
              </p>
              <button className="secondary" disabled={busy}>
                {status.enabled ? 'Save and use this device' : 'Enable push on this device'}
              </button>
            </form>
          )}
          {status.error && (
            <p role="status">
              {status.error}
              {status.retryAt
                ? ' Next check after ' + new Date(status.retryAt).toLocaleString()
                : ''}
            </p>
          )}
          {status.attemptedAt && (
            <p className="muted">
              Last push attempt · {new Date(status.attemptedAt).toLocaleString()}
            </p>
          )}
          {status.acceptedAt && (
            <p className="muted">
              Last accepted by push service · {new Date(status.acceptedAt).toLocaleString()}. Device
              delivery is unconfirmed.
            </p>
          )}
          {status.enabled && (
            <button type="button" className="link" onClick={() => save()} disabled={busy}>
              Disable account push
            </button>
          )}
        </>
      )}
    </>
  )
}

export default function Notifications() {
  const { username } = useCloud()
  return (
    <section className="panel">
      <h3>
        <BellRing /> Background notifications
      </h3>
      {username ? (
        <Controls key={username} />
      ) : (
        <p>
          Local reminders work while this app is open. Closed-tab notifications require a signed-in
          account, a running worker, Web Push configuration and browser permission.
        </p>
      )}
    </section>
  )
}
