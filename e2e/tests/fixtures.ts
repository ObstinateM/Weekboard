import { expect, test as base, type Page } from "@playwright/test"

let n = 0
export const uniqueEmail = (prefix = "e2e") => `${prefix}-${Date.now().toString(36)}-${process.pid}-${++n}@example.test`
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export const test = base.extend<{ user: { email: string; password: string }; app: Page }>({
  user: async ({}, use) => {
    await use({ email: uniqueEmail(), password: "correct horse battery staple" })
  },
  app: async ({ page, user }, use) => {
    const r = await page.request.post("/auth/password/signup", { data: { ...user, name: "Tester" } })
    expect(r.ok()).toBeTruthy()
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible()
    await use(page)
  }
})

export const card = (page: Page, title: string) => page.locator("[data-task-card]").filter({ hasText: title })

export const addTask = async (page: Page, line: string) => {
  await page.keyboard.press("c")
  const input = page.getByRole("textbox", { name: "new task" })
  await expect(input).toBeFocused()
  await input.fill(line)
  await input.press("Enter")
  await expect(input).toBeHidden()
}

// Today keeps what was finished folded away under "Done today".
export const doneToday = async (page: Page) => {
  const trigger = page.getByRole("button", { name: /Done today/ })
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click()
  return page.locator('[data-col="done"]')
}

export { expect }
