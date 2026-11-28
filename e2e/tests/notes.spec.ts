import { card, expect, test } from "./fixtures"

test("turns action lines into tasks and shares the note publicly", async ({ app: page, browser }) => {
  await page.keyboard.press("n")
  await expect(page).toHaveURL(/\/notes\//)
  await page.getByLabel("title").fill("Weekly sync")
  await page.getByLabel("notes").fill("Discussed the launch #launch\n! Ship on Friday\n> Draft the announcement @sam ^today")
  await expect(page.locator("li", { hasText: "Ship on Friday" })).toBeVisible()
  await expect(page.locator("li", { hasText: "Draft the announcement" })).toBeVisible()
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: /^share/i }).click()
  await page.getByLabel("anyone with the link can view").click()
  const link = await page.getByLabel("public link").inputValue()
  await page.keyboard.press("Escape")

  const anonymous = await browser.newPage()
  await anonymous.goto(link)
  await expect(anonymous.getByRole("heading", { name: "Weekly sync" })).toBeVisible()
  await expect(anonymous.locator("li", { hasText: "Draft the announcement" })).toBeVisible()
  await anonymous.close()

  await page.goto("/")
  await expect(card(page, "Draft the announcement")).toContainText("from Weekly sync")
})
