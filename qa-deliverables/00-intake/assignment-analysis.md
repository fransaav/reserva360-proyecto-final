# Reserva360 — Análisis del enunciado y diagnóstico del repositorio

> Fase 1 del flujo `qa-project-orchestrator`. Fecha: 10/12/2026.
> Fuentes: `docs/enunciado-proyecto-final.md` (enunciado oficial), `README.md` y el código en `src/` y `public/`.
> La fuente de verdad es el código y su comportamiento observado. Si el código y el enunciado no coinciden, se indica.

## 1. Resumen

Reserva360 es una aplicación académica de reservas hoteleras. Tiene tres procesos Node.js/Express con datos en memoria:
una interfaz web servida por un gateway, **Inventory API** (proveedor) y **Booking API** (consumidor de Inventory).
El proyecto no pide desarrollar funcionalidades. Pide diseñar y ejecutar una estrategia de calidad con estas partes:
Test Strategy, ≥5 pruebas de integración, ≥5 contratos, ≥5 pruebas UI, suite k6 con ≥4 escenarios
y un pipeline CI/CD con Quality Gates y evidencias de ejecuciones exitosas y fallidas.

El repositorio parte **sin pruebas, sin scripts de test y sin workflows**. Solo contiene la app base, las Agent Skills
(`.github/skills/`) y el enunciado.

## 2. Mapa de la aplicación (verificado en código y en ejecución)

| Componente | Archivo | Puerto (variable de entorno) | Depende de |
|---|---|---|---|
| UI + Gateway | `src/gateway.js`, `public/*` | 3000 (`PORT`) | Inventory (`INVENTORY_URL`), Booking (`BOOKING_URL`) |
| Inventory API | `src/inventory.js` | 4001 (`INVENTORY_PORT`) | — |
| Booking API | `src/booking.js` | 4002 (`BOOKING_PORT`) | Inventory (`INVENTORY_URL`) |
| Lanzador | `src/dev.js` (`npm start`) | Fija los puertos 3000/4001/4002 | — |

**Relaciones reales.** Hay **una sola relación servicio a servicio**: Booking → Inventory.
Para crear una reserva, Booking llama en orden a `GET /rooms/:id/availability` y `POST /rooms/:id/reserve`.
El gateway es un proxy HTTP. No tiene lógica de negocio y reenvía el estado y el cuerpo de la respuesta del servicio.
La interfaz solo habla con el gateway.

**Aislamiento para pruebas.** Cada servicio lee su puerto y sus URLs de variables de entorno.
Eso permite levantar instancias aisladas en puertos libres, una por prueba o por suite.
Reiniciar un proceso restablece los datos iniciales: R101 y R102 disponibles, R103 no disponible.

## 3. Inventario de APIs (contrato base compartido)

Este inventario es la referencia común para las pruebas de integración, de contrato y de UI.
Ningún especialista debe redefinirlo.

### Inventory API (proveedor)
| Método y ruta | Éxito | Errores | Efecto lateral |
|---|---|---|---|
| `GET /health` | 200 `{service:"inventory-api", status:"UP"}` | — | — |
| `GET /rooms` | 200 `{data: Room[]}` | — | — |
| `GET /rooms/:id` | 200 `{data: Room}` | 404 `ROOM_NOT_FOUND` | — |
| `GET /rooms/:id/availability` | 200 `{roomId, available:boolean, checkedAt: ISO-8601}` | 404 `ROOM_NOT_FOUND` | — |
| `POST /rooms/:id/reserve` | 200 `{roomId, reserved:true, status:"HELD"}` | 404 `ROOM_NOT_FOUND`, 409 `ROOM_UNAVAILABLE` | Pone `available=false`. No es idempotente: la segunda llamada devuelve 409 |

`Room = {id, name, type, pricePerNight:number, capacity:number, available:boolean}`

### Booking API (consumidor de Inventory)
| Método y ruta | Éxito | Errores |
|---|---|---|
| `GET /health` | 200 `{service:"booking-api", status:"UP"}` | — |
| `GET /bookings` | 200 `{data: Booking[]}` | — |
| `POST /bookings` body `{customerName, roomId, nights}` | 201 `{data: Booking}` con `status:"CONFIRMED"` e id `B0001`, `B0002`… | 400 `VALIDATION_ERROR`; 404 y 409 los reenvía tal cual desde Inventory; 503 `INVENTORY_SERVICE_UNAVAILABLE` |

`Booking = {id, customerName, roomId, nights, status, createdAt: ISO-8601}`

Reglas de validación según el código: `customerName` debe ser un string no vacío tras quitar espacios;
`roomId` debe ser un string (sin más condiciones); `nights` debe ser un entero entre 1 y 30.

### Modelo de error
`{ error: { code, message } }`. Lo usan Inventory, Booking y el gateway (`UPSTREAM_UNAVAILABLE` con 503).

### Gateway
`/api/inventory/*` → Inventory y `/api/bookings/*` → Booking, además de `GET /api/health`. No hay autenticación en ningún servicio.

## 4. Requisitos y criterios de aceptación

Los IDs se usan en la matriz de trazabilidad (`traceability-matrix.md`).

### Estrategia (5.1)
| ID | Criterio |
|---|---|
| STR-01 | Describe el sistema, la arquitectura, el alcance y lo que queda fuera de alcance |
| STR-02 | Analiza al menos 5 riesgos con probabilidad, impacto, mitigación y prioridad |
| STR-03 | Define el enfoque por nivel (integración, contrato, UI, rendimiento) con justificación |
| STR-04 | Justifica técnicamente las herramientas elegidas |
| STR-05 | Describe ambientes, configuración, datos de prueba y su aislamiento y restablecimiento |
| STR-06 | Fija criterios de entrada, salida, suspensión y reanudación |
| STR-07 | Propone Quality Gates y métricas de calidad |

### Integración (5.2), al menos 5 pruebas con comportamientos distintos
| ID | Criterio |
|---|---|
| INT-01 | Reserva exitosa: Booking consulta Inventory y confirma una habitación disponible |
| INT-02 | Habitación no disponible: se rechaza y se conserva el error funcional |
| INT-03 | Habitación inexistente: el 404 se propaga de forma controlada |
| INT-04 | Datos inválidos: se rechaza **sin invocar** Inventory (necesita un espía o proxy que cuente llamadas) |
| INT-05 | Inventory caído: respuesta controlada y **sin** reserva confirmada |
| INT-06 | (Valorado) Concurrencia o doble intento: no se crean reservas inconsistentes |

### Contrato (5.3), al menos 5 contratos entre Booking (consumidor) e Inventory (proveedor)
Cada contrato verifica el método, la ruta, los parámetros, la estructura del request y del response, el código HTTP y los campos obligatorios.
| ID | Criterio |
|---|---|
| CON-01 | Disponibilidad exitosa (200) |
| CON-02 | Habitación inexistente (404 con estructura de error) |
| CON-03 | Habitación no disponible al reservar (409) |
| CON-04 | Reserva de inventario exitosa (200) |
| CON-05 | Estructura estable de la respuesta de error del proveedor |
| CON-06 | Los contratos se ejecutan en el pipeline. Validar "algún JSON" no es suficiente |

### UI (5.4), al menos 5 escenarios end-to-end
| ID | Criterio |
|---|---|
| UI-01 | La pantalla carga y muestra las habitaciones |
| UI-02 | La habitación no disponible no se puede seleccionar |
| UI-03 | Una reserva válida termina con un mensaje de confirmación |
| UI-04 | Una solicitud inválida o incompleta muestra una validación comprensible |
| UI-05 | Tras reservar, la habitación deja de estar disponible y la reserva aparece en el listado |
| UI-06 | Aserciones verificables, selectores mantenibles, datos controlados y sin esperas fijas |

### Rendimiento (5.5)
| ID | Criterio |
|---|---|
| PERF-01 | Smoke: 1 VU durante 1 min |
| PERF-02 | Load: rampa hasta 20 VUs, 5–8 min |
| PERF-03 | Stress: escalones hasta 40–60 VUs, 8–10 min |
| PERF-04 | Spike (pico de 40 VUs, 3–5 min) **o** Soak (10 VUs, 15 min) |
| PERF-05 | Thresholds explícitos. Base para Load: `http_req_failed < 1%`, p95 de GET < 800 ms, p95 de reserva < 1500 ms |
| PERF-06 | Métricas `http_req_duration`, `http_req_failed`, `http_reqs` y `checks`, con consultas y reservas medidas por separado |
| PERF-07 | Informe con resultados, cuellos de botella y recomendaciones; supuestos de carga declarados; incumplimientos explicados |

### CI/CD (5.6)
| ID | Criterio |
|---|---|
| CI-01 | Se dispara en pull request hacia `main` y en push a `main` |
| CI-02 | Checkout y configuración de Node.js |
| CI-03 | Instalación reproducible (`npm ci`) y validación o build |
| CI-04 | Ejecuta las pruebas de integración |
| CI-05 | Ejecuta la verificación de contratos consumidor/proveedor |
| CI-06 | Ejecuta las pruebas UI |
| CI-07 | Quality Gate: falla si falla una suite obligatoria o si el smoke k6 incumple sus thresholds |
| CI-08 | Publica reportes y evidencias como artifacts |
| CI-09 | (Opcional) Despliegue de demostración solo después de pasar los controles |

### Documentación y entrega (6, 7, 8)
| ID | Criterio |
|---|---|
| DOC-01 | Repositorio Git con la app base y todo el código de pruebas |
| DOC-02 | README con la instalación, la ejecución de cada suite y cómo reproducir los resultados |
| DOC-03 | Evidencia de ejecuciones **exitosas y fallidas** del pipeline |
| DOC-04 | Presentación o demostración técnica |
| DOC-05 | Trazabilidad entre riesgos, casos, resultados y Quality Gates. Ninguna prueba sin aserciones |

## 5. Hallazgos verificados en ejecución (10/12/2026)

Se observaron levantando la app en local y llamando a los servicios directamente.
Son **defectos o riesgos reales** que las suites deben poder detectar.

| ID | Hallazgo | Evidencia observada | Severidad propuesta |
|---|---|---|---|
| DEF-01 | **XSS almacenado en la UI.** `customerName` se inserta con `innerHTML` sin escapar (`public/app.js`) | Una reserva con `<img src=x onerror=…>` se aceptó (201). Al cargar la UI se insertó el `<img>` y se ejecutó el `onerror` | Alta |
| DEF-02 | **Sin timeout hacia Inventory.** El `fetch` de Booking no tiene límite de tiempo | Con un Inventory que nunca responde, `POST /bookings` siguió sin respuesta a los 8 s (el cliente abortó) | Alta |
| DEF-03 | **`roomId` vacío devuelve 503 en vez de 400.** La validación acepta `""` y Express responde a la ruta mal formada con 404 en HTML; Booking falla al leerla como JSON | `{"roomId":""}` → 503 `INVENTORY_SERVICE_UNAVAILABLE` | Media |
| DEF-04 | **El gateway expone `POST /api/inventory/rooms/:id/reserve`.** Cualquier cliente puede bloquear una habitación sin crear una reserva | `POST /api/inventory/rooms/R102/reserve` → 200 `HELD`. Después, `POST /bookings` con R102 → 409 | Media |
| DEF-05 | **JSON malformado devuelve una página HTML con stack trace** en lugar del modelo de error | `POST /bookings` con body `{bad` → 400 `text/html` con `SyntaxError…` | Media (fuga de información) |
| DEF-06 | **La validación de la UI y la del API no coinciden.** El formulario exige `minlength=2` y el API acepta 1 carácter | Comparación de código y de comportamiento | Baja |
| DEF-07 | **`GET /api/inventory` (sin subruta) devuelve 404 en HTML.** El reescrito de `req.path` del gateway no tiene efecto | Respuesta 404 `Cannot GET /`. La ruta no está documentada | Baja |
| RISK-01 | **Sin compensación.** Si Inventory devuelve `HELD` pero Booking falla después, la habitación queda bloqueada sin reserva | Análisis de código. No se puede reproducir sin inyectar un fallo | Media |
| OK-01 | Concurrencia: 5 reservas simultáneas de R102 → 1×201 y 4×409, con 1 sola reserva creada | Observado. Inventory serializa el cambio de estado | — |
| OK-02 | Inventory caído → 503 `INVENTORY_SERVICE_UNAVAILABLE` en unos 30 ms, sin reserva creada | Observado | — |

## 6. Hechos, supuestos y preguntas abiertas

**Hechos**
- Node local v24.1.0 y npm 11.3.0. El proyecto exige Node ≥ 20. k6 está instalado en `C:\Program Files\k6`.
- `package.json` solo tiene scripts de arranque. Única dependencia: `express ^4.21.2`.
- No existe OpenAPI, Docker, workflows ni pruebas.
- Repositorio público `fransaav/reserva360-proyecto-final`, rama `main`, commit inicial `51a2b87`.

**Supuestos (a confirmar en la estrategia)**
- A-01: Herramientas propuestas: **Jest + Supertest** (integración), **Pact JS** (contrato consumidor/proveedor),
  **Playwright** (UI) y **k6** (rendimiento), todas dentro de las permitidas por el enunciado y el README.
- A-02: El proyecto **no corrige** la app. Los defectos se documentan y las pruebas los evidencian.
  Para no bloquear el pipeline sin control, las pruebas que confirman un defecto conocido se marcan
  como "fallo esperado". Así fallan si el defecto se corrige sin actualizar la prueba.
- A-03: Load, Stress y Spike se ejecutan en local o bajo demanda (`workflow_dispatch`). Smoke corre en PR como Quality Gate.
- A-04: Para Rendimiento PERF-04 se elige **Spike**: más corto, reproducible en local y alineado con V1.
- A-05: La resiliencia no está en la rúbrica oficial. Se cubre solo donde aporta: caída y timeout de Inventory
  dentro de integración, y un análisis en la estrategia. No habrá una suite aparte salvo que se decida lo contrario.
- A-06: El despliegue de demostración (CI-09) queda fuera por ser opcional. Se reevaluará al final.

**Preguntas abiertas**
- OQ-01: **RESUELTA (10/12/2026).** Los defectos **solo se reportan** y la app base no se modifica.
  Cada defecto verificable automáticamente tiene una prueba marcada como fallo esperado (ver A-02).
- OQ-02: ¿Los resultados de Load, Stress y Spike en local bastan como evidencia, o deben correr también en GitHub Actions?
- OQ-03: ¿Hace falta mostrar una ejecución fallida del pipeline (DOC-03)? Se propone un PR de demostración que rompa un contrato y quede bloqueado por el Quality Gate. **No se mergea.**

## 7. Comandos base

```bash
npm install          # instala dependencias (solo express por ahora)
npm start            # levanta inventory:4001, booking:4002 y gateway+UI:3000
# Arranque individual con puertos propios (útil para aislar pruebas):
INVENTORY_PORT=5101 node src/inventory.js
BOOKING_PORT=5102 INVENTORY_URL=http://localhost:5101 node src/booking.js
PORT=5100 INVENTORY_URL=http://localhost:5101 BOOKING_URL=http://localhost:5102 node src/gateway.js
```

Estado de las pruebas: **NOT RUN**, porque todavía no existen.

## 8. Plan de delegación

Orden de dependencias según la skill orquestadora:

| Paso | Skill | Entregable | Depende de |
|---|---|---|---|
| 1 | `qa-test-strategy` | `qa-deliverables/01-strategy/test-strategy.md` | este análisis |
| 2 | `qa-integration-testing` | `tests/integration/*` y helper que arranca servicios aislados con un proxy espía | 1 |
| 2 | `qa-contract-testing` | `tests/contract/consumer/*`, `tests/contract/provider/*` y `pacts/*.json` | 1 (en paralelo con integración: no comparten archivos) |
| 3 | `qa-ui-e2e-playwright` | `tests/ui/*` y `playwright.config.js` | 1 |
| 4 | `qa-performance-k6` | `performance/*.js`, `qa-deliverables/05-performance/` | 1 |
| 5 | `qa-cicd-pipeline` | `.github/workflows/*.yml` con los scripts reales de `package.json` | 2–4 |
| 6 | `qa-deliverables-review` | `qa-deliverables/FINAL-REPORT.md` | todo |

Después: README de V2, informe, presentación y evidencias (PR fallido y run exitoso).
