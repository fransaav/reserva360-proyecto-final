// Proxy HTTP transparente que se interpone entre un consumidor y su proveedor.
// - Registra cada llamada (método y ruta) para afirmar qué se invocó y cuántas veces.
// - mode "pass": reenvía la petición al proveedor real.
// - mode "hang": acepta la conexión y no responde nunca (proveedor colgado).
// - setTarget(): cambia el proveedor destino (usado para reiniciar Inventory por interacción).
// No es un mock del servicio bajo prueba: el proveedor que responde es el real.
const http = require("node:http");
const { freePort } = require("./ports");

async function createSpyProxy(initialTarget) {
  let target = initialTarget;
  let mode = "pass";
  const calls = [];
  const sockets = new Set();

  const server = http.createServer((req, res) => {
    calls.push({ method: req.method, path: req.url });
    if (mode === "hang") return; // nunca responde
    const upstream = new URL(req.url, target);
    const proxied = http.request(upstream, { method: req.method, headers: { ...req.headers, host: upstream.host } }, up => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    });
    proxied.on("error", () => {
      // El proveedor no está disponible: se corta la conexión, como haría un host caído.
      req.socket.destroy();
    });
    req.pipe(proxied);
  });
  server.on("connection", socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  const listenPort = await freePort();
  return new Promise(resolve => {
    server.listen(listenPort, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        calls,
        callsTo: (method, pattern) => calls.filter(c => c.method === method && pattern.test(c.path)),
        reset: () => { calls.length = 0; },
        setMode: m => { mode = m; },
        setTarget: t => { target = t; },
        close: () => new Promise(r => {
          sockets.forEach(s => s.destroy());
          server.close(() => r());
        })
      });
    });
  });
}

module.exports = { createSpyProxy };
