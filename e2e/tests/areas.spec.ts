import { addTask, card, expect, test } from "./fixtures"

test("shows one area at a time and files new tasks under the one on screen", async ({ app: page }) => {
  await addTask(page, "Quarterly report ~work")
  await addTask(page, "Water the plants ~personal")
  await expect(card(page, "Quarterly report")).toBeVisible()
  await expect(card(page, "Water the plants")).toBeVisible()

  const show = page.getByRole("radiogroup", { name: "show" })
  await show.getByRole("radio", { name: /personal/i }).click()
  await expect(card(page, "Water the plants")).toBeVisible()
  await expect(card(page, "Quarterly report")).toBeHidden()

  // Captured with personal on screen, no ~ token: lands in personal.
  await addTask(page, "Call grandma")
  await expect(card(page, "Call grandma")).toBeVisible()
  await page.keyboard.press("a")
  await expect(show.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true")
  await page.keyboard.press("a")
  await expect(show.getByRole("radio", { name: /work/i })).toHaveAttribute("aria-checked", "true")
  await expect(card(page, "Call grandma")).toBeHidden()
})

test("screen sharing hides personal work everywhere until it is stopped, across reloads", async ({ app: page }) => {
  await addTask(page, "Sprint review ~work")
  await addTask(page, "Dentist appointment ~personal")

  await page.getByRole("button", { name: /screen sharing/i }).click()
  const banner = page.getByRole("status").filter({ hasText: "Screen sharing" })
  await expect(banner).toBeVisible()
  await expect(card(page, "Sprint review")).toBeVisible()
  await expect(card(page, "Dentist appointment")).toBeHidden()
  await expect(page).toHaveTitle(/work/)

  // Locked: the filter cannot be switched back to personal or all.
  const show = page.getByRole("radiogroup", { name: "show" })
  await expect(show.getByRole("radio", { name: /personal/i })).toBeDisabled()
  await page.keyboard.press("a")
  await expect(card(page, "Dentist appointment")).toBeHidden()

  // Nor does the command palette or another page leak it.
  await page.keyboard.press(":")
  await page.getByPlaceholder(/command/).fill("Dentist")
  await expect(page.getByRole("option", { name: /Dentist appointment/ })).toHaveCount(0)
  await page.keyboard.press("Escape")

  await page.reload()
  await expect(banner).toBeVisible()
  await expect(card(page, "Dentist appointment")).toBeHidden()

  await banner.getByRole("button", { name: /stop sharing/i }).click()
  await expect(banner).toBeHidden()
  await expect(card(page, "Dentist appointment")).toBeVisible()
})

test("moves a task to the other area from its menu", async ({ app: page }) => {
  await addTask(page, "Book the venue ~work")
  await card(page, "Book the venue").click({ button: "right" })
  await page.getByRole("menuitem", { name: /move to personal/i }).click()
  await page.getByRole("radiogroup", { name: "show" }).getByRole("radio", { name: /work/i }).click()
  await expect(card(page, "Book the venue")).toBeHidden()
})
