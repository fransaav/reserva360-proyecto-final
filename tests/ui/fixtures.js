// Fixtures de Playwright para Reserva360.
// - stack: UI + gateway, Booking e Inventory reales en puertos libres, nuevos por prueba.
// - baseURL: apunta al gateway de esa instancia, así page.goto("/") abre la app aislada.
// - reservaPage: Page Object ligero con los locators accesibles de la pantalla.
const base = require("@playwright/test");
const { startFullStack } = require("../support/services");
const { ReservaPage } = require("./reserva.page");

const test = base.test.extend({
  stack: async ({}, use) => {
    const stack = await startFullStack();
    await use(stack);
    await stack.stop();
  },
  baseURL: async ({ stack }, use) => {
    await use(stack.url);
  },
  reservaPage: async ({ page }, use) => {
    await use(new ReservaPage(page));
  }
});

module.exports = { test, expect: base.expect };
