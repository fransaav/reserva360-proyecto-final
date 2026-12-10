// PERF-03 Stress: escalones 20 -> 40 -> 60 VUs (9 min) para encontrar el punto de
// degradación. Se reduce la pausa (THINK_TIME=0.3 por defecto) para aumentar la
// presión por VU. Thresholds de exploración (ver lib/reserva.js).
import { journey, EXPLORATION_THRESHOLDS } from "./lib/reserva.js";

export const options = {
  stages: [
    { duration: "1m", target: 20 },
    { duration: "2m", target: 20 },
    { duration: "1m", target: 40 },
    { duration: "2m", target: 40 },
    { duration: "1m", target: 60 },
    { duration: "1m30s", target: 60 },
    { duration: "30s", target: 0 }
  ],
  thresholds: EXPLORATION_THRESHOLDS
};

export default journey;
