# Reserva360 — Test Strategy

| | |
|---|---|
| Proyecto | Proyecto final · QA Automation y Estrategias de Testing Modernas (MDEIS-V3E1-07) |
| Autor | Franco Antonio Saavedra Peña |
| Versión | 2.0 (V2), 10/12/2026 |
| Repositorio | https://github.com/fransaav/reserva360-proyecto-final |
| Insumos | `docs/enunciado-proyecto-final.md`, `qa-deliverables/00-intake/assignment-analysis.md`, código en `src/` y `public/` |

## 1. Propósito y objetivos de calidad

Este documento define **qué se prueba, en qué nivel, con qué herramienta y con qué criterio se acepta**
una entrega de Reserva360. Los objetivos son:

1. **OBJ-1 · Ninguna reserva inconsistente:** nunca hay dos reservas confirmadas para una misma habitación ni reservas confirmadas sin el inventario bloqueado.
2. **OBJ-2 · Compatibilidad entre servicios:** un cambio en Inventory API que rompa a Booking API se detecta antes del merge.
3. **OBJ-3 · Flujos críticos de usuario:** consultar, reservar y ver la reserva funcionan desde la interfaz.
4. **OBJ-4 · Rendimiento conocido:** el comportamiento bajo carga se mide frente a thresholds explícitos y se conocen sus límites.
5. **OBJ-5 · Entrega controlada:** ningún cambio llega a `main` si falla una suite obligatoria o el smoke de rendimiento.

## 2. Sistema bajo prueba

### 2.1 Arquitectura (verificada en el código)

```
 Navegador ──► UI + Gateway :3000 ──┬──► Inventory API :4001   (habitaciones, disponibilidad, bloqueo)
                                    └──► Booking API   :4002 ──► Inventory API
                                                          (GET /rooms/:id/availability → POST /rooms/:id/reserve)
```

- Tres procesos Node.js/Express independientes con **datos en memoria**. Reiniciarlos restablece R101 y R102 disponibles y R103 no disponible.
- **Relación consumidor/proveedor:** Booking (consumidor) → Inventory (proveedor). Es la única integración entre servicios.
- El gateway es un proxy sin lógica de negocio: reenvía el estado y el cuerpo de la respuesta.
- Puertos y URLs configurables por entorno (`PORT`, `INVENTORY_PORT`, `BOOKING_PORT`, `INVENTORY_URL`, `BOOKING_URL`). Esto permite el aislamiento de las pruebas (§6).

El inventario completo de endpoints, payloads y errores está en `assignment-analysis.md` §3. Es el contrato base común.

### 2.2 Flujos de negocio críticos

| Flujo | Recorrido | Por qué es crítico |
|---|---|---|
| F1 · Consultar habitaciones | UI → `GET /api/inventory/rooms` → Inventory | Puerta de entrada; es la operación más frecuente |
| F2 · Reservar | UI → `POST /api/bookings/bookings` → Booking → availability + reserve en Inventory | Mueve dinero e inventario; concentra el riesgo de consistencia |
| F3 · Ver reservas | UI → `GET /api/bookings/bookings` | Confirma al usuario que la operación quedó registrada |

## 3. Alcance

**Dentro de alcance**
- Integración Booking ↔ Inventory: éxito, errores funcionales, validación, caída y lentitud del proveedor, y concurrencia.
- Contratos consumidor/proveedor de los endpoints de Inventory que Booking usa realmente.
- Flujos UI F1–F3 a través del gateway.
- Rendimiento de F1 y F2 con k6 en un ambiente local o efímero de CI.
- Pipeline CI/CD con Quality Gates.
- Seguridad básica visible desde las pruebas: inyección HTML en la UI y fuga de información en errores. Se reporta, no se audita a fondo.

**Fuera de alcance**
- Corregir defectos de la app. Por decisión OQ-01 **solo se reportan** (§9).
- Pruebas unitarias de lógica interna: la lógica de negocio es mínima y está acoplada a Express y `fetch`, así que el riesgo se cubre mejor en integración.
- Persistencia, autenticación y autorización: la app no las implementa.
- Compatibilidad entre navegadores: solo Chromium, porque la UI no usa APIs específicas de navegador.
- Rendimiento en producción o contra servicios compartidos; Soak de 15 min (se elige Spike, §5.4).
- Despliegue de demostración (CI-09, opcional en el enunciado).

## 4. Riesgos

Probabilidad e impacto en escala Alta/Media/Baja. La prioridad es la combinación de ambos.
Los riesgos marcados con (✔) ya tienen evidencia observada en la ejecución de la fase 1.

| ID | Modo de falla | Prob. | Impacto | Prioridad | Mitigación (prueba) | Verificación |
|---|---|---|---|---|---|---|
| R-01 | Sobreventa: dos reservas confirmadas para la misma habitación, o reserva confirmada sin bloqueo en Inventory | Media | Alto | **Alta** | INT-01, INT-02, INT-06, UI-05 | Exactamente 1×201 bajo concurrencia; la habitación queda `available=false` |
| R-02 | Booking falla sin control o queda colgado cuando Inventory cae o tarda (✔ DEF-02) | Alta | Alto | **Alta** | INT-05, INT-07 (fallo esperado) | 503 controlado; respuesta en tiempo acotado |
| R-03 | Cambio incompatible en Inventory (campo renombrado, tipo, código HTTP, error) | Media | Alto | **Alta** | CON-01…05 + verificación del proveedor en CI | El job del proveedor falla ante el cambio |
| R-04 | Inyección de HTML/JS en el listado de reservas (✔ DEF-01) | Alta | Alto | **Alta** | UI-07 (fallo esperado) | El nombre se muestra como texto |
| R-05 | Validación incompleta o inconsistente: 5xx engañosos o stack trace expuesto (✔ DEF-03, DEF-05, DEF-06) | Alta | Medio | Media | INT-04, INT-08 (fallo esperado), UI-04 | 400 `VALIDATION_ERROR` sin llamar a Inventory |
| R-06 | Habitaciones bloqueadas sin reserva por un endpoint expuesto o falta de compensación (✔ DEF-04, RISK-01) | Media | Medio | Media | Reporte de defecto; recomendación de diseño | Revisión de código documentada |
| R-07 | Latencia o errores bajo carga en la consulta o la reserva | Media | Medio | Media | PERF-01…04 | Thresholds k6 (§5.4) |
| R-08 | Regresión que llega a `main` sin control | Media | Alto | **Alta** | Pipeline con Quality Gate (§8) | PR de demostración bloqueado |

**Racional de prioridad.** R-01 y R-03 afectan directamente la promesa del producto (reservar) y la evolución independiente
de los servicios. R-02 y R-04 tienen probabilidad alta porque ya se observaron. R-07 es media: la app es en memoria y de bajo
volumen, pero el enunciado exige conocer sus límites.

## 5. Enfoque por nivel

La pirámide se adapta a la app: casi no tiene lógica aislable, así que el peso está en **integración y contrato**,
que es donde vive el riesgo. Encima va una capa UI delgada que solo cubre recorridos de usuario.

| Nivel | Qué valida | Qué **no** valida (para no duplicar) | Herramienta |
|---|---|---|---|
| Integración | Comportamiento de Booking al colaborar con un Inventory **real**: efectos laterales, propagación de errores, fallos y concurrencia | La forma exacta de los mensajes (eso es contrato) | Jest + `fetch` contra procesos reales |
| Contrato | Que Booking e Inventory coinciden en método, ruta, request/response, códigos y campos obligatorios | Flujos de negocio completos | Pact JS (consumidor) + verificador de proveedor |
| UI / E2E | Lo que ve y hace el usuario en F1–F3 | Matriz de validaciones del API (ya cubierta en integración) | Playwright (Chromium) |
| Rendimiento | Latencia, errores y throughput de F1 y F2 bajo carga | Corrección funcional profunda (solo `checks` básicos) | k6 |

### 5.1 Integración (≥5 según el enunciado; se planifican 8)

Cada prueba levanta **su propio Inventory y Booking** en puertos libres. Entre ambos se interpone un **proxy espía**
que cuenta y registra las llamadas a Inventory: sirve para afirmar "no se invocó a Inventory" y para simular
caída o lentitud sin tocar el código de la app.

| ID | Escenario | Aserciones principales |
|---|---|---|
| INT-01 | Reserva exitosa (R101) | 201, `status=CONFIRMED`, id `B0001`; espía: 1× availability y 1× reserve; Inventory: R101 `available=false` |
| INT-02 | Habitación no disponible (R103) | 409 `ROOM_UNAVAILABLE`; espía: 0× reserve; `GET /bookings` vacío |
| INT-03 | Habitación inexistente (R999) | 404 `ROOM_NOT_FOUND` propagado; sin reservas |
| INT-04 | Datos inválidos (tabla: nombre vacío o solo espacios, nights 0/31/"2", sin body) | 400 `VALIDATION_ERROR`; espía: **0 llamadas** |
| INT-05 | Inventory caído | 503 `INVENTORY_SERVICE_UNAVAILABLE`; sin reservas |
| INT-06 | Concurrencia: 5 reservas simultáneas de R102 | Exactamente 1×201 y 4×409; 1 reserva en el listado |
| INT-07 | Inventory que no responde (fallo esperado, DEF-02) | Esperado: respuesta en ≤ 3 s. Hoy no ocurre |
| INT-08 | `roomId` vacío (fallo esperado, DEF-03) | Esperado: 400. Hoy devuelve 503 |

### 5.2 Contrato (≥5 según el enunciado; se implementan 6 interacciones + verificación del proveedor)

**Modelo consumer-driven con Pact.** Las pruebas del consumidor ejercitan el **cliente HTTP real de Booking**
contra el mock de Pact y generan `pacts/BookingAPI-InventoryAPI.json`. La verificación del proveedor reproduce cada
interacción contra un Inventory real, usando *provider states* para preparar los datos (por ejemplo, "R101 disponible"
o "R103 no disponible"). Se usan matchers por tipo (`like`, `boolean`, `iso8601DateTime`) para no acoplar el contrato a valores concretos.

| ID | Interacción | Estado del proveedor | Respuesta esperada |
|---|---|---|---|
| CON-01 | `GET /rooms/R101/availability` | R101 existe y está disponible | 200 `{roomId:string, available:boolean, checkedAt:ISO-8601}` |
| CON-02 | `GET /rooms/R999/availability` | R999 no existe | 404 `{error:{code:"ROOM_NOT_FOUND", message:string}}` |
| CON-03 | `POST /rooms/R102/reserve` | R102 ya fue bloqueada por otro cliente (carrera entre consulta y bloqueo) | 409 `{error:{code:"ROOM_UNAVAILABLE", message:string}}` |
| CON-04 | `POST /rooms/R101/reserve` | R101 disponible | 200 `{roomId:string, reserved:true, status:"HELD"}` |
| CON-05 | `POST /rooms/R999/reserve` | R999 no existe | 404 con la estructura de error estable |
| CON-07 | `GET /rooms/R103/availability` | R103 existe y no está disponible | 200 `available:false` (Booking responde 409 sin bloquear) |

**Diferencia con integración:** el contrato no prueba que la reserva quede registrada en Booking. Prueba que ambos
lados hablan el mismo idioma y permite verificar al proveedor **por separado**, sin levantar Booking.

### 5.3 UI / E2E (≥5 según el enunciado; se implementan 7)

Cada prueba recibe una instancia nueva de los tres servicios mediante un fixture de Playwright, por lo que los datos
parten siempre del estado inicial. Locators por rol, label y texto; sin XPath ni `waitForTimeout`. Las esperas usan las
aserciones auto-reintentables de Playwright (`expect(...).toBeVisible()`, `toHaveText`).

| ID | Escenario |
|---|---|
| UI-01 | Carga: 3 tarjetas de habitación y estado "Servicios operativos" |
| UI-02 | R103 aparece como "No disponible" y no figura como opción en el selector |
| UI-03 | Reserva válida de R101 → mensaje "Reserva B0001 confirmada correctamente." |
| UI-04a | Envío con nombre vacío o 31 noches → validación nativa del navegador; no se hace ningún `POST /bookings` |
| UI-04b | Otro cliente reserva la habitación con la pantalla abierta → mensaje "La habitación no está disponible" |
| UI-05 | Tras reservar R102: la tarjeta pasa a "No disponible", sale del selector y la reserva aparece en el listado |
| UI-07 | Nombre con HTML se muestra como texto (fallo esperado, DEF-01) |

### 5.4 Rendimiento (k6, 4 escenarios)

**Supuestos de carga.** Es un ambiente local o un runner de CI, con un único proceso por servicio y datos en memoria.
Las cifras son de laboratorio y no representan capacidad productiva. Se elige **Spike** en lugar de Soak porque
dura 3–5 min, es reproducible en una laptop y en CI, y una app en memoria sin conexiones a base de datos tiene poco que
mostrar en una degradación acumulativa.

**Limitación de datos.** Solo hay dos habitaciones reservables y no existe un endpoint para liberarlas. Por eso, en el flujo
de reserva las primeras peticiones devuelven 201 y el resto 409 `ROOM_UNAVAILABLE`, una respuesta **funcionalmente
correcta**. El 409 se declara como estado esperado en k6 (`expectedStatuses`) para que `http_req_failed` mida solo
errores reales (5xx, timeouts y 4xx inesperados). Los checks verifican que cada respuesta sea 201 o 409.

| Escenario | Carga | Duración | Propósito |
|---|---|---|---|
| Smoke | 1 VU | 1 min | Que el script y los endpoints funcionen. **Quality Gate en CI** |
| Load | Rampa 0→20 VUs, meseta, bajada | ~6 min | Carga esperada y estabilidad |
| Stress | Escalones 20→40→60 VUs | ~9 min | Encontrar el punto de degradación |
| Spike | 5 VUs → pico de 40 VUs → 5 VUs | ~4 min | Reacción y recuperación ante un pico |

**Thresholds.** Son los valores base del enunciado. Se aplican a Smoke y Load; en Stress y Spike se registran, pero se
admite mayor tolerancia porque su objetivo es encontrar límites.

| Métrica | Umbral | Razón |
|---|---|---|
| `http_req_failed` | < 1% | Valor base del enunciado; con 409 como esperado, cualquier fallo es un error real |
| `http_req_duration{flow:consulta}` p(95) | < 800 ms | Valor base del enunciado para GET |
| `http_req_duration{flow:reserva}` p(95) | < 1500 ms | Valor base del enunciado; la reserva hace 2 saltos a Inventory |
| `checks` | > 99% | Asegura que las respuestas son correctas, no solo rápidas |

Métricas reportadas: `http_req_duration` (p90/p95 por flujo), `http_req_failed`, `http_reqs` y `checks`.
Las consultas y las reservas se etiquetan por separado (`tags.flow`).

### 5.5 Resiliencia y seguridad

No hay una suite aparte, porque no están en la rúbrica. La resiliencia se cubre con INT-05 (caída) e INT-07 (lentitud).
La seguridad se cubre con UI-07 (XSS) y con el reporte de DEF-04 y DEF-05. Las recomendaciones de diseño van en §9:
timeout y reintento con backoff, compensación del bloqueo y escape del HTML.

## 6. Ambientes, datos y aislamiento

| Ambiente | Uso | Detalle |
|---|---|---|
| Local (Windows, Node 24) | Desarrollo y rendimiento | `npm start` o arranque aislado por suite |
| GitHub Actions `ubuntu-latest`, Node 20 | CI | Misma versión mínima que exige el proyecto |

- **Datos:** solo sintéticos. Habitaciones del seed (R101–R103), R999 como inexistente y nombres ficticios. No se usan datos personales reales.
- **Aislamiento y restablecimiento:** cada prueba de integración y de UI arranca sus servicios en **puertos libres** y los detiene al terminar. El estado en memoria se reinicia sin endpoints de reset ni cambios en la app. En contrato, los *provider states* levantan un Inventory nuevo por interacción, porque `reserve` cambia el estado. k6 corre contra una instancia recién arrancada.
- **Dependencias:** Inventory es la única dependencia de Booking. Su caída o lentitud se simulan con el proxy espía, sin modificar la app.

## 7. Criterios

| Tipo | Criterio |
|---|---|
| Entrada | `npm ci` sin errores; los tres servicios responden `/health`; el contrato base (§2.1) está vigente |
| Salida | Todas las suites obligatorias en verde; las pruebas de fallo esperado fallan como se espera; el smoke k6 cumple los thresholds; defectos reportados con severidad; trazabilidad completa |
| Suspensión | Un servicio no arranca o el ambiente impide ejecutar una suite (por ejemplo, puertos o navegador): se detiene esa suite y se registra como `BLOCKED` |
| Reanudación | Corregida la causa del bloqueo, se reejecuta la suite completa, no solo la prueba afectada |

**Severidad de defectos**

| Nivel | Definición | Ejemplo |
|---|---|---|
| Alta | Compromete datos, seguridad o disponibilidad del flujo de reserva | DEF-01 XSS, DEF-02 sin timeout |
| Media | Respuesta incorrecta o engañosa con workaround | DEF-03, DEF-04, DEF-05 |
| Baja | Inconsistencia menor o sin impacto funcional | DEF-06, DEF-07 |

**Política de regresión:** todas las suites funcionales (integración, contrato y UI) corren completas en cada PR y en cada push a `main`.
Load, Stress y Spike corren bajo demanda (`workflow_dispatch`) y antes de cada entrega.

## 8. Quality Gates y métricas

| Gate | Condición de bloqueo | Dónde |
|---|---|---|
| QG-1 Build | `npm ci` falla o `node --check` detecta un error de sintaxis en `src/` | CI |
| QG-2 Integración | Falla alguna prueba (incluido un fallo esperado que de pronto pasa) | CI |
| QG-3 Contrato | Falla el consumidor o la verificación del proveedor | CI |
| QG-4 UI | Falla alguna prueba Playwright | CI |
| QG-5 Rendimiento | El smoke k6 incumple un threshold (k6 sale con código ≠ 0) | CI |
| QG-6 Gate final | Job `quality-gate` que depende de QG-1…5; solo si pasa se habilita el merge o el despliegue | CI |

**Métricas de calidad**

| Métrica | Objetivo |
|---|---|
| Requisitos con prueba y evidencia | 100% de los requisitos del enunciado |
| Riesgos Altos cubiertos por al menos una prueba automatizada | 100% |
| Tasa de éxito de las suites obligatorias en `main` | 100% (los fallos esperados se cuentan aparte) |
| Latencia p95 por flujo y tasa de error (k6) | Según §5.4 |
| Defectos encontrados por severidad | Reportados en el informe final |
| Duración del pipeline de PR | < 10 min, como indicador de feedback rápido |

## 9. Defectos y recomendaciones

Todos se reportan sin corregirse (OQ-01). El detalle y la evidencia están en `assignment-analysis.md` §5.

| Defecto | Severidad | Recomendación |
|---|---|---|
| DEF-01 XSS almacenado | Alta | Construir el DOM con `textContent` o escapar el HTML en `public/app.js` |
| DEF-02 Sin timeout hacia Inventory | Alta | `AbortSignal.timeout()` en `fetch`; reintento con backoff exponencial y jitter solo para la consulta (es idempotente) |
| DEF-03 `roomId` vacío → 503 | Media | Validar `roomId` no vacío y con formato `R\d{3}` |
| DEF-04 `reserve` expuesto en el gateway | Media | No enrutar `POST /api/inventory/rooms/:id/reserve` desde el navegador |
| DEF-05 JSON malformado → HTML con stack | Media | Manejador de errores de Express que devuelva `{error:{code:"INVALID_JSON"}}`; `NODE_ENV=production` |
| DEF-06 Validación UI ≠ API | Baja | Unificar la longitud mínima del nombre |
| DEF-07 `GET /api/inventory` → 404 HTML | Baja | Respuesta JSON 404 coherente o documentar la ruta |
| RISK-01 Sin compensación | Media | Liberar el bloqueo si la reserva no se registra; o hacer `reserve` idempotente con una clave de reserva |

## 10. Estructura y herramientas

| Herramienta | Versión | Justificación |
|---|---|---|
| Jest | 30.x | Runner estándar en Node. Tiene `test.failing` para los fallos esperados y genera reportes JUnit para CI |
| Pact JS | 17.x | Contrato consumer-driven con verificación independiente del proveedor. Ya se usó en el curso (Clase 3) |
| Playwright Test | 1.x | Locators accesibles, auto-wait, fixtures para aislar y reporte HTML con trazas |
| k6 | 2.x | Scripts en JS, thresholds que fallan el proceso (Quality Gate natural) y métricas por tag |
| GitHub Actions | — | Pedido por el enunciado; integra artifacts y checks en los PR |

```
tests/
  support/        # arranque de servicios en puertos libres + proxy espía
  integration/    # INT-01…08
  contract/
    consumer/     # CON-01…05 → genera pacts/
    provider/     # verificación de Inventory contra pacts/
  ui/             # UI-01…07 (Playwright)
performance/      # smoke.js, load.js, stress.js, spike.js
pacts/            # contrato generado (versionado como evidencia)
.github/workflows/ci.yml
```

Los scripts de `package.json` se crean junto con cada suite (`test:integration`, `test:contract`, `test:ui`, `perf:*`),
y el pipeline solo invoca esos scripts.

## 11. Supuestos y preguntas abiertas

- A-01…A-06 de `assignment-analysis.md` §6 siguen vigentes. A-02 (solo reportar) quedó **confirmado** el 10/12/2026.
- OQ-02: ¿bastan los resultados de Load, Stress y Spike en local como evidencia? Se propone ejecutarlos en local y dejar un workflow manual para reproducirlos en CI.
- OQ-03: la evidencia de una ejecución fallida será un PR de demostración que rompe un contrato y queda bloqueado por QG-3/QG-6. Ese PR no se mergea.
