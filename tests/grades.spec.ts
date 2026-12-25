import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const sheet = readFileSync('tests/fixtures/syllabus.txt', 'utf8')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const guide = (page: Page) => page.getByRole('tabpanel').locator('.guide')

async function course(page: Page, code: string) {
  await button(page, 'Courses').click()
  await page.locator('header').getByRole('button', { name: 'Add course' }).click()
  await page.getByLabel('Course code').fill(code)
  await page.getByRole('dialog').getByRole('button', { name: 'Add course' }).click()
  await page
    .locator('.courseGrid')
    .getByRole('button', { name: new RegExp('Open ' + code) })
    .click()
}

async function apply(page: Page) {
  await tab(page, 'Syllabus').click()
  await page.getByLabel('Paste or review syllabus text').fill(sheet)
  await button(page, 'Extract locally').click()
  await expect(page.getByRole('heading', { name: 'Review syllabus' })).toBeVisible()
  await button(page, 'Confirm and apply').click()
  await expect(tab(page, 'Grades')).toHaveAttribute('aria-selected', 'true')
}

test('the syllabus calculator separates real zeros and locked forecasts, even after replacing the syllabus', async ({
  page,
}) => {
  await page.goto('/')
  await course(page, 'CS 101')
  await apply(page)
  const hw = page.getByLabel('Actual score for Homework')
  const midterm = page.getByLabel('Actual score for Midterm exam')
  const predicted = page.getByLabel('Predicted score for Midterm exam')
  await expect(page.getByText('No graded work yet')).toBeVisible()
  await hw.fill('95')
  await page.getByLabel('Target scale').selectOption('A')
  await expect(guide(page)).toContainText('85% weighted average')
  await predicted.fill('80')
  await page.getByLabel('Lock estimate for Midterm exam').check()
  await expect(guide(page)).toContainText('90% on Final exam')
  await page.getByLabel('Scenario name').fill('Practice')
  await button(page, 'Save scenario').click()
  await button(page, 'Reset estimates').click()
  await expect(guide(page)).toContainText('85% weighted average')
  await expect(hw).toHaveValue('95')
  await expect(predicted).toHaveValue('')
  await button(page, 'Load Practice').click()
  await expect(predicted).toHaveValue('80')
  await midterm.fill('0')
  await expect(predicted).toBeDisabled()
  await expect(guide(page)).toContainText('170% on Final exam')
  await expect(guide(page)).toContainText('Maximum 68%')
  await apply(page)
  await button(page, 'Load Practice').click()
  await expect(midterm).toHaveValue('0')
  await expect(predicted).toBeDisabled()
  await expect(guide(page)).toContainText('Target unreachable')
  await midterm.fill('80')
  await page.getByLabel('Actual score for Final exam').fill('90')
  await expect(guide(page)).toContainText('Final grade meets the target')
  await expect(page.getByText('89%', { exact: true }).first()).toBeVisible()
  await tab(page, 'Assignments').click()
  await expect(page.getByRole('article')).toHaveCount(2)
  await course(page, 'CS 102')
  await tab(page, 'Grades').click()
  await expect(button(page, 'Set up grading rules')).toBeVisible()
  await expect(hw).toHaveCount(0)
  await expect(button(page, 'Load Practice')).toHaveCount(0)
})

test.describe('manual grade setup on mobile', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
  })
  test('a 500-point grading scheme can be created and projected without a key', async ({
    page,
  }) => {
    await page.goto('/')
    await course(page, 'HIST 201')
    await tab(page, 'Grades').click()
    await button(page, 'Set up grading rules').click()
    await button(page, 'Manual setup').click()
    await page.getByLabel('Grading method').selectOption('points')
    for (const [i, [name, points]] of [
      ['Papers', '380'],
      ['Exam', '120'],
    ].entries()) {
      await button(page, 'Add category').click()
      await page.getByLabel('Category ' + (i + 1), { exact: true }).fill(name)
      await page.getByLabel('Out of').nth(i).fill(points)
    }
    await button(page, 'Confirm and apply').click()
    await page.getByLabel('Actual score for Papers').fill('350')
    await expect(guide(page)).toContainText('Need 100 of 120 remaining points')
    await expect(guide(page)).toContainText('83.34% on Exam')
    await page.getByLabel('Predicted score for Exam').fill('110')
    await expect(page.getByText('92%', { exact: true })).toBeVisible()
    await page.getByLabel('Exempt Exam').check()
    await expect(page.getByLabel('Predicted score for Exam')).toBeDisabled()
    await expect(guide(page)).toContainText('Final grade meets the target')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0)
  })
})
