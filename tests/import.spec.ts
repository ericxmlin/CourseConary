import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'

test.use({ timezoneId: 'America/New_York', viewport: { width: 1440, height: 900 } })

const sample = readFileSync('public/sample.ics', 'utf8')
const friday = 'Fri, Dec 25, 6:00 PM EST'
const sunday = 'Sun, Dec 27, 6:00 PM EST'
const notes = 'Include the complexity analysis.'

function lab(page: Page) {
  return page.getByRole('article').filter({ hasText: 'Lab 3' })
}

async function preview(page: Page, file: string, initial = false) {
  const dialog = page.getByRole('dialog')
  await page
    .getByRole('button', { name: initial ? /^Import calendar/ : /^Import$/ })
    .first()
    .click()
  await dialog.getByLabel('Calendar file (.ics)').setInputFiles({
    name: initial ? 'sample.ics' : 'download.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(file),
  })
  await dialog.getByRole('button', { name: 'Preview import' }).click()
  await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Lab 3')
  await expect(dialog.locator('img[src="/mascots/help.png"]')).toBeVisible()
}

async function confirm(page: Page) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Confirm import' }).click()
  await expect(dialog).toBeHidden()
  await expect(lab(page)).toHaveCount(1)
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00-05:00'))
  await page.goto('/')
  await preview(page, sample, true)
  await expect(page.getByLabel('Course code')).toHaveValue('CS 101')
  await page.getByLabel('Personal notes').fill(notes)
  await confirm(page)
  await expect(lab(page)).toContainText(friday)
})

test('calendar updates move one deadline across list, agenda and in-app reminders', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  const bell = page.getByRole('button', { name: 'Reminders', exact: true })
  const close = dialog.getByRole('button', { name: 'Close', exact: true })
  const active = dialog.getByRole('region', { name: 'Active reminders' })

  await preview(page, sample)
  await expect(dialog).toContainText('Existing event')
  await confirm(page)
  await bell.click()
  await expect(active).toContainText(friday)
  await close.click()

  await preview(page, sample.replace('20261225T180000', '20261227T180000'))
  await expect(dialog).toContainText('Previous: ' + friday)
  await expect(dialog).toContainText('Imported: ' + sunday)
  await confirm(page)
  await expect(lab(page)).toContainText(sunday)
  await bell.click()
  await expect(active).toBeVisible()
  await expect(active).not.toContainText('Lab 3')
  await close.click()

  await page.getByRole('button', { name: 'Calendar', exact: true }).click()
  const schedule = page.getByRole('region', { name: 'Schedule' })
  const event = schedule.getByRole('button', { name: /Lab 3/ })
  await expect(event).toHaveCount(1)
  await schedule.getByRole('button', { name: 'Friday, December 25, 2026' }).click()
  await expect(event).toHaveCount(0)
  await schedule.getByRole('button', { name: 'Sunday, December 27, 2026' }).click()
  await expect(event).toContainText('6:00 PM EST')
  await event.click()
  await expect(dialog).toContainText(notes)
  await close.click()

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('checkbox', { name: '3 days before' }).check()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await bell.click()
  await expect(active).toContainText(sunday)
  await expect(active).not.toContainText(friday)
  await close.click()

  const done = lab(page).getByRole('checkbox')
  await done.click()
  await expect(done).toBeChecked()
  await page.reload()
  await expect(done).toBeChecked()
  await bell.click()
  await expect(active).toBeVisible()
  await expect(active).not.toContainText('Lab 3')
  await close.click()
  await done.click()
  await expect(done).not.toBeChecked()
})

test('an explicit merge keeps the source and submission links and accepts a manual correction', async ({
  page,
}) => {
  const dialog = page.getByRole('dialog')
  const link = 'https://www.gradescope.com/courses/1/assignments/3'
  await page.getByRole('button', { name: 'Import', exact: true }).first().click()
  await dialog.getByRole('button', { name: 'Announcement' }).click()
  await dialog.getByLabel('Announcement text').fill('CS 101 Lab 3 is due December 27, 2026 at 6 PM.')
  await dialog.getByLabel('Source URL').fill(link)
  await dialog.getByLabel('This is also the submission link').check()
  await dialog.getByRole('button', { name: 'Preview import' }).click()
  await dialog.getByLabel('Possible duplicate').selectOption({ index: 1 })
  await expect(dialog).toContainText('Previous: ' + friday)
  await expect(dialog).toContainText('Imported: ' + sunday)
  await dialog.getByLabel('Due time').fill('19:30')
  await confirm(page)
  await expect(lab(page)).toContainText('Sun, Dec 27, 7:30 PM EST')
  await lab(page).getByRole('button', { name: /Lab 3/ }).first().click()
  await expect(dialog).toContainText(notes)
  await expect(dialog.locator('a[href="https://example.edu/cs101/lab3"]')).toHaveText('View source')
  await expect(dialog.getByRole('link', { name: 'Go to submission' })).toHaveAttribute('href', link)
})
