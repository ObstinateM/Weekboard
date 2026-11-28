import { addTask, card, doneToday, expect, test, today } from "./fixtures"

const monthsAgo = (n: number) => {
  const d = new Date()
  d.setDate(15)
  d.setMonth(d.getMonth() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-15`
}

test("sums up the month, steps back through months, and opens a past day", async ({ app: page }) => {
  const old = monthsAgo(3)
  const r = await page.request.post("/api/tasks", { data: { today: old, title: "Shipped long ago #launch", tags: ["#launch"], status: "done" } })
  expect(r.ok()).toBeTruthy()

  await addTask(page, "Finish the report #acme @sam ^today")
  await card(page, "Finish the report").click()
  await page.keyboard.press("x")
  await expect(await doneToday(page)).toContainText("Finish the report")

  await page.keyboard.press("Escape")
  await page.keyboard.press("g")
  await page.keyboard.press("h")
  await expect(page.getByRole("heading", { name: /history/i })).toBeVisible()
  await expect(page.getByLabel("summary")).toContainText("Done1")
  await expect(page.getByRole("region", { name: "projects" })).toContainText("#acme")
  await expect(card(page, "Finish the report")).toBeVisible()

  for (let i = 0; i < 3; i++) await page.keyboard.press("[")
  await expect(card(page, "Shipped long ago")).toBeVisible()
  await expect(card(page, "Finish the report")).toHaveCount(0)

  await page.getByRole("gridcell", { name: new RegExp(`^\\w+ ${old.slice(8)} .*: 1 done`) }).click()
  await expect(page).toHaveURL(new RegExp(`unit=day&from=${old}`))
  await expect(page.locator('[data-col="history-done"]')).toContainText("Shipped long ago")
  await page.keyboard.press("]")
  await expect(page.getByText("nothing recorded")).toBeVisible()

  await page.getByRole("button", { name: "now" }).click()
  await expect(page).toHaveURL(new RegExp(`from=${today()}`))
  await expect(page.locator('[data-col="history-done"]')).toContainText("Finish the report")
})

test("shows what a past day left open after it rolled over, and the task's activity", async ({ app: page }) => {
  const d = new Date()
  d.setDate(d.getDate() - 2)
  const past = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const r = await page.request.post("/api/tasks", { data: { today: past, title: "Never got to it", day: past } })
  expect(r.ok()).toBeTruthy()

  await page.reload()
  await expect(page.locator('[data-col="today-open"]')).toContainText("Never got to it")

  await page.goto(`/history?unit=day&from=${past}`)
  await expect(page.locator('[data-col="history-open"]')).toContainText("Never got to it")
  await expect(page.getByText("left open · 1")).toBeVisible()

  await card(page, "Never got to it").click()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("region", { name: "activity" })).toContainText(/Left open on \w+ \d\d \w+, moved to/)
})
