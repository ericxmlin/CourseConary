import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Only this test harness answers connection requests. No secret, school or AI service is used.
test.use({ trace: 'off', serviceWorkers: 'block', viewport: { width: 390, height: 844 } })

test('AI settings are optional and local planners never collect credentials', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  const panel = page.getByRole('region', { name: 'AI Settings' })
  await expect(panel).toContainText('Sign in to a sync account')
  await expect(panel.locator('input')).toHaveCount(0)
})

test('BYOK fixture validates active model, key replacement, provider isolation and consent', async ({
  page,
}) => {
  const account = {
    username: 'fixture',
    id: 'fictional-owner',
    revision: 1,
    connections: [],
    data: { tasks: [], courses: [], changes: [], leads: [], theme: 'dark', started: true },
  }
  const empty = {
    providers: ['openai', 'gemini'],
    models: [],
    connected: false,
    remembered: false,
    background: false,
    limit: 0,
    used: 0,
  }
  let connection: object = empty
  const tested: string[] = []
  const saved: Record<string, unknown>[] = []
  const token = randomUUID()
  await page.addInitScript(() => localStorage.setItem('canary-signed-in', 'yes'))
  await page.route('**/api/planner', (route) => {
    const body = route.request().postDataJSON()
    if (!body.op.startsWith('ai')) return route.fulfill({ json: account })
    expect(body.owner).toBe(account.id)
    if (body.op === 'aiTest') {
      tested.push(body.provider)
      if (body.key !== token)
        return route.fulfill({ status: 400, json: { error: 'Fixture rejected the credential.' } })
      return route.fulfill({
        json: { ...empty, provider: body.provider, models: ['fixture-one', 'fixture-two'] },
      })
    }
    expect(body).not.toHaveProperty('key')
    if (body.op === 'aiSave') {
      saved.push(body)
      connection = {
        ...empty,
        connected: true,
        provider: body.provider,
        models: ['fixture-one', 'fixture-two'],
        model: body.model,
        remembered: body.remember,
        background: body.background,
        limit: body.limit,
      }
    }
    if (body.op === 'aiDisconnect') connection = empty
    return route.fulfill({ json: connection })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  const panel = page.getByRole('region', { name: 'AI Settings' })
  const provider = panel.getByRole('combobox', { name: 'AI provider' })
  const model = panel.getByRole('combobox', { name: 'AI model' })
  const key = panel.getByLabel(/API key/)
  const testKey = panel.getByRole('button', { name: 'Test connection' })
  const remember = panel.getByLabel(/Remember my key/)
  const consent = panel.getByLabel(/Allow paid background/)
  const save = panel.getByRole('button', { name: 'Save preferences' })
  await expect(key).toHaveAttribute('type', 'password')
  await key.fill(randomUUID())
  await testKey.click()
  await expect(panel.getByRole('alert')).toContainText('rejected')
  await expect(key).toHaveValue('')
  await key.fill(token)
  await provider.selectOption('gemini')
  await expect(key).toHaveValue('')
  await key.fill(token)
  expect(tested).toEqual(['openai'])
  await testKey.click()
  await expect(panel).toContainText('Connection tested')
  await expect(panel).not.toContainText('Connected to')
  await expect(save).toBeDisabled()
  await model.selectOption('fixture-two')
  await expect(remember).not.toBeChecked()
  await expect(consent).toBeDisabled()
  await save.click()
  await expect(panel).toContainText('Connected to Gemini · fixture-two')
  expect(saved[0]).toMatchObject({
    provider: 'gemini',
    model: 'fixture-two',
    remember: false,
    background: false,
    usePending: true,
  })
  await model.selectOption('fixture-one')
  await remember.check()
  await expect(consent).not.toBeChecked()
  await consent.check()
  const limit = panel.getByLabel(/Daily background request limit/)
  await limit.fill('101')
  await save.click()
  await expect(limit).toHaveJSProperty('value', '101')
  expect(await limit.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true)
  expect(saved.length).toBe(1)
  await limit.fill('4')
  await save.click()
  await expect(panel).toContainText('0 of 4 requests')
  expect(saved[1]).toMatchObject({
    provider: 'gemini',
    model: 'fixture-one',
    remember: true,
    background: true,
    limit: 4,
    usePending: false,
  })
  await panel.getByRole('button', { name: 'Replace key' }).click()
  await key.fill(token)
  await testKey.click()
  await expect(remember).not.toBeChecked()
  await expect(consent).not.toBeChecked()
  await provider.selectOption('openai')
  await expect(model).toHaveCount(0)
  await expect(key).toHaveValue('')
  await panel.getByRole('button', { name: 'Disconnect AI' }).click()
  await expect(panel).toContainText('No active AI connection')
  expect(tested).toEqual(['openai', 'gemini', 'gemini'])
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    token,
  )
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})
