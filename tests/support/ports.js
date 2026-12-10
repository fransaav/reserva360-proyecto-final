// Elección de puertos libres para levantar servicios en pruebas.
// fetch (Node/undici) y Chromium se niegan a conectarse a ciertos puertos
// ("bad ports" del estándar Fetch, p. ej. 6000 de X11). Si el sistema
// operativo entrega uno de esos puertos, el servicio arranca, pero nadie puede
// hablarle ("fetch failed"). Por eso se descartan y se pide otro.
const net = require("node:net");

// https://fetch.spec.whatwg.org/#port-blocking
const BLOCKED_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95,
  101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161,
  179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563,
  587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060,
  5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080
]);

function anyPort() {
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

/** Puerto libre en 127.0.0.1 al que fetch y el navegador sí pueden conectarse. */
async function freePort() {
  for (let i = 0; i < 20; i++) {
    const port = await anyPort();
    if (!BLOCKED_PORTS.has(port)) return port;
  }
  throw new Error("No se encontró un puerto libre utilizable");
}

module.exports = { freePort, BLOCKED_PORTS };
