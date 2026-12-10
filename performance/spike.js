// PERF-04 Spike: base de 5 VUs, pico súbito a 40 VUs durante 1 min y vuelta a 5 VUs
// (~4 min) para observar la reacción y la recuperación. Se eligió Spike en lugar
// de Soak (ver Test Strategy §5.4).
import { journey, EXPLORATION_THRESHOLDS } from "./lib/reserva.js";

export const options = {
  stages: [
    { duration: "30s", target: 5 },
    { duration: "1m", target: 5 },
    { duration: "10s", target: 40 },
    { duration: "1m", target: 40 },
    { duration: "10s", target: 5 },
    { duration: "1m", target: 5 },
    { duration: "20s", target: 0 }
  ],
  thresholds: EXPLORATION_THRESHOLDS
};

export default journey;
