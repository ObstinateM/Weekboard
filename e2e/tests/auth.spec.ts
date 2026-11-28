import { expect, test, uniqueEmail } from "./fixtures"

test("creates an account, signs out and signs back in", async ({ page }) => {
  const email = uniqueEmail("signup")
  await page.goto("/")
  await page.getByRole("tab", { name: "create account" }).click()
  await page.getByLabel("name").fill("Robin")
  await page.getByLabel("email").fill(email)
  await page.getByLabel("password").fill("a long and memorable password")
  await page.getByRole("button", { name: /create account/i }).click()
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible()

  await page.keyboard.press(":")
  await page.getByPlaceholder("Type a command, task or note…").fill("sign out")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: /^sign in/i })).toBeVisible()

  await page.getByLabel("email").fill(email)
  await page.getByLabel("password").fill("wrong password here")
  await page.getByRole("button", { name: /^sign in/i }).click()
  await expect(page.getByText("Wrong email or password")).toBeVisible()

  await page.getByLabel("password").fill("a long and memorable password")
  await page.getByRole("button", { name: /^sign in/i }).click()
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible()
})
