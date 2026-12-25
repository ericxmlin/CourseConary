import { test, expect } from '@playwright/test'
test('manual Gradescope work keeps both links without attempting direct access', async ({
  page,
  context,
}) => {
  const hits: string[] = []
  await context.route('https://**.gradescope.com/**', (route) => {
    hits.push('navigation')
    return route.fulfill({ body: 'Fictional Gradescope shortcut' })
  })
  const dialog = page.getByRole('dialog')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await button('Courses').click()
  await page.locator('header').getByRole('button', { name: 'Add course' }).click()
  await dialog.getByLabel('Course code').fill('BIO 202')
  await dialog.getByLabel('Gradescope URL').fill('https://www.gradescope.com/courses/7')
  await dialog.getByRole('button', { name: 'Add course' }).click()
  await page
    .locator('.courseGrid')
    .getByRole('button', { name: /Open BIO/ })
    .click()
  await page.getByRole('tab', { name: 'Sources' }).click()
  await expect(page.getByText(/Direct sync is unavailable/)).toBeVisible()
  await button('Add Gradescope assignment').click()
  await dialog.getByLabel('Title').fill('Field report')
  const assignment = 'https://www.gradescope.com/courses/7/assignments/4'
  const source = 'https://school.example.edu/lab'
  await dialog.getByLabel('Source URL').fill(source)
  await dialog.getByLabel('Submission URL').fill(assignment)
  await dialog.getByRole('button', { name: 'Add task' }).click()
  await page.getByRole('tab', { name: 'Assignments' }).click()
  const row = page.getByRole('article')
  await expect(row).toContainText('Gradescope · Manual')
  await expect(row.getByRole('link', { name: 'Go to submission' })).toHaveAttribute(
    'href',
    assignment,
  )
  await expect(row.getByRole('link', { name: 'View source' })).toHaveAttribute('href', source)
  expect(hits.length).toBe(0)
  const tab = context.waitForEvent('page')
  await row.getByRole('link', { name: 'Go to submission' }).click()
  const linked = await tab
  await expect(linked).toHaveURL(assignment)
  expect(hits.length).toBe(1)
  await linked.close()
})
