import { addTask, card, expect, test } from "./fixtures"

test("archives with backspace, restores from the archive, deletes for good", async ({ app: page }) => {
  await addTask(page, "Keep for later")
  await addTask(page, "Throw away")

  await card(page, "Keep for later").click()
  await page.keyboard.press("Backspace")
  await expect(card(page, "Keep for later")).toHaveCount(0)
  await card(page, "Throw away").click()
  await page.keyboard.press("Backspace")

  await page.keyboard.press("g")
  await page.keyboard.press("a")
  await expect(page.getByRole("heading", { name: /archive/i })).toBeVisible()
  await page.getByRole("button", { name: "restore Keep for later" }).click()
  await page.getByRole("button", { name: "delete Throw away for good" }).click()
  await page.getByRole("button", { name: "confirm deleting Throw away" }).click()
  await expect(page.getByText("nothing archived")).toBeVisible()

  await page.keyboard.press("g")
  await page.keyboard.press("t")
  await expect(card(page, "Keep for later")).toBeVisible()
})
