import { test, expect, type Page } from '@playwright/test'

const root = '/CourseConary/'

async function mascot(page: Page, name: string) {
  const image = page.locator(`img[src$="/mascots/${name}.png"]`)
  await expect(image).toBeVisible()
  await expect(image).toHaveJSProperty(
    'src',
    new URL(root + 'mascots/' + name + '.png', page.url()).href,
  )
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
}

test.beforeEach(async ({ page }) => {
  // Pick Monday afternoon in the browser's local zone, including on remote runners.
  const monday = await page.evaluate(() => new Date(2026, 11, 21, 13).getTime())
  await page.clock.setFixedTime(monday)
  await page.goto('./')
  expect(new URL(page.url()).pathname).toBe(root)
  await expect(page.locator('.hero')).toContainText('2 tasks due today')
  await expect(page.getByRole('article')).toHaveCount(7)
  await mascot(page, 'planner')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})

test.describe('desktop demo', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('first visit, progress, reset and persistent opt-out', async ({ page }) => {
    const lab = page.getByRole('checkbox', { name: /Lab 3/ })
    const dialog = page.getByRole('dialog')
    const bar = page.locator('.demoBar')
    await lab.click()
    await expect(lab).toBeChecked()
    await page.reload()
    await expect(lab).toBeChecked()
    await expect(page.locator('.hero')).toContainText('1 task due today')

    await bar.getByRole('button', { name: 'Reset demo' }).click()
    await dialog.getByRole('button', { name: 'Reset demo' }).click()
    await expect(dialog).toBeHidden()
    await expect(lab).not.toBeChecked()
    await expect(page.getByRole('article')).toHaveCount(7)
    await expect(page.locator('.hero')).toContainText('2 tasks due today')

    await page.getByRole('button', { name: 'Calendar', exact: true }).click()
    const week = page.getByRole('region', { name: 'Schedule' })
    await expect(week.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(week).toContainText('Newton Hall, Room 204')

    await bar.getByRole('button', { name: 'Clear demo' }).click()
    await dialog.getByRole('button', { name: 'Clear demo' }).click()
    await expect(page.getByText('Try demo', { exact: true })).toBeVisible()
    await page.reload()
    await mascot(page, 'campus')
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(bar).toBeHidden()
  })
})

test.describe('mobile demo', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('reminders, agenda, scoped PWA and offline sample import preview', async ({
    page,
    context,
  }) => {
    const dialog = page.getByRole('dialog')
    await page.getByRole('button', { name: 'Reminders' }).click()
    await mascot(page, 'reminder')
    await expect(dialog.getByRole('region', { name: 'Active reminders' })).toContainText('Lab 3')
    await expect(dialog).toContainText('Sorting Visualizer')
    await dialog.getByRole('button', { name: 'Close' }).click()
    await mascot(page, 'planner')
    await page.getByRole('button', { name: 'Calendar', exact: true }).click()
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page.getByRole('region', { name: 'Schedule' })).toContainText(
      'Newton Hall, Room 204',
    )

    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 12000 })
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
    expect(scope).toBe(page.url())
    await context.setOffline(true)
    const response = await page.reload()
    expect(response?.fromServiceWorker()).toBe(true)
    await expect(page.getByRole('article')).toHaveCount(7)
    await mascot(page, 'planner')

    const manifest = await page
      .locator('link[rel="manifest"]')
      .evaluate(async (link: HTMLLinkElement) => (await fetch(link.href)).json())
    expect(manifest).toMatchObject({ scope: root, start_url: root })
    const assets = [
      'campus.svg',
      ...manifest.icons.map((icon: { src: string }) => icon.src),
      ...['planner', 'campus', 'focus', 'celebration', 'reminder', 'help'].map(
        (name) => 'mascots/' + name + '.png',
      ),
    ]
    await page.evaluate(async (paths) => {
      await Promise.all(
        paths.map(async (path) => {
          const image = new Image()
          image.src = path
          if (!image.src.startsWith(location.href))
            throw new Error('Asset outside demo scope: ' + image.src)
          await image.decode()
        }),
      )
    }, assets)

    await page.getByRole('button', { name: 'Import', exact: true }).click()
    const sample = dialog.getByRole('link', { name: 'Download sample calendar' })
    await expect(sample).toHaveJSProperty('href', scope + 'sample.ics')
    const calendar = await sample.evaluate(async (link: HTMLAnchorElement) =>
      (await fetch(link.href)).text(),
    )
    expect(calendar).toContain('BEGIN:VCALENDAR')
    await dialog.getByLabel('Calendar file (.ics)').setInputFiles({
      name: 'sample.ics',
      mimeType: 'text/calendar',
      buffer: Buffer.from(calendar),
    })
    await dialog.getByRole('button', { name: 'Preview import' }).click()
    await mascot(page, 'help')
    await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Lab 3')
  })
})

test('quick tour opens real records and the right exam day, even from Calendar', async ({
  page,
}) => {
  const tour = page.getByRole('button', { name: 'Quick tour' })
  const dialog = page.getByRole('dialog')
  await tour.click()
  await dialog.getByRole('button', { name: /Lab 3/ }).click()
  await expect(dialog).toContainText('Late cutoff')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await tour.click()
  await dialog.getByRole('button', { name: 'What changed?', exact: false }).click()
  await expect(dialog).toContainText('Sorting Visualizer')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Calendar', exact: true }).click()
  await tour.click()
  await dialog.getByRole('button', { name: /Find the exam room/ }).click()
  const schedule = page.getByRole('region', { name: 'Schedule' })
  await expect(schedule.getByRole('button', { name: 'Day', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(schedule).toContainText('Newton Hall, Room 204')
})

test('the public demo can review the sample syllabus and run forecasts without credentials', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Courses').click()
  await button('Upload syllabus').first().click()
  await button('Load example syllabus').click()
  await expect(page.getByLabel('Paste or review syllabus text')).toHaveValue(
    /Homework contributes 40%/,
  )
  await button('Extract locally').click()
  await expect(page.getByLabel('Location').first()).toHaveValue('Lab Hall 201')
  await button('Confirm and apply').click()
  await page.getByLabel('Actual score for Homework').fill('95')
  await page.getByLabel('Target scale').selectOption('A')
  await expect(page.locator('.guide')).toContainText('85% weighted average')
  await page.getByLabel('Predicted score for Midterm exam').fill('80')
  await page.getByLabel('Lock estimate for Midterm exam').check()
  await expect(page.locator('.guide')).toContainText('90% on Final exam')
  await button('Settings').click()
  await expect(page.locator('input[type="password"]')).toHaveCount(0)
})

test('the optional desktop extension is available as a ZIP', async ({ request }) => {
  const file = await request.get('./course-canary-extension.zip')
  expect(file.ok()).toBe(true)
  const archive = await file.body()
  expect(archive.subarray(0, 4).toString('hex')).toBe('504b0304')
  expect(archive.includes(Buffer.from('manifest.json'))).toBe(true)
})
