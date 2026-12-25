import { expect, test, type Page } from '@playwright/test'

test.use({ trace: 'off', serviceWorkers: 'block', viewport: { width: 390, height: 844 } })

// All HTTP responses in this fixture come from Playwright. No school account is used.
async function fixture(page: Page, enabled: boolean, connected: boolean) {
  const origin = 'https://canvas.example.edu'
  const course = { id: 'local-cs', name: 'Algorithms', code: 'CS 101', color: '#7772e9' }
  const enrollment = { id: '42', code: 'CS 101A', name: 'Algorithms', url: origin + '/courses/42' }
  const source = {
    id: 'course-binding',
    courses: [course.id],
    kind: 'canvas',
    name: enrollment.code,
    coverage: 'Fixture only',
    added: 1,
    changed: 0,
    pending: 0,
    interval: 30,
    url: enrollment.url,
  }
  const account = {
    id: 'fixture-owner',
    username: 'fictional',
    revision: 1,
    data: { courses: [course], tasks: [], changes: [], theme: 'light', leads: [], started: true },
  }
  const state = { enabled, connected, linked: false, stale: false, redirect: origin, loaded: 0 }
  const panel = page.getByRole('region', { name: 'Canvas API' })
  await page.addInitScript(() => localStorage.setItem('canary-signed-in', 'yes'))
  await page.route(/^https:/, (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'OAuth fixture only' }),
  )
  await page.route('**/api/planner', (route) => {
    const body = route.request().postDataJSON()
    if (body.op.startsWith('canvas')) expect(body.owner).toBe(account.id)
    switch (body.op) {
      case 'aiStatus':
        return route.fulfill({ json: { connected: false, providers: [] } })
      case 'canvasStatus':
        return route.fulfill({
          json: { enabled: state.enabled, connected: state.connected, origin },
        })
      case 'canvasStart':
        return route.fulfill({ json: { url: state.redirect + '/login/oauth2/auth' } })
      case 'canvasCourses':
        state.loaded++
        if (state.stale)
          return route.fulfill({ status: 401, json: { error: 'Expired. Reconnect Canvas.' } })
        return route.fulfill({ json: { courses: [enrollment] } })
      case 'canvasLink':
        expect(body).toMatchObject({ courseId: course.id, remoteId: enrollment.id })
        state.linked = true
        break
      case 'canvasRevoke':
        state.connected = false
        state.linked = false
        break
    }
    return route.fulfill({ json: { ...account, connections: state.linked ? [source] : [] } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Courses', exact: true }).click()
  await page.getByRole('button', { name: /^Open CS 101/ }).click()
  await page.getByRole('tab', { name: 'Sources' }).click()
  return { panel, state, origin }
}

test('unconfigured Canvas leaves the feed available and OAuth trusts only the school origin', async ({
  page,
}) => {
  const { panel, state, origin } = await fixture(page, false, false)
  await expect(panel).toContainText('OAuth is unavailable')
  await expect(panel.getByRole('button', { name: 'Connect Canvas' })).toHaveCount(0)
  await expect(page.getByLabel('Private Canvas iCal URL')).toBeVisible()
  state.enabled = true
  await page.getByRole('tab', { name: 'Overview' }).click()
  await page.getByRole('tab', { name: 'Sources' }).click()
  const connect = panel.getByRole('button', { name: 'Connect Canvas' })
  state.redirect = 'https://other.example.edu'
  await connect.click()
  await expect(panel.getByRole('alert')).toContainText('could not be verified')
  state.redirect = origin
  await connect.click()
  await expect(page).toHaveURL(origin + '/login/oauth2/auth')
  await expect(page.locator('body')).toContainText('OAuth fixture only')
})

test('Canvas enrollment lookup, explicit mapping and account revocation are separate', async ({
  page,
}) => {
  const { panel, state } = await fixture(page, true, true)
  const load = panel.getByRole('button', { name: 'Load Canvas courses' })
  await expect(load).toBeVisible()
  expect(state.loaded).toBe(0)
  state.stale = true
  await load.click()
  await expect(panel.getByRole('alert')).toContainText('Reconnect')
  state.stale = false
  await load.click()
  const confirm = panel.getByRole('button', { name: 'Confirm Canvas course' })
  await expect(confirm).toBeDisabled()
  await panel.getByRole('combobox').selectOption('42')
  expect(state.linked).toBe(false)
  await confirm.click()
  await expect(panel).toContainText('Linked to CS 101A')
  await expect(page.getByRole('button', { name: 'Sync now' })).toHaveCount(1)
  const revoke = panel.getByRole('button', { name: 'Revoke Canvas for all courses' })
  page.once('dialog', (dialog) => dialog.dismiss())
  await revoke.click()
  await expect(panel).toContainText('Linked to CS 101A')
  page.once('dialog', (dialog) => dialog.accept())
  await revoke.click()
  await expect(panel.getByRole('button', { name: 'Connect Canvas' })).toBeVisible()
  await expect(page.getByLabel('Private Canvas iCal URL')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})
