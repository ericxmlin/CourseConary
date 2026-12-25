import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
test('locally read PDF, review without side effects, apply and repeat on mobile', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await page.getByText('Try demo', { exact: true }).click()
  await button('Courses').click()
  await button('Upload syllabus').first().click()
  const doc = await context.newPage()
  const text = readFileSync('tests/fixtures/syllabus.txt', 'utf8')
  await doc.setContent('<pre>' + text + '</pre>')
  const file = await doc.pdf()
  await doc.close()
  await page
    .getByLabel('PDF syllabus', { exact: true })
    .setInputFiles({ name: 'course.pdf', mimeType: 'application/pdf', buffer: file })
  await expect(page.getByLabel('Paste or review syllabus text')).toHaveValue(
    /\[Page 1\][\s\S]+Homework/,
    { timeout: 15000 },
  )
  await button('Extract locally').click()
  await expect(page.getByText('Review syllabus', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Weight %').first()).toHaveValue('40')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await button('Cancel').click()
  await expect(page.getByText('Current rules')).toHaveCount(0)
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Paste or review syllabus text').fill(text)
    await button('Extract locally').click()
    await expect(page.getByLabel('Location').first()).toHaveValue('Lab Hall 201')
    if (i) await expect(page.getByText('Review replacement')).toBeVisible()
    await button('Confirm and apply').click()
    await page.getByRole('tab', { name: 'Syllabus' }).click()
  }
  await page.getByRole('tab', { name: 'Assignments' }).click()
  await expect(page.getByRole('article').filter({ hasText: 'Lab Hall 201' })).toHaveCount(1)
  await expect(page.getByRole('article').filter({ hasText: 'Lab Hall 302' })).toHaveCount(1)
})
