// Pruebas UI/E2E de Reserva360 (enunciado §5.4). Cada prueba usa una instancia
// nueva de los tres servicios (fixture `stack`), por lo que parte de los datos
// iniciales: R101 y R102 disponibles, R103 no disponible.
// Trazabilidad: UI-01…UI-07 en qa-deliverables/00-intake/traceability-matrix.md.
const { test, expect } = require("./fixtures");

test.describe("Reserva360 · flujos de usuario", () => {
  test("UI-01 la pantalla carga y presenta las habitaciones con su estado", async ({ reservaPage }) => {
    await reservaPage.open();

    await expect(reservaPage.heading).toBeVisible();
    await expect(reservaPage.page.getByText("Servicios operativos")).toBeVisible();
    await expect(reservaPage.roomCards).toHaveCount(3);
    await expect(reservaPage.roomCard("Suite Andina")).toContainText("R101 · Suite · Capacidad 2");
    await expect(reservaPage.roomCard("Suite Andina")).toContainText("$120");
    await expect(reservaPage.roomCard("Suite Andina")).toContainText("Disponible");
    await expect(reservaPage.roomCard("Habitación Ejecutiva")).toContainText("Disponible");
    await expect(reservaPage.bookingsPanel).toContainText("Todavía no hay reservas.");
  });

  test("UI-02 la habitación no disponible se muestra así y no se puede seleccionar", async ({ reservaPage }) => {
    await reservaPage.open();

    await expect(reservaPage.roomCard("Habitación Familiar")).toContainText("No disponible");
    await expect(reservaPage.roomOptions()).toHaveText([
      "Selecciona una habitación",
      "R101 – Suite Andina",
      "R102 – Habitación Ejecutiva"
    ]);
    await expect(reservaPage.roomSelect.getByRole("option", { name: /R103/ })).toHaveCount(0);
  });

  test("UI-03 una reserva válida termina con confirmación y el formulario se limpia", async ({ reservaPage }) => {
    await reservaPage.open();

    await reservaPage.book({ name: "Ana Prueba", roomId: "R101", nights: 3 });

    await expect(reservaPage.message).toHaveText("Reserva B0001 confirmada correctamente.");
    await expect(reservaPage.nameInput).toHaveValue("");
    await expect(reservaPage.nightsInput).toHaveValue("2");
  });

  test("UI-04a datos incompletos: el navegador muestra la validación y no se envía la reserva", async ({ reservaPage, page }) => {
    const bookingPosts = [];
    page.on("request", req => {
      if (req.method() === "POST" && req.url().includes("/api/bookings")) bookingPosts.push(req.url());
    });
    await reservaPage.open();

    // Nombre vacío
    await reservaPage.roomSelect.selectOption("R101");
    await reservaPage.submitButton.click();
    expect(await reservaPage.nameInput.evaluate(el => el.validity.valueMissing)).toBe(true);
    expect(await reservaPage.validationMessage(reservaPage.nameInput)).not.toBe("");

    // Noches fuera de rango (máximo 30)
    await reservaPage.nameInput.fill("Ana Prueba");
    await reservaPage.nightsInput.fill("31");
    await reservaPage.submitButton.click();
    expect(await reservaPage.nightsInput.evaluate(el => el.validity.rangeOverflow)).toBe(true);
    expect(await reservaPage.validationMessage(reservaPage.nightsInput)).not.toBe("");

    await expect(reservaPage.message).toHaveText("");
    expect(bookingPosts).toEqual([]);
  });

  test("UI-04b solicitud rechazada por el servidor: el usuario ve un mensaje comprensible", async ({ reservaPage, stack }) => {
    await reservaPage.open();
    // Otro usuario reserva R101 mientras esta pantalla sigue abierta (datos controlados vía API).
    const other = await fetch(`${stack.booking.url}/bookings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerName: "Otro Cliente", roomId: "R101", nights: 1 })
    });
    expect(other.status).toBe(201);

    await reservaPage.book({ name: "Ana Prueba", roomId: "R101", nights: 2 });

    await expect(reservaPage.message).toHaveText("La habitación no está disponible");
    await expect(reservaPage.bookingsPanel).not.toContainText("Ana Prueba");
  });

  test("UI-05 tras confirmar, la habitación deja de estar disponible y la reserva aparece en el listado", async ({ reservaPage }) => {
    await reservaPage.open();

    await reservaPage.book({ name: "Luis Prueba", roomId: "R102", nights: 4 });

    await expect(reservaPage.message).toHaveText("Reserva B0001 confirmada correctamente.");
    await expect(reservaPage.roomCard("Habitación Ejecutiva")).toContainText("No disponible");
    await expect(reservaPage.roomSelect.getByRole("option", { name: /R102/ })).toHaveCount(0);
    await expect(reservaPage.bookingsPanel).toContainText("B0001 · Luis Prueba · R102 · 4 noches · CONFIRMED");
  });

  // Defecto conocido DEF-01 (decisión OQ-01: se reporta, no se corrige).
  // test.fail() invierte el resultado: la prueba pasa mientras el defecto exista.
  test("UI-07 [DEF-01] un nombre con HTML debería mostrarse como texto y no ejecutarse", async ({ reservaPage, page }) => {
    test.fail(true, "DEF-01: public/app.js inserta customerName con innerHTML sin escapar (XSS almacenado)");
    const payload = '<img src="x" onerror="window.__xss = true">';
    await reservaPage.open();

    await reservaPage.book({ name: payload, roomId: "R101", nights: 1 });
    await expect(reservaPage.message).toHaveText("Reserva B0001 confirmada correctamente.");

    await expect(reservaPage.bookingsPanel).toContainText(payload);
    expect(await page.evaluate(() => window.__xss === true)).toBe(false);
  });
});
