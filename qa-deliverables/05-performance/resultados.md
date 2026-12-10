# Rendimiento con k6 — resultados y análisis

> Enunciado §5.5 · Scripts: `performance/{smoke,load,stress,spike}.js` y `performance/lib/reserva.js` · Runner: `performance/run.js`
> Ejecutado el 10/12/2026 entre las 21:12 y las 21:33 UTC, con k6 v2.4.0, en Windows 11 y Node 24.1.0.
> Evidencia cruda: `resultados/*.txt` (salida de k6), `resultados/*-summary.json` (métricas) y `resultados/runs.json` (estado de cada escenario).
> **Resultado: los 4 escenarios cumplieron sus thresholds (exit 0).**

## Modelo de carga

- **Qué se mide.** El camino real del usuario, a través del gateway (`:3000`). Cada iteración simula un usuario que:
  1. **consulta** (`flow:consulta`): `GET /rooms`, `GET /rooms/R101/availability` y `GET /bookings`;
  2. hace una pausa (think time);
  3. **intenta reservar** (`flow:reserva`): `POST /bookings` sobre R101 o R102;
  4. hace otra pausa.
- **Aislamiento.** El runner levanta una **instancia nueva** de los 3 servicios para cada escenario, así todos parten de los datos iniciales.
- **Datos y 409.** Solo hay 2 habitaciones reservables y la app no permite liberarlas. En cada escenario se confirman exactamente
  2 reservas y el resto de los intentos recibe **409 `ROOM_UNAVAILABLE`, el resultado correcto del negocio**.
  Por eso el 409 se declara esperado (`http.expectedStatuses`). `http_req_failed` cuenta solo errores reales (5xx, timeouts y 4xx inesperados),
  y un check exige que cada respuesta sea 201 con `CONFIRMED` o 409 con `ROOM_UNAVAILABLE`.
- **Supuestos declarados.** Es un ambiente de laboratorio: un proceso por servicio, datos en memoria y el generador de carga (k6) en la **misma
  máquina** que la app. Las cifras no representan capacidad productiva.

| Escenario | Perfil | Think time | Duración | Thresholds |
|---|---|---|---|---|
| Smoke (PERF-01) | 1 VU constante | ~1 s | 1 min | Base |
| Load (PERF-02) | 0→20 VUs (1 min), 20 VUs (4 min), 20→0 (1 min) | ~1 s | 6 min | Base |
| Stress (PERF-03) | 20 → 40 → 60 VUs en escalones | ~0,3 s | 9 min | Exploración |
| Spike (PERF-04) | 5 VUs → pico de 40 VUs en 10 s, 1 min → 5 VUs | ~1 s | ~4 min | Exploración |

**Thresholds.** *Base*, tomados del enunciado: `http_req_failed < 1%`, p95 de consulta < 800 ms, p95 de reserva < 1500 ms y `checks > 99%`.
*Exploración*, para Stress y Spike: 5%, 1500 ms, 3000 ms y 95%. Están pensados para que el escenario termine y deje datos.
La tabla siguiente compara **todos** los escenarios también contra los umbrales base.

## Resultados

| Escenario | Peticiones | Throughput | `http_req_failed` | `checks` | Consulta p90 / p95 / p99 / máx (ms) | Reserva p90 / p95 / p99 / máx (ms) | Thresholds |
|---|---|---|---|---|---|---|---|
| Smoke | 120 | 1,9 req/s | 0,00% | 100% | 4,1 / **5,5** / 16,8 / 29,7 | 8,6 / **10,1** / 41,4 / 53,6 | **PASS** |
| Load | 11.900 | 33,0 req/s | 0,00% | 100% | 2,6 / **3,3** / 6,4 / 25,9 | 5,1 / **6,2** / 11,6 / 52,8 | **PASS** |
| Stress | 124.420 | 230,2 req/s | 0,00% | 100% | 2,4 / **3,1** / 6,5 / 56,6 | 4,0 / **5,2** / 10,4 / 72,0 | **PASS** (también con los umbrales base) |
| Spike | 7.232 | 28,9 req/s | 0,00% | 100% | 2,7 / **3,3** / 6,7 / 29,1 | 5,0 / **6,2** / 11,8 / 58,2 | **PASS** (también con los umbrales base) |

Iteraciones completas: 30 (smoke), 2.975 (load), 31.105 (stress) y 1.808 (spike). No hubo iteraciones interrumpidas ni avisos en la salida de k6.

## Análisis

1. **Margen amplio frente a los objetivos.** El p95 más alto observado fue 10,1 ms en la reserva del smoke, unas 150 veces por debajo
   del objetivo de 1500 ms. La consulta nunca superó un p95 de 5,5 ms (objetivo: 800 ms). No hubo errores reales en ningún escenario.
2. **El smoke es más lento que el load.** Su p95 de reserva es de 10,1 ms frente a 6,2 ms en load. No es una degradación: con 120 peticiones,
   el p95 y el p99 dependen de muy pocas muestras y del arranque en frío (JIT de V8 y primeras conexiones). Con más volumen, las cifras se estabilizan.
3. **Stress no encontró el punto de degradación.** Con 60 VUs y unas 230 req/s, la latencia siguió plana (p95 de 3,1 / 5,2 ms) y sin errores.
   **Hasta 60 VUs no se alcanzó ningún límite.** Es un resultado en sí mismo: el límite de la app está por encima de la carga probada.
   Las causas probables son tres. Los datos están en memoria y no hay E/S. Express atiende cada petición en microsegundos. Y gran parte de
   las reservas toma el camino corto del 409, que solo consulta disponibilidad y no hace el bloqueo ni la escritura.
4. **Spike: recuperación inmediata.** El salto de 5 a 40 VUs en 10 s no produjo errores ni picos sostenidos. El máximo fue de 58 ms en
   reserva y el p99 de 11,8 ms, prácticamente igual que en load.
5. **La reserva cuesta el doble que la consulta.** En todos los escenarios, el p95 de reserva es aproximadamente 2× el de consulta. Es coherente
   con su recorrido: gateway → Booking → Inventory (disponibilidad) y, si corresponde, → Inventory (bloqueo). Es el **camino crítico** si la app creciera.

## Cuellos de botella potenciales y limitaciones de la medición

| Hallazgo | Detalle |
|---|---|
| Flujo de reserva poco representativo | Solo 2 reservas por escenario llegan al camino completo (consulta + bloqueo + registro). El resto termina en el 409 de disponibilidad. Con datos reales, el costo medio de una reserva sería mayor |
| Generador en la misma máquina | k6 y los 3 servicios comparten CPU, así que el throughput máximo observado también está limitado por la máquina de prueba |
| Sin timeout hacia Inventory (DEF-02) | Bajo carga, un Inventory lento dejaría peticiones de Booking abiertas sin límite. No se observó porque Inventory nunca se ralentizó, pero es el riesgo de disponibilidad más serio (ver INT-07) |
| Sin observabilidad del lado del servidor | La app no expone métricas, logs de acceso ni IDs de correlación. Las conclusiones se basan solo en la vista del cliente (k6). No se afirma trazabilidad distribuida |
| Un solo proceso por servicio | Node atiende en un solo hilo. Con lógica más pesada (persistencia real), el event loop sería el primer cuello de botella |

## Recomendaciones

1. **Para encontrar el límite real,** usar un escenario de *breakpoint* con el executor `ramping-arrival-rate` (tasa de llegadas creciente,
   sin think time) hasta que el p95 supere el umbral o aparezcan errores, con k6 corriendo en otra máquina.
2. **Para medir el camino completo de reserva,** que la app permita liberar habitaciones o sembrar más habitaciones en el ambiente de prueba.
3. **Timeout y reintento hacia Inventory** (DEF-02): `AbortSignal.timeout()` más un reintento con backoff solo para la consulta, que es idempotente.
4. **Observabilidad mínima:** métricas de latencia por endpoint y un `x-request-id` propagado del gateway a Booking e Inventory, para correlacionar las métricas de k6 con el servidor.
5. **En CI:** el smoke corre en cada PR como Quality Gate. Load, Stress y Spike se ejecutan bajo demanda o antes de cada entrega, con `npm run perf:all`.

## Cómo reproducir

```bash
npm ci
npm run perf:smoke      # 1 min; lo mismo que ejecuta CI
npm run perf:all        # smoke + load + stress + spike (~21 min)
# Guardar como evidencia en el repositorio:
PERF_OUT=qa-deliverables/05-performance/resultados node performance/run.js smoke load stress spike
```

Requiere k6 en el `PATH` (o `K6_BIN=/ruta/a/k6`). El runner levanta y detiene la app por su cuenta. Si un escenario incumple un
threshold, termina con un código distinto de 0.
