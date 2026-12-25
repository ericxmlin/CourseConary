import { parsePair, permissions } from './registry.mjs'

const el = (id) => document.getElementById(id)
const message = (text) => {
  el('message').textContent = text
}
const request = async (fields) => {
  const result = await chrome.runtime.sendMessage(fields)
  if (!result?.ok) throw new Error()
  return result
}
const failure = () =>
  message('Unable to update this pairing. Check permissions or copy a new code.')
const code = el('code')
let draft
function clear() {
  code.value = ''
  draft = undefined
  el('pair').disabled = true
  el('sites').textContent = 'Review both sites before granting access.'
}

code.addEventListener('input', () => {
  try {
    draft = parsePair(JSON.parse(code.value))
  } catch {
    draft = undefined
  }
  el('pair').disabled = !draft
  el('sites').textContent = draft
    ? 'Open ' +
      draft.url +
      ' to request a check from ' +
      draft.app +
      '. Only grant access if you trust both sites.'
    : 'Paste a complete, unexpired pairing code.'
})
document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const pair = parsePair(draft)
  clear()
  if (!pair) return failure()
  try {
    if (!(await chrome.permissions.request({ origins: permissions(pair) })))
      return message('Permission denied. The page was not paired.')
    await request({ action: 'add', pair })
    message('Page paired. Open it to request a sync, then check Sources for the result.')
    await render()
  } catch {
    failure()
  }
})
async function render() {
  const { pairs } = await request({ action: 'list' })
  const root = el('pages')
  root.replaceChildren()
  if (!pairs.length) root.textContent = 'No active pairings.'
  for (const { url, app, connectionId, expires } of pairs) {
    const item = document.createElement('article')
    const title = document.createElement('strong')
    title.textContent = url
    const info = document.createElement('p')
    info.textContent = app + ' · Expires ' + new Date(expires).toLocaleDateString()
    const remove = document.createElement('button')
    remove.textContent = 'Unpair'
    remove.addEventListener('click', async () => {
      try {
        await request({ action: 'remove', app, connectionId })
        message('Pairing removed from Chrome.')
        await render()
      } catch {
        failure()
      }
    })
    item.append(title, info, remove)
    root.append(item)
  }
}
render().catch(failure)
