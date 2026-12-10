// Arranque aislado de los servicios reales de Reserva360 para pruebas.
// Cada llamada levanta procesos nuevos en puertos libres: el estado en memoria
// parte siempre de los datos iniciales (R101/R102 disponibles, R103 no disponible)
// sin modificar la aplicación.
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { createSpyProxy } = require("./spy-proxy");

const SRC = path.resolve(__dirname, "..", "..", "src");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url, child, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`El proceso terminó antes de estar listo (${url})`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise(r => setTimeout(r, 100)); // sondeo de disponibilidad, no una espera fija
  }
  throw new Error(`Servicio no disponible en ${url}: ${lastError?.message ?? "timeout"}`);
}

function startProcess(file, env) {
  const child = spawn(process.execPath, [path.join(SRC, file)], {
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "pipe"]
  });
  child.stderrText = "";
  child.stderr.on("data", d => { child.stderrText += d; });
  return child;
}

function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode) return Promise.resolve();
  return new Promise(resolve => {
    child.once("exit", resolve);
    child.kill();
  });
}

async function startInventory() {
  const port = await freePort();
  const child = startProcess("inventory.js", { INVENTORY_PORT: String(port) });
  const url = `http://127.0.0.1:${port}`;
  await waitForHealth(`${url}/health`, child);
  return { url, port, child, stop: () => stopProcess(child) };
}

async function startBooking(inventoryUrl) {
  const port = await freePort();
  const child = startProcess("booking.js", { BOOKING_PORT: String(port), INVENTORY_URL: inventoryUrl });
  const url = `http://127.0.0.1:${port}`;
  await waitForHealth(`${url}/health`, child);
  return { url, port, child, stop: () => stopProcess(child) };
}

async function startGateway(inventoryUrl, bookingUrl) {
  const port = await freePort();
  const child = startProcess("gateway.js", { PORT: String(port), INVENTORY_URL: inventoryUrl, BOOKING_URL: bookingUrl });
  const url = `http://127.0.0.1:${port}`;
  await waitForHealth(`${url}/api/health`, child);
  return { url, port, child, stop: () => stopProcess(child) };
}

/**
 * Booking -> proxy espía -> Inventory, todos reales.
 * El espía registra cada llamada de Booking a Inventory y permite simular
 * lentitud del proveedor sin tocar el código de la aplicación.
 */
async function startBookingStack() {
  const inventory = await startInventory();
  const spy = await createSpyProxy(inventory.url);
  const booking = await startBooking(spy.url);
  return {
    inventory,
    spy,
    booking,
    async stop() {
      await booking.stop();
      await spy.close();
      await inventory.stop();
    }
  };
}

/** Los tres servicios (UI + gateway, Booking, Inventory) en puertos libres. */
async function startFullStack() {
  const inventory = await startInventory();
  const booking = await startBooking(inventory.url);
  const gateway = await startGateway(inventory.url, booking.url);
  return {
    inventory,
    booking,
    gateway,
    url: gateway.url,
    async stop() {
      await gateway.stop();
      await booking.stop();
      await inventory.stop();
    }
  };
}

module.exports = { freePort, startInventory, startBooking, startGateway, startBookingStack, startFullStack, stopProcess };
