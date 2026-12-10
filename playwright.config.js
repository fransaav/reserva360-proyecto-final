// Configuración de las pruebas UI (enunciado §5.4).
// No se usa webServer: cada prueba levanta su propia instancia de los tres
// servicios en puertos libres (tests/ui/fixtures.js), así los datos en memoria
// parten siempre del estado inicial y las pruebas pueden correr en paralelo.
const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "tests/ui",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["junit", { outputFile: "reports/junit/playwright-junit.xml" }]
  ],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    locale: "es-BO"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
});
