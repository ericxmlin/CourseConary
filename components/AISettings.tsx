import { useEffect, useRef, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useCloud } from '../lib/cloud'
import { isDemoBuild } from '../lib/site'

const providers = { openai: 'OpenAI', gemini: 'Gemini' }
type Provider = keyof typeof providers

interface AIStatus {
  providers: Provider[]
  provider?: Provider
  model?: string
  models: string[]
  connected: boolean
  remembered: boolean
  background: boolean
  limit: number
  used: number
  expiresAt?: number
}

function useConnection() {
  const { username, call } = useCloud()
  const [status, setStatus] = useState<AIStatus>()
  const [failure, fail] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!username || isDemoBuild) return
    let live = true
    call<AIStatus>('aiStatus')
      .then((value) => {
        if (live) {
          fail('')
          setStatus(value)
        }
      })
      .catch((error) => {
        if (live) fail(error.message)
      })
    return () => {
      live = false
    }
  }, [username, call, attempt])

  const expires = status?.expiresAt
  useEffect(() => {
    if (!expires) return
    const timer = setTimeout(
      () => {
        setStatus(undefined)
        retry((n) => n + 1)
      },
      Math.max(0, expires - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [expires])

  const label =
    username &&
    !failure &&
    status?.connected &&
    status.provider &&
    status.model &&
    status.providers.includes(status.provider)
      ? providers[status.provider] + ' · ' + status.model
      : ''
  return { status, setStatus, failure, reload: () => retry((n) => n + 1), ready: !!label, label }
}

export function useAI() {
  const { status, label, ready } = useConnection()
  return { label, ready, provider: status?.provider, model: status?.model }
}

function Preferences({ status, save }: { status: AIStatus; save: (value: AIStatus) => void }) {
  const { call, run } = useCloud()
  const saved =
    status.provider && status.providers.includes(status.provider) ? status.provider : undefined
  const active = !!saved && status.connected
  const catalog = status.models.length ? status.models : status.model ? [status.model] : []
  const [provider, select] = useState<Provider>(saved ?? status.providers[0])
  const [models, list] = useState(active ? catalog : [])
  const [model, choose] = useState(active ? (status.model ?? '') : '')
  const [remember, retain] = useState(active && status.remembered)
  const [background, allow] = useState(active && status.background)
  const [limit, setLimit] = useState(active && status.background ? String(status.limit) : '')
  const [replace, replacing] = useState(false)
  const [pending, tested] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, inform] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const current = provider === saved && status.connected && !replace
  const name = providers[provider]

  function reset(next: Provider, changeKey = false) {
    const restore = next === saved && status.connected && !changeKey
    select(next)
    replacing(changeKey)
    tested(false)
    list(restore ? catalog : [])
    choose(restore ? (status.model ?? '') : '')
    retain(restore && status.remembered)
    allow(restore && status.background)
    setLimit(restore && status.background ? String(status.limit) : '')
    fail('')
    inform('')
    if (input.current) input.current.value = ''
  }

  async function submit(action: 'aiTest' | 'aiSave' | 'aiDisconnect') {
    if (busy) return
    fail('')
    inform('')
    wait(true)
    try {
      if (action === 'aiTest') {
        const key = input.current?.value.trim()
        if (input.current) input.current.value = ''
        if (!key && !current) throw new Error('Enter your API key to test the connection.')
        const result = await call<AIStatus>('aiTest', { provider, key })
        if (!result.models.length)
          throw new Error('No compatible models are available for this key.')
        list(result.models)
        choose(result.models.includes(model) ? model : '')
        tested(!!key)
        if (current) inform('Connection tested. Available models refreshed.')
      } else {
        const result = await call<AIStatus>(
          action,
          action === 'aiSave'
            ? {
                provider,
                model,
                usePending: pending,
                remember,
                background,
                limit: background ? Number(limit) : 0,
              }
            : {},
        )
        save(result)
        await run('state')
      }
    } catch (err) {
      fail((err as Error).message)
      if (action === 'aiTest') {
        list([])
        choose('')
      }
    } finally {
      wait(false)
    }
  }

  return (
    <form
      className="stack"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        void submit(current || pending ? 'aiSave' : 'aiTest')
      }}
    >
      {!!status.providers.length && (
        <fieldset disabled={busy} className="stack">
          <label>
            AI provider
            <select value={provider} onChange={(e) => reset(e.target.value as Provider)}>
              {status.providers.map((id) => (
                <option key={id} value={id}>
                  {providers[id]}
                </option>
              ))}
            </select>
          </label>
          <p>
            Your server at {window.location.host} sends the key to {name} for authentication. Test
            connection lists compatible models without sending coursework or running a paid
            generation. Your server keeps the test key in memory for up to five minutes.
          </p>
          {current ? (
            <div className="flex flex-wrap gap-3">
              <button type="button" className="secondary" onClick={() => reset(provider, true)}>
                Replace key
              </button>
              <button type="button" className="link" onClick={() => void submit('aiTest')}>
                Test connection
              </button>
            </div>
          ) : pending ? (
            <div className="inset">
              <p role="status">
                Connection tested. Choose a model and save within five minutes to use this key.
              </p>
              <button type="button" className="link" onClick={() => reset(provider, true)}>
                Use a different key
              </button>
            </div>
          ) : (
            <label>
              {name} API key
              <input
                ref={input}
                type="password"
                required
                minLength={8}
                maxLength={512}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </label>
          )}
          {notice && <p role="status">{notice}</p>}
          {(current || pending) && (
            <>
              <label>
                AI model
                <select
                  required
                  value={model}
                  onChange={(e) => {
                    choose(e.target.value)
                    allow(false)
                  }}
                >
                  <option value="" disabled>
                    Choose a compatible model
                  </option>
                  {models.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {name} receives the course excerpts you approve for website, syllabus and study
                assistance. You pay for requests on your provider account. No paid fallback is used.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => {
                    retain(e.target.checked)
                    if (!e.target.checked) allow(false)
                  }}
                />
                Remember my key in encrypted storage for this account
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={background}
                  disabled={!remember || !model}
                  onChange={(e) => allow(e.target.checked)}
                />
                Allow paid background analysis of changed public course pages, even when the app is
                closed
              </label>
              {background && (
                <label>
                  Daily background request limit (1–100, resets at midnight UTC)
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    required
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                </label>
              )}
              {remember ? (
                <p>Your saved key remains available after sign-out. Disconnect to remove it.</p>
              ) : (
                <p>
                  Session only. Your key stays in server memory for up to 30 minutes or until
                  sign-out. Background AI requires a saved key.
                </p>
              )}
            </>
          )}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-3">
        {!!status.providers.length && (
          <button className="primary" disabled={busy || ((current || pending) && !model)}>
            {current || pending ? 'Save preferences' : 'Test connection'}
          </button>
        )}
        {status.connected && saved && !current && (
          <button className="link" type="button" disabled={busy} onClick={() => reset(saved)}>
            Cancel changes
          </button>
        )}
        {(status.provider || pending) && (
          <button
            className="danger"
            type="button"
            disabled={busy}
            onClick={() => void submit('aiDisconnect')}
          >
            Disconnect AI
          </button>
        )}
      </div>
      {busy && <p role="status">Checking AI settings…</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default function AISettings() {
  const { username } = useCloud()
  const { status, setStatus, failure, reload, label, ready } = useConnection()
  const [changes, setChanges] = useState(0)

  return (
    <section className="panel" aria-label="AI Settings">
      <h3>
        <KeyRound /> AI Settings
      </h3>
      <p>
        AI is optional. Manual entry, syllabus review and grade calculations work without a key.
      </p>
      {isDemoBuild ? (
        <p>API key entry is unavailable on this public demo. Use a trusted private deployment.</p>
      ) : !username ? (
        <p>Sign in to a sync account on a trusted server to configure your own AI provider.</p>
      ) : !window.isSecureContext ? (
        <p>Open the app over HTTPS to configure AI.</p>
      ) : failure ? (
        <div>
          <p role="alert">{failure}</p>
          <button className="link" onClick={reload}>
            Retry
          </button>
        </div>
      ) : !status ? (
        <p role="status">Checking available AI providers…</p>
      ) : (
        <>
          <p role="status" className="inset">
            {ready ? (
              <>
                <strong>Connected to {label}.</strong>{' '}
                {status.remembered ? 'Saved key.' : 'Session key.'}{' '}
                {status.expiresAt && (
                  <>Expires at {new Date(status.expiresAt).toLocaleTimeString()}. </>
                )}
                {status.background ? (
                  <>
                    Background AI is on. {status.used} of {status.limit} requests used today.
                  </>
                ) : (
                  'Background AI is off.'
                )}
              </>
            ) : status.providers.length ? (
              'No active AI connection. Test your key to get started.'
            ) : (
              'This server has no approved AI providers. Key entry is unavailable.'
            )}
          </p>
          <Preferences
            key={changes}
            status={status}
            save={(result) => {
              setStatus(result)
              setChanges((n) => n + 1)
            }}
          />
        </>
      )}
    </section>
  )
}
