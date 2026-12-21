// Retakes the README screenshots in docs/ from a freshly seeded demo account, never from a real one.
// usage: node screenshots.mjs [baseUrl]   (default http://localhost:3000)
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "")
const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const seeded = execFileSync("node", [file("../scripts/seed.mjs"), base], { encoding: "utf8" })
const [, email] = seeded.match(/email:\s+(\S+)/)
const [, password] = seeded.match(/password: (.+)/)

const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark" })
await context.request.post("/auth/password/login", { data: { email, password } })
const page = await context.newPage()
const shoot = async (name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
  await page.screenshot({ path: file(`../docs/${name}.png`) })
}

await page.goto("/")
await page.getByText("Fix the flaky checkout test").first().waitFor()
await page.getByText(/^Carried \d+ unfinished/).waitFor()
await page.getByText(/^Carried \d+ unfinished/).waitFor({ state: "hidden" })
await shoot("today")
await page.goto("/board")
await page.getByText("Issue TLS certificates").first().waitFor()
await shoot("board")
await page.goto("/notes")
await page.getByRole("main").getByText("Launch sync").first().click()
await page.getByText("Freeze the pricing copy on Thursday").first().waitFor()
await shoot("notes")
await browser.close()
