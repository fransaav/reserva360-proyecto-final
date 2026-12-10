// Ejecuta uno o más escenarios k6 contra una instancia NUEVA de Reserva360 por escenario
// (datos iniciales garantizados) y guarda la salida y el resumen JSON.
//
//   node performance/run.js smoke                 # solo smoke (lo que usa CI)
//   node performance/run.js smoke load stress spike
//   PERF_OUT=qa-deliverables/05-performance/resultados node performance/run.js load
//
// Termina con código != 0 si algún escenario incumple sus thresholds (Quality Gate).
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { startFullStack } = require("../tests/support/services");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(ROOT, process.env.PERF_OUT || "reports/performance");
const K6 = process.env.K6_BIN || "k6";
// Pausa media entre acciones de cada VU. Stress la reduce para aumentar la presión.
const THINK = { smoke: "1", load: "1", stress: "0.3", spike: "1" };

function runK6(scenario, baseUrl) {
  return new Promise(resolve => {
    const log = fs.createWriteStream(path.join(OUT, `${scenario}.txt`));
    const args = [
      "run",
      "--summary-trend-stats", "avg,min,med,max,p(90),p(95),p(99)",
      "--summary-export", path.join(OUT, `${scenario}-summary.json`),
      "--env", `BASE_URL=${baseUrl}`,
      "--env", `THINK_TIME=${process.env.THINK_TIME || THINK[scenario] || "1"}`,
      // Ruta relativa: la salida guardada como evidencia no expone rutas locales.
      path.relative(ROOT, path.join(__dirname, `${scenario}.js`)).split(path.sep).join("/")
    ];
    const child = spawn(K6, args, { cwd: ROOT, env: { ...process.env, K6_NO_COLOR: "true" } });
    child.stdout.on("data", d => { process.stdout.write(d); log.write(d); });
    child.stderr.on("data", d => { process.stderr.write(d); log.write(d); });
    child.on("error", err => { log.end(); resolve({ code: 1, error: err }); });
    child.on("exit", code => { log.end(); resolve({ code }); });
  });
}

(async () => {
  const scenarios = process.argv.slice(2);
  if (!scenarios.length) {
    console.error("Uso: node performance/run.js <smoke|load|stress|spike> [...]");
    process.exit(2);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const scenario of scenarios) {
    if (!fs.existsSync(path.join(__dirname, `${scenario}.js`))) throw new Error(`Escenario desconocido: ${scenario}`);
    const stack = await startFullStack();
    console.log(`\n=== ${scenario} → ${stack.url} (instancia nueva) ===`);
    const started = new Date();
    const { code, error } = await runK6(scenario, stack.url);
    await stack.stop();
    results.push({ scenario, exitCode: code, thresholdsOk: code === 0, startedAt: started.toISOString(), finishedAt: new Date().toISOString(), error: error?.message });
    console.log(`=== ${scenario}: ${code === 0 ? "thresholds OK" : `FALLÓ (k6 exit ${code})`} ===`);
  }
  fs.writeFileSync(path.join(OUT, "runs.json"), JSON.stringify(results, null, 2));
  process.exit(results.every(r => r.thresholdsOk) ? 0 : 1);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
