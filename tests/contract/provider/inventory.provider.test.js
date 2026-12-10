// Verificación del proveedor: Inventory API REAL contra el contrato generado por Booking.
// Enunciado §5.3 (CON-01…CON-06). Se ejecuta sin levantar Booking: el proveedor
// se valida de forma independiente, que es lo que distingue al contrato de la integración.
//
// POST /rooms/:id/reserve cambia el estado en memoria, así que cada provider state
// arranca un Inventory nuevo. El verificador apunta a un proxy de URL fija que
// redirige al Inventory vigente.
const path = require("node:path");
const fs = require("node:fs");
const { Verifier } = require("@pact-foundation/pact");
const { startInventory } = require("../../support/services");
const { createSpyProxy } = require("../../support/spy-proxy");

const PACT_FILE = path.resolve(__dirname, "..", "..", "..", "pacts", "BookingAPI-InventoryAPI.json");

let front;
let inventory;

async function freshInventory() {
  await inventory?.stop();
  inventory = await startInventory();
  front.setTarget(inventory.url);
  return inventory;
}

beforeAll(async () => {
  front = await createSpyProxy("http://127.0.0.1:1");
  await freshInventory();
});

afterAll(async () => {
  await inventory?.stop();
  await front?.close();
});

describe("Verificación del proveedor InventoryAPI", () => {
  test("Inventory API cumple todas las interacciones del contrato de Booking API", async () => {
    expect(fs.existsSync(PACT_FILE)).toBe(true); // el contrato del consumidor debe existir

    const output = await new Verifier({
      provider: "InventoryAPI",
      providerBaseUrl: front.url,
      pactUrls: [PACT_FILE],
      logLevel: "warn",
      stateHandlers: {
        // Datos iniciales del proveedor: R101 y R102 disponibles, R103 no disponible.
        "la habitación R101 existe y está disponible": () => freshInventory(),
        "la habitación R102 existe y está disponible": () => freshInventory(),
        "la habitación R103 existe y no está disponible": () => freshInventory(),
        "la habitación R999 no existe": () => freshInventory(),
        "la habitación R102 ya fue bloqueada por otro cliente": async () => {
          const inv = await freshInventory();
          const res = await fetch(`${inv.url}/rooms/R102/reserve`, { method: "POST" });
          if (res.status !== 200) throw new Error(`No se pudo preparar el estado (HTTP ${res.status})`);
        }
      }
    }).verifyProvider();

    expect(output).toBeDefined();
  });
});
