import { expect, test, type Page } from '@playwright/test'

const official = 'https://courses.example.edu/cs101/'
const shortcuts = [
  ['Course website', official],
  ['Canvas course URL', 'https://school.example.edu/courses/73'],
  ['Gradescope URL', 'https://www.gradescope.com/courses/731'],
  ['Assignments page', official + 'assignments'],
  ['Schedule page', official + 'schedule'],
]

async function fits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
}

for (const width of [390, 1440]) {
  test.describe(width + 'px courses', () => {
    test.use({
      viewport: { width, height: 844 },
      isMobile: width === 390,
      hasTouch: width === 390,
      colorScheme: width === 390 ? 'dark' : 'light',
    })

    test('course shortcuts, keyboard navigation and local changes persist', async ({
      page,
      context,
    }) => {
      let requests = 0
      await context.route(official + '**', (route) => {
        requests++
        return route.fulfill({ contentType: 'text/plain', body: 'Fictional course fixture' })
      })
      await page.goto('/')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const tab = (name: string) => page.getByRole('tab', { name })
      const dialog = page.getByRole('dialog')
      await button('Courses').click()
      await page.locator('header').getByRole('button', { name: 'Add course' }).click()
      await dialog.getByLabel('Course code').fill('CS 101')
      await dialog.getByLabel('Course name').fill('Computer Science')
      await dialog.getByLabel('Course time zone').fill('America/New_York')
      await dialog.getByLabel('Course website').fill(official + 'calendar.ics')
      const submit = dialog.getByRole('button', { name: 'Add course' })
      await submit.click()
      await expect(dialog.getByRole('alert')).toBeVisible()
      for (const [label, href] of shortcuts) await dialog.getByLabel(label).fill(href)
      await fits(page)
      await submit.click()
      const title = page.locator('.courseGrid').getByRole('button', { name: /^Open CS 101/ })
      await title.press('Enter')
      await expect(tab('Overview')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByText(/Computer Science · America\/New_York/)).toBeVisible()
      await fits(page)
      const links = page.getByRole('region', { name: 'Course links' })
      for (const [label, href] of shortcuts) {
        const shortcut = links.getByRole('link', { name: new RegExp(label.replace(/ URL$/, '')) })
        await expect(shortcut).toHaveAttribute('href', href)
        await expect(shortcut).toHaveAttribute('target', '_blank')
        await expect(shortcut).toContainText('Shortcut only')
      }
      expect(requests).toBe(0)
      for (let i = 0; i < 2; i++) {
        const opened = context.waitForEvent('page')
        await links.getByRole('link', { name: /Course website/ }).click()
        const newPage = await opened
        await expect(newPage).toHaveURL(official)
        await expect(newPage.locator('body')).toContainText('Fictional course fixture')
        await newPage.close()
      }
      expect(requests).toBe(2)
      await tab('Overview').press('ArrowRight')
      await expect(tab('Assignments')).toBeFocused()
      await expect(tab('Assignments')).toHaveAttribute('aria-selected', 'true')
      await page.getByRole('tabpanel').getByRole('button', { name: 'Add a task' }).click()
      await expect(
        dialog.getByRole('combobox', { name: 'Course', exact: true }).locator('option:checked'),
      ).toContainText('CS 101')
      await dialog.getByLabel('Title').fill('Lab 1')
      await dialog.getByRole('button', { name: 'Add task' }).click()
      await expect(page.getByRole('article')).toContainText('Lab 1')
      await button('All courses').click()
      await button('Upload syllabus').click()
      await expect(tab('Syllabus')).toHaveAttribute('aria-selected', 'true')
      await tab('Grades').click()
      await expect(tab('Grades')).toHaveAttribute('aria-selected', 'true')
      await tab('Sources').click()
      await expect(tab('Sources')).toHaveAttribute('aria-selected', 'true')
      await button('Edit course').click()
      await dialog.getByLabel('Gradescope URL').fill('')
      await dialog.getByLabel('Course website').fill(official + 'home')
      await dialog.getByRole('button', { name: 'Save changes' }).click()
      await expect(dialog).toBeHidden()
      await page.reload()
      if (width === 1440)
        await page.locator('.sideCourses').getByRole('button', { name: 'CS 101' }).click()
      else {
        await button('Courses').click()
        await title.click()
      }
      await expect(links.getByRole('link', { name: /Gradescope/ })).toHaveCount(0)
      await expect(links.getByRole('link', { name: /Course website/ })).toHaveAttribute(
        'href',
        official + 'home',
      )
      await button('All courses').click()
      await button('View tasks (1)').click()
      await expect(page.getByRole('article')).toContainText('Lab 1')
      await expect(page.getByLabel('Filter by course').locator('option:checked')).toHaveText(
        'CS 101',
      )
    })
  })
}
