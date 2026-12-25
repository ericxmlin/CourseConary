import { resolve } from 'node:path'
import { chromium, expect, test } from '@playwright/test'

test.skip(
  Boolean(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH),
  'Use bundled Playwright Chromium in CI. Managed Chromium may prohibit unpacked extensions.',
)

test('fresh extension starts its MV3 worker and popup without any site grants', async () => {
  const folder = resolve('extension')
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder],
  })
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker', { timeout: 10000 }))
    const url = new URL(worker.url())
    expect(url.protocol).toBe('chrome-extension:')
    expect(url.pathname).toBe('/background.js')
    const state = await worker.evaluate(async () => {
      const { chrome } = globalThis as typeof globalThis & {
        chrome: {
          runtime: {
            getManifest: () => {
              manifest_version: number
              name: string
              action: { default_popup: string }
            }
          }
          permissions: { getAll: () => Promise<{ origins?: string[] }> }
          scripting: { getRegisteredContentScripts: () => Promise<unknown[]> }
        }
      }
      return {
        manifest: chrome.runtime.getManifest(),
        hosts: (await chrome.permissions.getAll()).origins ?? [],
        scripts: await chrome.scripting.getRegisteredContentScripts(),
      }
    })
    expect(state.manifest).toMatchObject({
      manifest_version: 3,
      name: 'Course Canary',
      action: { default_popup: 'popup.html' },
    })
    expect(state.hosts).toEqual([])
    expect(state.scripts).toEqual([])
    const popup = await context.newPage()
    await popup.goto(new URL('popup.html', url).href)
    await expect(popup.getByRole('heading', { name: 'Course Canary' })).toBeVisible()
    await expect(popup.getByText('No active pairings.')).toBeVisible()
    const code = popup.getByLabel('Pairing code from Sources')
    await expect(code).toHaveAttribute('type', 'password')
    await code.fill('invalid code')
    await expect(popup.getByText('Paste a complete, unexpired pairing code.')).toBeVisible()
    await expect(popup.getByRole('button', { name: 'Pair course page' })).toBeDisabled()
  } finally {
    await context.close()
  }
})
