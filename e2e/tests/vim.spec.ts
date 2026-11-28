import type { Locator, Page } from "@playwright/test"
import { addTask, card, expect, test } from "./fixtures"

const lines = (editor: Locator) => () => editor.evaluate((el) => [...el.querySelectorAll(".cm-line")].map((l) => l.textContent).join("\n"))

const turnVimOn = async (page: Page) => {
  await page.getByRole("button", { name: /Tester/ }).click()
  await page.getByRole("menuitemcheckbox", { name: "vim keys in notes" }).click()
  await expect(page.getByRole("menu")).toBeHidden()
}

test("types vim keys as plain text until the option is turned on", async ({ app: page }) => {
  await page.keyboard.press("n")
  await page.getByLabel("title").press("Enter")
  await page.keyboard.type("keep dd this")
  await page.keyboard.press("Home")
  await page.keyboard.type("dd")
  await expect.poll(lines(page.getByLabel("notes"))).toBe("ddkeep dd this")
})

test("edits meeting notes with vim motions, operators, counts and text objects", async ({ app: page }) => {
  await turnVimOn(page)
  await page.keyboard.press("n")
  await page.getByLabel("title").fill("Vim sync")
  await page.getByLabel("title").press("Enter")
  const editor = page.getByLabel("notes")
  await expect(editor).toBeFocused()

  // an empty note opens in insert mode
  await page.keyboard.type("alpha beta gamma\none\ntwo\nthree\nfour")
  await page.keyboard.press("Escape")
  await expect(editor).toBeFocused()

  await page.keyboard.type("ggwviwd")
  await expect.poll(lines(editor)).toBe("alpha  gamma\none\ntwo\nthree\nfour")

  await page.keyboard.type("jd2j")
  await expect.poll(lines(editor)).toBe("alpha  gamma\nfour")

  await page.keyboard.type("u")
  await expect.poll(lines(editor)).toBe("alpha  gamma\none\ntwo\nthree\nfour")

  await page.keyboard.type("ggciwomega")
  await page.keyboard.press("Escape")
  await page.keyboard.type("Gddggp")
  await expect.poll(lines(editor)).toBe("omega  gamma\nfour\none\ntwo\nthree")

  // escape from normal mode leaves the editor and saves the text
  const saved = page.waitForResponse((r) => r.url().includes("/notes/") && r.request().method() !== "GET")
  await page.keyboard.press("Escape")
  await expect(editor).not.toBeFocused()
  await saved
  await page.reload()
  await expect.poll(lines(page.getByLabel("notes"))).toBe("omega  gamma\nfour\none\ntwo\nthree")

  // the option sticks across reloads
  await page.getByLabel("notes").click()
  await page.keyboard.type("ggdd")
  await expect.poll(lines(page.getByLabel("notes"))).toBe("four\none\ntwo\nthree")
})

test("keeps the task sheet open while escape leaves insert mode", async ({ app: page }) => {
  await turnVimOn(page)
  await addTask(page, "Vim task")
  await card(page, "Vim task").dblclick()
  const sheet = page.getByRole("dialog")
  const notes = sheet.getByLabel("description")
  await notes.click()
  await page.keyboard.type("first\nsecond\nthird")
  await page.keyboard.press("Escape")
  await expect(sheet).toBeVisible()

  await page.keyboard.type("kdd")
  await expect.poll(lines(notes)).toBe("first\nthird")

  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await card(page, "Vim task").dblclick()
  await page.getByRole("dialog").getByRole("button", { name: "edit description" }).click()
  await expect.poll(lines(page.getByRole("dialog").getByLabel("description"))).toBe("first\nthird")
})
