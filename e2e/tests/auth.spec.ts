import { expect, test, uniqueEmail } from "./fixtures"

test("creates an account, signs out and signs back in", async ({ page }) => {
  const email = uniqueEmail("signup")
  await page.goto("/")
  await page.getByRole("tab", { name: "create account" }).click()
  await page.getByLabel("name").fill("Robin")
  await page.getByLabel("email").fill(email)
  await page.getByLabel("password").fill("a long and memorable password")
  await page.getByRole("button", { name: /create account/ }).click()
  await expect(page.getByRole("heading", { name: /today/ })).toBeVisible()

  await page.keyboard.press(":")
  await page.getByPlaceholder(":command, task or note…").fill("sign out")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: /^sign in/ })).toBeVisible()

  await page.getByLabel("email").fill(email)
  await page.getByLabel("password").fill("wrong password here")
  await page.getByRole("button", { name: /^sign in/ }).click()
  await expect(page.getByText("Wrong email or password")).toBeVisible()

  await page.getByLabel("password").fill("a long and memorable password")
  await page.getByRole("button", { name: /^sign in/ }).click()
  await expect(page.getByRole("heading", { name: /today/ })).toBeVisible()
})
