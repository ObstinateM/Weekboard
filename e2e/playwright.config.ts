import { defineConfig, devices } from "@playwright/test"

const port = Number(process.env.E2E_PORT ?? 3310)
export const baseURL = `http://127.0.0.1:${port}`
export const databaseUrl = process.env.E2E_DATABASE_URL ?? "postgres://weekboard:weekboard@localhost:5439/weekboard_e2e"

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 }
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, channel: process.env.CI ? undefined : "chrome" }
    }
  ],
  webServer: {
    command: "node create-db.mjs && node ../apps/api/dist/main.js",
    url: `${baseURL}/api/public/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      PORT: String(port),
      PUBLIC_URL: baseURL,
      DATABASE_URL: databaseUrl,
      STATIC_DIR: "../apps/web/dist",
      PASSWORD_LOGIN: "true",
      SIGNUP: "true"
    }
  }
})
