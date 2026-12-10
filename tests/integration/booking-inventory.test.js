// Pruebas de integración Booking API <-> Inventory API (enunciado §5.2).
// Ambos servicios son reales y se levantan aislados por prueba. Entre ellos hay
// un proxy espía que registra las llamadas de Booking a Inventory.
// Trazabilidad: qa-deliverables/00-intake/traceability-matrix.md (INT-01…INT-09).
const { startBookingStack } = require("../support/services");

const AVAILABILITY = /^\/rooms\/[^/]*\/availability$/;
const RESERVE = /^\/rooms\/[^/]*\/reserve$/;

let stack;

beforeEach(async () => {
  stack = await startBookingStack();
});

afterEach(async () => {
  await stack?.stop();
});

async function createBooking(body, init = {}) {
  const res = await fetch(`${stack.booking.url}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: res.status, contentType: res.headers.get("content-type") ?? "", json, text };
}

async function listBookings() {
  const res = await fetch(`${stack.booking.url}/bookings`);
  return (await res.json()).data;
}

async function roomState(id) {
  const res = await fetch(`${stack.inventory.url}/rooms/${id}`);
  return (await res.json()).data;
}

describe("Booking API ↔ Inventory API", () => {
  test("INT-01 reserva exitosa: consulta disponibilidad, bloquea la habitación y confirma", async () => {
    const res = await createBooking({ customerName: "Ana Prueba", roomId: "R101", nights: 2 });

    expect(res.status).toBe(201);
    expect(res.json.data).toEqual({
      id: "B0001",
      customerName: "Ana Prueba",
      roomId: "R101",
      nights: 2,
      status: "CONFIRMED",
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    });
    // Colaboración real: una consulta y un bloqueo, en ese orden.
    expect(stack.spy.calls).toEqual([
      { method: "GET", path: "/rooms/R101/availability" },
      { method: "POST", path: "/rooms/R101/reserve" }
    ]);
    // Efecto lateral en el proveedor y registro en el consumidor.
    expect((await roomState("R101")).available).toBe(false);
    expect(await listBookings()).toHaveLength(1);
  });

  test("INT-02 habitación no disponible: 409 ROOM_UNAVAILABLE y no se intenta bloquear", async () => {
    const res = await createBooking({ customerName: "Ana Prueba", roomId: "R103", nights: 1 });

    expect(res.status).toBe(409);
    expect(res.json).toEqual({ error: { code: "ROOM_UNAVAILABLE", message: expect.any(String) } });
    expect(stack.spy.callsTo("GET", AVAILABILITY)).toHaveLength(1);
    expect(stack.spy.callsTo("POST", RESERVE)).toHaveLength(0);
    expect(await listBookings()).toEqual([]);
  });

  test("INT-03 habitación inexistente: el 404 de Inventory se propaga de forma controlada", async () => {
    const res = await createBooking({ customerName: "Ana Prueba", roomId: "R999", nights: 1 });

    expect(res.status).toBe(404);
    expect(res.json).toEqual({ error: { code: "ROOM_NOT_FOUND", message: expect.any(String) } });
    expect(stack.spy.callsTo("POST", RESERVE)).toHaveLength(0);
    expect(await listBookings()).toEqual([]);
  });

  test.each([
    ["nombre vacío", { customerName: "", roomId: "R101", nights: 1 }],
    ["nombre solo con espacios", { customerName: "   ", roomId: "R101", nights: 1 }],
    ["noches = 0", { customerName: "Ana", roomId: "R101", nights: 0 }],
    ["noches = 31", { customerName: "Ana", roomId: "R101", nights: 31 }],
    ["noches como texto", { customerName: "Ana", roomId: "R101", nights: "2" }],
    ["noches decimales", { customerName: "Ana", roomId: "R101", nights: 1.5 }],
    ["roomId numérico", { customerName: "Ana", roomId: 101, nights: 1 }],
    ["sin campos", {}]
  ])("INT-04 datos inválidos (%s): 400 VALIDATION_ERROR sin invocar a Inventory", async (_caso, body) => {
    const res = await createBooking(body);

    expect(res.status).toBe(400);
    expect(res.json).toEqual({ error: { code: "VALIDATION_ERROR", message: expect.any(String) } });
    expect(stack.spy.calls).toHaveLength(0);
    expect(await listBookings()).toEqual([]);
    expect((await roomState("R101")).available).toBe(true);
  });

  test("INT-05 Inventory caído: 503 INVENTORY_SERVICE_UNAVAILABLE y ninguna reserva confirmada", async () => {
    await stack.inventory.stop();

    const res = await createBooking({ customerName: "Ana Prueba", roomId: "R101", nights: 1 });

    expect(res.status).toBe(503);
    expect(res.json).toEqual({ error: { code: "INVENTORY_SERVICE_UNAVAILABLE", message: expect.any(String) } });
    expect(stack.spy.callsTo("GET", AVAILABILITY)).toHaveLength(1);
    expect(await listBookings()).toEqual([]);
  });

  test("INT-06 concurrencia: 5 intentos simultáneos sobre R102 producen una sola reserva", async () => {
    const attempts = Array.from({ length: 5 }, (_, i) =>
      createBooking({ customerName: `Cliente ${i + 1}`, roomId: "R102", nights: 1 }));
    const results = await Promise.all(attempts);
    const statuses = results.map(r => r.status).sort();

    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    results.filter(r => r.status === 409)
      .forEach(r => expect(r.json.error.code).toBe("ROOM_UNAVAILABLE"));
    const bookings = await listBookings();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ roomId: "R102", status: "CONFIRMED" });
    expect((await roomState("R102")).available).toBe(false);
  });

  // ---- Defectos conocidos (decisión OQ-01: se reportan, no se corrigen) ----
  // test.failing pasa mientras el defecto exista. Si alguien lo corrige, la prueba
  // empieza a "fallar" y obliga a convertirla en una prueba normal.

  test.failing("INT-07 [DEF-02] Inventory que no responde: Booking debería responder en ≤ 3 s", async () => {
    stack.spy.setMode("hang");

    const res = await createBooking(
      { customerName: "Ana Prueba", roomId: "R101", nights: 1 },
      { signal: AbortSignal.timeout(3000) }
    );

    expect(res.status).toBe(503);
  });

  test.failing("INT-08 [DEF-03] roomId vacío debería rechazarse con 400 VALIDATION_ERROR", async () => {
    const res = await createBooking({ customerName: "Ana Prueba", roomId: "", nights: 1 });

    expect(res.status).toBe(400);
    expect(res.json?.error?.code).toBe("VALIDATION_ERROR");
  });

  test.failing("INT-09 [DEF-05] JSON malformado debería devolver el modelo de error en JSON", async () => {
    const res = await createBooking("{bad");

    expect(res.status).toBe(400);
    expect(res.contentType).toMatch(/application\/json/);
    expect(res.json?.error?.code).toEqual(expect.any(String));
  });
});
