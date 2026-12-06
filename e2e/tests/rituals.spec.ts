import { addTask, expect, test, today } from "./fixtures"

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

test("the daily shows work done, planned and stuck, and copies it as text", async ({ app: page }) => {
  const r = await page.request.post("/api/tasks", { data: { today: today(), title: "Ship the export", status: "done", area: "work" } })
  expect(r.ok()).toBeTruthy()
  await addTask(page, "Migrate the batch ^today ~work")
  await addTask(page, "Get the API key @julien !waiting ^today ~work")
  await addTask(page, "Buy a present ^today ~personal")

  await page.keyboard.press("D")
  const daily = page.getByRole("dialog", { name: "daily" })
  await expect(daily).toBeVisible()
  await expect(daily.getByRole("region", { name: "Done", exact: true })).toContainText("Ship the export")
  await expect(daily.getByRole("region", { name: "Done", exact: true })).toContainText("this morning")
  await expect(daily.getByRole("region", { name: "Today", exact: true })).toContainText("Migrate the batch")
  await expect(daily.getByRole("region", { name: "Blocked or waiting" })).toContainText("waiting on @julien, since today")
  await expect(daily).not.toContainText("Buy a present")

  // The other keys stay with the daily while it is open.
  await page.keyboard.press("c")
  await expect(page.getByRole("textbox", { name: "new task" })).toBeHidden()

  await daily.getByRole("button", { name: /copy as text/i }).click()
  await expect(daily.getByLabel("daily as text")).toHaveText(
    "Done\n- Ship the export (this morning)\n\nToday\n- Migrate the batch\n\nBlocked or waiting\n- Get the API key: waiting on @julien, since today"
  )

  await page.keyboard.press("Escape")
  await expect(daily).toBeHidden()
})

test("a retro note prepares the retro from the points noted during the sprint", async ({ app: page }) => {
  const previous = await page.request.post("/api/notes", {
    data: { title: "Sprint 1 retro", kind: "retro", date: daysAgo(10), time: "14:00", text: "> Write the deploy checklist" }
  })
  expect(previous.ok()).toBeTruthy()
  // Created behind the app's back: reload so the notes list has it.
  await page.reload()
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible()

  // R from anywhere: one line, kept for the next retro.
  await page.keyboard.press("R")
  const point = page.getByRole("textbox", { name: "retro point" })
  await expect(point).toBeFocused()
  await point.fill("Reviews wait too long")
  await point.press("Enter")
  await expect(point).toBeHidden()
  await expect(page.getByText("Noted for the retro")).toBeVisible()

  await page.keyboard.press(":")
  await page.getByRole("option", { name: "New retro" }).click()
  await expect(page).toHaveURL(/\/notes\//)
  await expect(page.getByRole("radiogroup", { name: "note type" }).getByRole("radio", { name: "Retro" })).toHaveAttribute("aria-checked", "true")
  await expect(page.getByRole("radiogroup", { name: "area" }).getByRole("radio", { name: /personal/i })).toBeDisabled()

  const prep = page.getByLabel("retro prep")
  await expect(prep).toContainText("Last retro's actions · 0 of 1 done")
  await expect(prep).toContainText("Write the deploy checklist")
  await expect(prep).toContainText("Reviews wait too long")
  await prep.getByRole("button", { name: "Add to note" }).click()
  await expect(prep.getByText("In the note")).toBeVisible()
  await expect(page.getByLabel("notes")).toContainText("- Reviews wait too long")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()

  await expect(page.locator("aside a", { hasText: "Sprint 1 retro" }).getByText("retro", { exact: true })).toBeVisible()

  // A meeting note has no prep.
  await page.getByRole("radiogroup", { name: "note type" }).getByRole("radio", { name: "Meeting" }).click()
  await expect(prep).toBeHidden()
})
