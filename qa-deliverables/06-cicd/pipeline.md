# Pipeline CI/CD — GitHub Actions con Quality Gates

> Enunciado §5.6 · Workflow: `.github/workflows/ci.yml` ("CI · Quality Gates")
> Evidencias observadas en GitHub el 10/12/2026: **una ejecución exitosa en `main`** y **una ejecución fallida en un PR, bloqueada por el Quality Gate**.

## Disparadores

| Evento | Qué corre |
|---|---|
| `pull_request` hacia `main` | QG-1 … QG-6 (incluye el smoke k6) |
| `push` a `main` | QG-1 … QG-6 |
| `workflow_dispatch` | QG-1 … QG-6 y, con `full_performance = true`, también Load, Stress y Spike (~20 min), solo si el Quality Gate pasó |

`concurrency` cancela las ejecuciones viejas de la misma rama. Los permisos son de solo lectura (`contents: read`).
**No se necesitan secretos ni variables del repositorio.**

## Etapas

```
                       ┌──► QG-2 Integración ───────────┐
                       ├──► QG-3 Contratos (cons.+prov.) ┤
 QG-1 Build/validación ┼──► QG-4 UI (Playwright) ────────┼──► QG-6 Quality Gate ──► (bajo demanda) Rendimiento completo
                       └──► QG-5 Smoke k6 ───────────────┘
```

| Gate | Job | Comandos (scripts reales de `package.json`) | Bloquea si… | Artifact |
|---|---|---|---|---|
| QG-1 | Build y validación | `npm ci`, `npm run validate`, `npm start` + health check de los 3 servicios | Falla la instalación o la sintaxis, o un servicio no arranca | — |
| QG-2 | Integración | `npm run test:integration` | Falla una prueba, o un fallo esperado deja de fallar | `reporte-integracion` (JUnit) |
| QG-3 | Contratos | `npm run test:contract:consumer`, luego `npm run test:contract:provider` | El consumidor o la verificación del proveedor fallan | `contratos-pact` (pact + JUnit) |
| QG-4 | UI | `npx playwright install --with-deps chromium`, `npm run test:ui` | Falla un recorrido UI | `reporte-playwright` (HTML, trazas, JUnit) |
| QG-5 | Rendimiento smoke | `grafana/setup-k6-action`, `npm run perf:smoke` | k6 incumple un threshold (exit ≠ 0) | `resultados-k6-smoke` |
| QG-6 | Quality Gate | Evalúa `needs.*.result` y escribe una tabla en el resumen del run | Algún gate terminó `failure`, `cancelled` o `skipped` | Resumen del run |

**Decisiones de diseño**
- **Jobs en paralelo sin estado compartido:** cada suite levanta sus servicios en puertos libres, así que QG-2 a QG-5 corren a la vez después de QG-1.
- **Contrato en el mismo pipeline:** el proveedor se verifica contra el pact recién generado por el consumidor en ese mismo run.
  Un cambio en Inventory que rompa a Booking falla antes del merge, sin depender de un Pact Broker.
- **Rendimiento escalonado:** solo el smoke (1 min) bloquea los PR. Load, Stress y Spike son lentos y quedan bajo demanda, como recomienda el enunciado.
- **Node 20:** es la versión mínima declarada en `engines` (en local se usa Node 24).
- **Sin despliegue:** CI-09 es opcional y no se implementó. Si se agregara, iría como un job con `needs: quality-gate` y un environment con aprobación manual.

## Evidencia 1 — Ejecución exitosa (`main`)

- Run: https://github.com/fransaav/reserva360-proyecto-final/actions/runs/48653364264
- Evento `push`, commit `884111d` (`ci: pipeline de GitHub Actions con Quality Gates`). **Conclusión: success.**

| Job | Resultado | Duración |
|---|---|---|
| QG-1 · Build y validación | success | 27 s |
| QG-2 · Pruebas de integración | success | 24 s |
| QG-3 · Contratos (consumidor + proveedor) | success | 24 s |
| QG-4 · Pruebas UI (Playwright) | success | 47 s |
| QG-5 · Rendimiento smoke (k6) | success | 79 s |
| QG-6 · Quality Gate | success | 3 s |
| Rendimiento completo (bajo demanda) | skipped (no aplica a `push`) | — |

Artifacts publicados: `contratos-pact`, `reporte-playwright`, `reporte-integracion` y `resultados-k6-smoke`.

## Evidencia 2 — Ejecución fallida y bloqueada (PR de demostración)

- PR: https://github.com/fransaav/reserva360-proyecto-final/pull/1, titulado **[DEMO - NO MERGEAR]**. Rama `demo/contrato-roto`, commit `c5b6960`.
- Cambio: `src/inventory.js` devuelve `checkedAt: Date.now()` (epoch en ms) en lugar de ISO-8601. Es un cambio **incompatible** del proveedor.
- Run: https://github.com/fransaav/reserva360-proyecto-final/actions/runs/48655538718. **Conclusión: failure.**

| Job | Resultado |
|---|---|
| QG-1 · Build y validación | success |
| QG-2 · Pruebas de integración | success |
| **QG-3 · Contratos** | **failure** |
| QG-4 · Pruebas UI | success |
| QG-5 · Rendimiento smoke | success |
| **QG-6 · Quality Gate** | **failure** (entrega bloqueada) |

Extracto del log de QG-3:

```
Tests:       4 passed, 4 total                       ← consumidor (Booking no cambió)
  $.checkedAt -> Expected '1796939371724' to match '^\d{4}-[01]\d-[0-3]\dT…'
  $.checkedAt -> Expected '1796939372221' to match '^\d{4}-[01]\d-[0-3]\dT…'
  $.checkedAt -> Expected '1796939372342' to match '^\d{4}-[01]\d-[0-3]\dT…'
There were 3 pact failures
FAIL contract-provider tests/contract/provider/inventory.provider.test.js
Tests:       1 failed, 1 total
```

**Lectura técnica.** Integración, UI y smoke **pasaron**: Booking no usa `checkedAt` y el flujo sigue funcionando. Solo el contrato lo
detectó, porque `checkedAt` es parte de la interfaz acordada entre los servicios. Es justamente la brecha que cubre el contract testing (§5.2 de la estrategia).
El PR queda abierto como evidencia y **no se mergea**.

## Pendiente que requiere acción humana

- **Branch protection en `main`:** que el check `QG-6 · Quality Gate` sea obligatorio para mergear. Es una configuración del repositorio
  (Settings → Branches). No se aplicó automáticamente. Hoy el gate marca el PR en rojo, pero GitHub permitiría mergearlo igual.
- Cerrar el PR #1 sin mergear cuando ya no haga falta como evidencia.
