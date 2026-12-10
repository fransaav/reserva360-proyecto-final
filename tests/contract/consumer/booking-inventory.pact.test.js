// Contrato consumidor: Booking API (consumidor) -> Inventory API (proveedor). Enunciado §5.3.
// El consumidor que se ejercita es el proceso REAL de Booking API, apuntado al
// servidor mock de Pact (INVENTORY_URL). Así el contrato refleja las peticiones que
// Booking hace de verdad, no las que creemos que hace.
// Resultado: pacts/BookingAPI-InventoryAPI.json, verificado luego contra Inventory real.
const fs = require("node:fs");
const path = require("node:path");
const { PactV3, MatchersV3 } = require("@pact-foundation/pact");
const { startBooking } = require("../../support/services");
const { freePort } = require("../../support/ports");

const { boolean, string, regex, iso8601DateTimeWithMillis } = MatchersV3;

const PACT_DIR = path.resolve(__dirname, "..", "..", "..", "pacts");

// Pact fusiona interacciones con el archivo existente. Se parte de cero en cada
// ejecución para que el contrato refleje solo las interacciones vigentes.
fs.rmSync(path.join(PACT_DIR, "BookingAPI-InventoryAPI.json"), { force: true });

// El puerto del mock se elige con freePort para evitar los puertos que fetch bloquea.
let provider;
beforeAll(async () => {
  provider = new PactV3({
    port: await freePort(),
    consumer: "BookingAPI",
    provider: "InventoryAPI",
    dir: PACT_DIR,
    logLevel: "warn"
  });
});

// Estructura de error del proveedor que Booking reenvía sin transformar al cliente
// (y que la UI lee en body.error.message). CON-05: debe mantenerse estable.
// `code` se exige con su valor exacto: es un identificador que los clientes usan
// para decidir qué hacer, así que renombrarlo es un cambio incompatible.
// `message` es texto para personas: solo se exige que exista y sea string.
const errorBody = code => ({
  error: {
    code,
    message: string("Mensaje legible para el usuario")
  }
});

async function postBooking(bookingUrl, body) {
  const res = await fetch(`${bookingUrl}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  return { status: res.status, json: await res.json() };
}

// Ejecuta Booking real contra el mock de Pact durante la prueba.
function withBooking(fn) {
  return async mockServer => {
    const booking = await startBooking(mockServer.url);
    try {
      return await fn(booking);
    } finally {
      await booking.stop();
    }
  };
}

describe("Contrato BookingAPI → InventoryAPI", () => {
  test("CON-01 + CON-04: disponibilidad 200 y bloqueo 200 en una reserva exitosa", async () => {
    provider
      .given("la habitación R101 existe y está disponible")
      .uponReceiving("CON-01 una consulta de disponibilidad de una habitación disponible")
      .withRequest({ method: "GET", path: "/rooms/R101/availability" })
      .willRespondWith({
        status: 200,
        headers: { "Content-Type": regex(/application\/json(;.*)?/, "application/json; charset=utf-8") },
        body: { roomId: string("R101"), available: boolean(true), checkedAt: iso8601DateTimeWithMillis("2026-12-10T20:00:00.000Z") }
      })
      .given("la habitación R101 existe y está disponible")
      .uponReceiving("CON-04 una solicitud de bloqueo de una habitación disponible")
      .withRequest({ method: "POST", path: "/rooms/R101/reserve" })
      .willRespondWith({
        status: 200,
        headers: { "Content-Type": regex(/application\/json(;.*)?/, "application/json; charset=utf-8") },
        body: { roomId: string("R101"), reserved: true, status: "HELD" }
      });

    await provider.executeTest(withBooking(async booking => {
      const res = await postBooking(booking.url, { customerName: "Ana Prueba", roomId: "R101", nights: 2 });
      expect(res.status).toBe(201);
      expect(res.json.data).toMatchObject({ roomId: "R101", status: "CONFIRMED" });
    }));
  });

  test("CON-02 + CON-05: habitación inexistente devuelve 404 con la estructura de error estable", async () => {
    provider
      .given("la habitación R999 no existe")
      .uponReceiving("CON-02 una consulta de disponibilidad de una habitación inexistente")
      .withRequest({ method: "GET", path: "/rooms/R999/availability" })
      .willRespondWith({ status: 404, body: errorBody("ROOM_NOT_FOUND") });

    await provider.executeTest(withBooking(async booking => {
      const res = await postBooking(booking.url, { customerName: "Ana Prueba", roomId: "R999", nights: 1 });
      // Booking reenvía el error del proveedor tal cual: el contrato protege al cliente final.
      expect(res.status).toBe(404);
      expect(res.json.error.code).toBe("ROOM_NOT_FOUND");
      expect(typeof res.json.error.message).toBe("string");
    }));
  });

  test("CON-07 habitación no disponible: disponibilidad 200 con available=false y Booking no intenta bloquear", async () => {
    provider
      .given("la habitación R103 existe y no está disponible")
      .uponReceiving("CON-07 una consulta de disponibilidad de una habitación no disponible")
      .withRequest({ method: "GET", path: "/rooms/R103/availability" })
      .willRespondWith({
        status: 200,
        body: { roomId: string("R103"), available: false, checkedAt: iso8601DateTimeWithMillis("2026-12-10T20:00:00.000Z") }
      });

    await provider.executeTest(withBooking(async booking => {
      const res = await postBooking(booking.url, { customerName: "Ana Prueba", roomId: "R103", nights: 1 });
      expect(res.status).toBe(409);
      expect(res.json.error.code).toBe("ROOM_UNAVAILABLE");
    }));
  });

  test("CON-03 + CON-05: conflicto al bloquear (otro cliente la reservó antes) devuelve 409 con estructura de error", async () => {
    provider
      .given("la habitación R102 existe y está disponible")
      .uponReceiving("una consulta de disponibilidad previa al conflicto")
      .withRequest({ method: "GET", path: "/rooms/R102/availability" })
      .willRespondWith({
        status: 200,
        body: { roomId: string("R102"), available: true, checkedAt: iso8601DateTimeWithMillis("2026-12-10T20:00:00.000Z") }
      })
      .given("la habitación R102 ya fue bloqueada por otro cliente")
      .uponReceiving("CON-03 una solicitud de bloqueo de una habitación ya bloqueada")
      .withRequest({ method: "POST", path: "/rooms/R102/reserve" })
      .willRespondWith({ status: 409, body: errorBody("ROOM_UNAVAILABLE") });

    await provider.executeTest(withBooking(async booking => {
      const res = await postBooking(booking.url, { customerName: "Ana Prueba", roomId: "R102", nights: 1 });
      expect(res.status).toBe(409);
      expect(res.json.error.code).toBe("ROOM_UNAVAILABLE");
      expect(typeof res.json.error.message).toBe("string");
    }));
  });
});

