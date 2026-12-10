// PERF-02 Load: carga esperada. Rampa hasta 20 VUs, meseta de 4 min y bajada (6 min).
// Con ~1 s de pausa media por acción, 20 VUs equivalen a ~10 viajes de usuario por
// segundo (~40 req/s): un volumen alto para una app académica de un solo proceso.
import { journey, BASE_THRESHOLDS } from "./lib/reserva.js";

export const options = {
  stages: [
    { duration: "1m", target: 20 },
    { duration: "4m", target: 20 },
    { duration: "1m", target: 0 }
  ],
  thresholds: BASE_THRESHOLDS
};

export default journey;
