// Transacciones de negocio de Reserva360 para k6, medidas a través del gateway
// (el mismo camino que usa el navegador).
//   flow:consulta -> F1: listar habitaciones, consultar disponibilidad, listar reservas
//   flow:reserva  -> F2: crear una reserva (Booking consulta y bloquea en Inventory)
//
// Datos: solo hay dos habitaciones reservables (R101, R102) y la app no permite
// liberarlas. Tras las dos primeras reservas, el resultado correcto del negocio es
// 409 ROOM_UNAVAILABLE. Se declara 409 como respuesta esperada para que
// http_req_failed cuente solo errores reales (5xx, timeouts, 4xx inesperados).
import http from "k6/http";
import { check, sleep } from "k6";

export const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const THINK_TIME = Number(__ENV.THINK_TIME || 1);
const ROOMS = ["R101", "R102"];

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 409));

const json = { headers: { "content-type": "application/json" } };

export function consulta() {
  const rooms = http.get(`${BASE_URL}/api/inventory/rooms`, { tags: { flow: "consulta", name: "GET /rooms" } });
  check(rooms, {
    "rooms: 200": r => r.status === 200,
    "rooms: 3 habitaciones": r => r.json("data.#") === 3
  });

  const availability = http.get(`${BASE_URL}/api/inventory/rooms/R101/availability`, {
    tags: { flow: "consulta", name: "GET /rooms/:id/availability" }
  });
  check(availability, {
    "availability: 200": r => r.status === 200,
    "availability: booleano": r => typeof r.json("available") === "boolean"
  });

  const bookings = http.get(`${BASE_URL}/api/bookings/bookings`, { tags: { flow: "consulta", name: "GET /bookings" } });
  check(bookings, { "bookings: 200 con lista": r => r.status === 200 && Array.isArray(r.json("data")) });
}

export function reserva() {
  const roomId = ROOMS[(__VU + __ITER) % ROOMS.length];
  const res = http.post(
    `${BASE_URL}/api/bookings/bookings`,
    JSON.stringify({ customerName: `Carga VU${__VU} it${__ITER}`, roomId, nights: 1 }),
    { ...json, tags: { flow: "reserva", name: "POST /bookings" } }
  );
  check(res, {
    "reserva: 201 o 409": r => r.status === 201 || r.status === 409,
    "reserva: cuerpo coherente con el estado": r =>
      (r.status === 201 && r.json("data.status") === "CONFIRMED") ||
      (r.status === 409 && r.json("error.code") === "ROOM_UNAVAILABLE")
  });
}

/** Iteración de usuario: consulta la oferta, intenta reservar y "piensa" entre acciones. */
export function journey() {
  consulta();
  sleep(THINK_TIME * (0.5 + Math.random()));
  reserva();
  sleep(THINK_TIME * (0.5 + Math.random()));
}

/** Thresholds base del enunciado (§5.5) para Smoke y Load. */
export const BASE_THRESHOLDS = {
  http_req_failed: ["rate<0.01"],
  "http_req_duration{flow:consulta}": ["p(95)<800"],
  "http_req_duration{flow:reserva}": ["p(95)<1500"],
  checks: ["rate>0.99"]
};

/**
 * Stress y Spike buscan límites: se registran con tolerancia de exploración para
 * que el escenario termine y deje datos; el informe los compara además contra los
 * umbrales base.
 */
export const EXPLORATION_THRESHOLDS = {
  http_req_failed: ["rate<0.05"],
  "http_req_duration{flow:consulta}": ["p(95)<1500"],
  "http_req_duration{flow:reserva}": ["p(95)<3000"],
  checks: ["rate>0.95"]
};
