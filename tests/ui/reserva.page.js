// Page Object de la pantalla única de Reserva360.
// Se justifica porque varias pruebas repiten el llenado del formulario y la
// localización de tarjetas. Solo usa locators por rol, label y texto (sin XPath).
class ReservaPage {
  constructor(page) {
    this.page = page;
    this.heading = page.getByRole("heading", { name: "Habitaciones disponibles" });
    this.roomCards = page.getByRole("article");
    this.nameInput = page.getByLabel("Nombre del huésped");
    this.roomSelect = page.getByLabel("Habitación");
    this.nightsInput = page.getByLabel("Noches");
    this.submitButton = page.getByRole("button", { name: "Confirmar reserva" });
    this.message = page.getByRole("status");
    // El panel no tiene nombre accesible propio: se ubica por su encabezado visible.
    this.bookingsPanel = page.locator("section").filter({ has: page.getByRole("heading", { name: "Reservas registradas" }) });
  }

  async open() {
    await this.page.goto("/");
    await this.page.getByText("Servicios operativos").waitFor();
  }

  roomCard(name) {
    return this.roomCards.filter({ has: this.page.getByRole("heading", { name, exact: true }) });
  }

  roomOptions() {
    return this.roomSelect.getByRole("option");
  }

  async book({ name, roomId, nights }) {
    await this.nameInput.fill(name);
    if (roomId !== undefined) await this.roomSelect.selectOption(roomId);
    if (nights !== undefined) await this.nightsInput.fill(String(nights));
    await this.submitButton.click();
  }

  /** Mensaje de validación nativo del navegador para un campo (lo que ve el usuario en el globo). */
  validationMessage(locator) {
    return locator.evaluate(el => el.validationMessage);
  }
}

module.exports = { ReservaPage };
