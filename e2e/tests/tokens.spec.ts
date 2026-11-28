import { expect, test } from "./fixtures"

const mcpInit = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "0" } }
}

// `request` carries no browser cookies, so the token is the only credential these calls send.
test("creates a token that reaches the api and mcp, and revokes it", async ({ app: page, request }) => {
  await page.keyboard.press(":")
  await page.getByRole("option", { name: "api tokens for agents and scripts" }).click()
  await expect(page.getByRole("dialog", { name: "api tokens" })).toBeVisible()
  await expect(page.getByText("no tokens yet")).toBeVisible()

  await page.getByRole("textbox", { name: "token name" }).fill("hermes")
  await page.getByRole("button", { name: "create" }).click()
  const secret = await page.getByRole("textbox", { name: "token", exact: true }).inputValue()
  expect(secret).toMatch(/^wbt_/)
  await expect(page.getByRole("textbox", { name: "mcp url" })).toHaveValue(/\/mcp$/)

  const auth = { authorization: `Bearer ${secret}` }
  expect((await request.get("/api/tasks", { headers: auth })).status()).toBe(200)
  const mcp = await request.post("/mcp", {
    headers: { ...auth, "content-type": "application/json", accept: "application/json, text/event-stream" },
    data: mcpInit
  })
  expect(mcp.status()).toBe(200)

  await page.getByRole("button", { name: "done" }).click()
  await expect(page.getByText(`wbt_…${secret.slice(-4)}`)).toBeVisible()
  await page.getByRole("button", { name: "revoke hermes" }).click()
  await page.getByRole("button", { name: "Revoke", exact: true }).click()
  await expect(page.getByText("no tokens yet")).toBeVisible()
  expect((await request.get("/api/tasks", { headers: auth })).status()).toBe(401)
})

test("fits a phone", async ({ app: page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press(":")
  await page.getByRole("option", { name: "api tokens for agents and scripts" }).click()
  const dialog = page.getByRole("dialog", { name: "api tokens" })
  await expect(dialog).toBeVisible()
  const box = await dialog.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  const create = await page.getByRole("button", { name: "create" }).boundingBox()
  expect(create!.height).toBeGreaterThanOrEqual(44)
})
