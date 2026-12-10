# Reserva360 — Estrategia integral de aseguramiento de calidad

[![CI · Quality Gates](https://github.com/fransaav/reserva360-proyecto-final/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/fransaav/reserva360-proyecto-final/actions/workflows/ci.yml)

Proyecto final del módulo **QA Automation y Estrategias de Testing Modernas** (MDEIS-V3E1-07, UAGRM).
Autor: Franco Antonio Saavedra Peña.

Reserva360 es una aplicación académica de reservas hoteleras: una UI con gateway y dos APIs REST con datos en memoria.
Este repositorio contiene la **aplicación base sin modificar** y todo lo construido para evaluar su calidad:
estrategia, pruebas de integración, contrato, UI y rendimiento, y un pipeline CI/CD con Quality Gates.

## Resumen

| Nivel | Herramienta | Pruebas | Resultado |
|---|---|---|---|
| Integración Booking ↔ Inventory | Jest + servicios reales + proxy espía | 16 (6 escenarios, 8 variantes de validación y 3 defectos con fallo esperado) | ✅ 16/16 |
| Contrato consumidor/proveedor | Pact JS | 6 interacciones verificadas contra Inventory | ✅ |
| UI / E2E | Playwright (Chromium) | 7 (incluye 1 defecto con fallo esperado) | ✅ 7/7, estable en 3 repeticiones |
| Rendimiento | k6 | Smoke, Load, Stress y Spike | ✅ todos los thresholds, 0% de errores |
| CI/CD | GitHub Actions | 6 Quality Gates | ✅ en `main` · ❌ bloqueado en el PR de demo #1 (esperado) |

**Defectos encontrados (reportados, no corregidos):** XSS almacenado en la UI, sin timeout hacia Inventory, `roomId` vacío
que devuelve 503, endpoint de bloqueo expuesto en el gateway, JSON malformado que devuelve HTML con stack trace y dos menores.
Ver [qa-deliverables/FINAL-REPORT.md](qa-deliverables/FINAL-REPORT.md).

## Arquitectura

```
 Navegador ──► UI + Gateway :3000 ──┬──► Inventory API :4001
                                    └──► Booking API   :4002 ──► Inventory API
```

| Servicio | Endpoints principales |
|---|---|
| Inventory API | `GET /rooms`, `GET /rooms/:id`, `GET /rooms/:id/availability`, `POST /rooms/:id/reserve` |
| Booking API | `GET /bookings`, `POST /bookings` (`{customerName, roomId, nights}`) |
| Gateway | `/api/inventory/*`, `/api/bookings/*`, `GET /api/health` |

Datos iniciales: R101 y R102 disponibles, R103 no disponible. Se reinician al reiniciar los procesos.
El detalle de los contratos y los errores está en [assignment-analysis.md](qa-deliverables/00-intake/assignment-analysis.md#3-inventario-de-apis-contrato-base-compartido).

## Requisitos

- Node.js **20 o superior** y npm
- Para la UI: Chromium de Playwright (`npx playwright install chromium`)
- Para el rendimiento: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) en el `PATH`

## Ejecutar la aplicación

```bash
npm ci
npm start            # http://localhost:3000
```

## Ejecutar las pruebas

Cada suite **levanta y detiene sus propios servicios** en puertos libres: no hace falta tener `npm start` corriendo
y siempre parten de los datos iniciales.

| Comando | Qué hace | Duración aprox. |
|---|---|---|
| `npm run validate` | Revisa la sintaxis de `src/` y `public/app.js` | < 1 s |
| `npm run test:integration` | Integración Booking ↔ Inventory | ~13 s |
| `npm run test:contract` | Consumidor (genera `pacts/`) y verificación del proveedor | ~6 s |
| `npm run test:ui` | Recorridos UI con Playwright (reporte en `playwright-report/`) | ~15 s |
| `npm run perf:smoke` | k6 smoke, 1 VU / 1 min, con thresholds | 1 min |
| `npm run perf:load` / `perf:stress` / `perf:spike` | Escenarios de carga | 6 / 9 / 4 min |
| `npm run perf:all` | Los cuatro escenarios en secuencia | ~21 min |

Reportes generados (no versionados): `reports/junit/` (JUnit), `playwright-report/` y `reports/performance/` (salida y resumen de k6).
Para guardar resultados de k6 como evidencia: `PERF_OUT=qa-deliverables/05-performance/resultados node performance/run.js smoke load stress spike`.

**Pruebas de "fallo esperado".** INT-07, INT-08, INT-09 (Jest `test.failing`) y UI-07 (Playwright `test.fail`) describen el comportamiento
correcto ante defectos conocidos. "Pasan" mientras el defecto existe. Si alguien lo corrige, fallan y avisan que hay que convertirlas en pruebas normales.

## Pipeline CI/CD

`.github/workflows/ci.yml` se ejecuta en los PR hacia `main`, en cada push a `main` y bajo demanda:

```
QG-1 Build ──► QG-2 Integración ┐
          ├──► QG-3 Contratos   ├──► QG-6 Quality Gate ──► (bajo demanda) Load/Stress/Spike
          ├──► QG-4 UI          │
          └──► QG-5 Smoke k6    ┘
```

- Ejecución exitosa: [run 48653364264](https://github.com/fransaav/reserva360-proyecto-final/actions/runs/48653364264)
- Ejecución bloqueada por un cambio incompatible del contrato: [PR #1](https://github.com/fransaav/reserva360-proyecto-final/pull/1) · [run 48655538718](https://github.com/fransaav/reserva360-proyecto-final/actions/runs/48655538718)

Detalle en [qa-deliverables/06-cicd/pipeline.md](qa-deliverables/06-cicd/pipeline.md).

## Estructura

```
src/, public/                 Aplicación base (sin modificar)
tests/support/                Arranque aislado de servicios y proxy espía
tests/integration/            INT-01…09
tests/contract/consumer/      Pact: Booking real contra el mock → pacts/
tests/contract/provider/      Verificación de Inventory real contra el pact
tests/ui/                     Playwright: fixtures, Page Object y recorridos UI-01…07
performance/                  k6: smoke, load, stress, spike y runner
pacts/                        Contrato BookingAPI → InventoryAPI
.github/workflows/ci.yml      Pipeline con Quality Gates
.github/skills/               Agent Skills de QA usadas para orquestar el trabajo (Clase 7)
qa-deliverables/
  00-intake/                  Análisis del enunciado y matriz de trazabilidad
  01-strategy/                Test Strategy
  02-integration/ … 06-cicd/  Plan, resultados y evidencias por nivel
  FINAL-REPORT.md             Revisión independiente y estado final
docs/enunciado-proyecto-final.md
```

## Notas

- La aplicación usa almacenamiento en memoria con fines didácticos. No usarla con datos reales ni contra producción.
- Las pruebas de rendimiento solo deben ejecutarse contra la instancia local o efímera que levanta el runner.
