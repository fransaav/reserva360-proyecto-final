// PERF-01 Smoke: 1 VU durante 1 minuto. Comprueba que el escenario y los endpoints
// funcionan. Es el Quality Gate de rendimiento del pipeline: si incumple un
// threshold, k6 termina con código distinto de 0 y el job falla.
import { journey, BASE_THRESHOLDS } from "./lib/reserva.js";

export const options = {
  vus: 1,
  duration: "1m",
  thresholds: BASE_THRESHOLDS
};

export default journey;
