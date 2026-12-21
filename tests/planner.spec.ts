import { test, expect, type Page } from '@playwright/test'

test.use({
  timezoneId: 'America/New_York',
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
})

function bird(page: Page, name: string) {
  return page.locator('img[src="/mascots/' + name + '.png"]')
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const dialog = page.getByRole('dialog')
  if (await dialog.count())
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-21T13:00:00-05:00'))
  await page.goto('/')
  await expect(bird(page, 'campus')).toBeVisible()
  await fits(page)
})

test('mobile demo, reminders, celebration, daily calendar, dark theme and offline persistence', async ({
  page,
  context,
}) => {
  const dialog = page.getByRole('dialog')
  await page.getByText('Try demo').click()
  await expect(bird(page, 'planner')).toBeVisible()
  await expect(page.getByText('2 tasks due today')).toBeVisible()
  await fits(page)
  await page.getByRole('button', { name: 'Reminders' }).click()
  await expect(bird(page, 'reminder')).toBeVisible()
  await expect(bird(page, 'planner')).toBeHidden()
  await expect(dialog).toContainText('8:00 PM EST')
  await expect(dialog).toContainText('Sorting Visualizer')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(bird(page, 'planner')).toBeVisible()
  await page.getByRole('checkbox', { name: /Lab 3/ }).click()
  await expect(bird(page, 'celebration')).toBeHidden()
  await page.getByRole('checkbox', { name: /Memory/ }).click()
  await expect(bird(page, 'celebration')).toBeVisible()
  await expect(bird(page, 'planner')).toBeVisible()
  await page.getByRole('button', { name: 'Calendar', exact: true }).click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('region', { name: 'Schedule' })).toContainText('Newton Hall, Room 204')
  await fits(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'dark', exact: true }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'dark')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await expect(bird(page, 'planner')).toBeVisible()
  await expect(bird(page, 'celebration')).toBeHidden()
  await expect(page.getByRole('checkbox', { name: /Lab 3/ })).toBeChecked()
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.hero img')).toHaveJSProperty('complete', true)
  expect(
    await page.locator('.hero img').evaluate((img) => (img as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0)
  await fits(page)
})

test('manual course, Time TBD, exam validation, demo isolation, edit and delete', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  await page.getByText('Add manually').click()
  await fits(page)
  await dialog.getByLabel('Title').fill('Field work')
  await dialog.getByLabel('Course code').fill('BIO 201')
  await dialog.getByLabel('Course name').fill('Ecology')
  await dialog.getByRole('button', { name: 'Add task' }).click()
  const row = page.getByRole('article').filter({ hasText: 'Field work' })
  await expect(row).toContainText('Time TBD')
  await row.getByRole('button', { name: /Field work/ }).click()
  await expect(dialog).toContainText('Submission not confirmed by platform')
  await dialog.getByRole('button', { name: 'Edit task' }).click()
  await dialog.getByRole('combobox', { name: 'Type', exact: true }).selectOption('Final')
  await dialog.getByLabel('Start time').fill('16:00')
  await dialog.getByLabel('End time').fill('2026-12-21T15:30')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByRole('alert')).toContainText('after the start')
  await dialog.getByLabel('End time').fill('2026-12-21T18:30')
  await dialog.getByLabel('Room or meeting link').fill('Science 301')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(row).toContainText('Science 301')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Try demo' }).click()
  await expect(row).toBeVisible()
  await page.getByLabel('Filter by course').selectOption('demo-math')
  await expect(row).toBeHidden()
  await page.getByRole('button', { name: 'Clear demo' }).click()
  await dialog.getByRole('button', { name: 'Clear demo' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await row.getByRole('button', { name: /Field work/ }).click()
  await expect(dialog).toContainText('6:30 PM EST')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Delete task' }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Courses', exact: true }).click()
  await page.getByRole('button', { name: 'Edit BIO 201' }).click()
  await dialog.getByRole('button', { name: 'Delete course' }).click()
  await dialog.getByRole('button', { name: 'Delete course' }).click()
  await expect(page.getByText('Add your first course')).toBeVisible()
})

test('invalid calendar is recoverable and a multi-event preview can be canceled', async ({ page }) => {
  await page.getByText('Import calendar', { exact: true }).click()
  const file = page.getByLabel('Calendar file (.ics)')
  const preview = page.getByRole('button', { name: 'Preview import' })
  const upload = async (text: string) => {
    await file.setInputFiles({
      name: 'schedule.ics',
      mimeType: 'text/calendar',
      buffer: Buffer.from(text),
    })
    await preview.click()
  }
  await upload('not a calendar')
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  const event = (id: number) =>
    [
      'BEGIN:VEVENT',
      'UID:' + id,
      'SUMMARY:CS 101 Lab ' + id,
      'DTSTART;VALUE=DATE:20261223',
      'END:VEVENT',
    ].join('\r\n')
  await upload(['BEGIN:VCALENDAR', 'VERSION:2.0', event(1), event(2), 'END:VCALENDAR'].join('\r\n'))
  await expect(page.getByText('Review 1 of 2')).toBeVisible()
  await fits(page)
  await page.getByText('Confirm & next').click()
  await expect(page.getByText('Review 2 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await expect(bird(page, 'campus')).toBeVisible()
})

test('a stale tab cannot overwrite newer planner data', async ({ page, context }) => {
  const other = await context.newPage()
  await other.goto('/')
  await expect(bird(other, 'campus')).toBeVisible()
  await page.getByText('Try demo').click()
  await expect(page.getByText('2 tasks due today')).toBeVisible()
  await other.getByRole('button', { name: 'Settings', exact: true }).click()
  await other.getByRole('button', { name: 'light', exact: true }).click()
  await expect(other.getByText(/planner changed in another tab/)).toBeVisible()
  await other.getByRole('button', { name: 'Reload' }).click()
  await expect(other.getByRole('article')).toHaveCount(7)
})
