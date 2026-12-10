# Reserva360 — Matriz de trazabilidad

> Relaciona cada requisito del enunciado con su riesgo, nivel de prueba, especialista, artefacto y evidencia.
> Los IDs de requisito vienen de `assignment-analysis.md`. Los riesgos R-xx se detallarán en la Test Strategy.
> Estados: `PLANNED`, `IN PROGRESS`, `DONE` (documento entregado), `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`. Integración, contrato, UI, rendimiento y CI/CD: rutas definitivas, ejecutadas el 10/12/2026. El resto son propuestas.

## Riesgos iniciales

| ID | Riesgo | Impacto en el negocio | Prob. | Impacto | Prioridad |
|---|---|---|---|---|---|
| R-01 | Doble reserva o sobreventa de una habitación | Huésped sin habitación; pérdida de confianza | Media | Alto | **Alta** |
| R-02 | Booking queda colgado o falla sin control cuando Inventory falla o tarda (DEF-02) | Reservas perdidas; hilos o conexiones agotados | Alta | Alto | **Alta** |
| R-03 | Cambio incompatible en la API de Inventory (campos, códigos, errores) | Booking roto en producción tras un deploy independiente | Media | Alto | **Alta** |
| R-04 | Inyección de HTML/JS en el listado de reservas (DEF-01) | Robo de sesión o datos de otros usuarios | Alta | Alto | **Alta** |
| R-05 | Validación incompleta o inconsistente (DEF-03, DEF-05, DEF-06) | Errores 5xx engañosos, fuga de stack trace, mala experiencia | Alta | Medio | Media |
| R-06 | Habitaciones bloqueadas sin reserva (DEF-04, RISK-01) | Inventario perdido; ventas no realizadas | Media | Medio | Media |
| R-07 | Degradación de latencia o errores bajo carga | Abandono del flujo de reserva | Media | Medio | Media |
| R-08 | Regresiones que llegan a `main` sin control | Defectos visibles en la demo o en producción | Media | Alto | **Alta** |

## Matriz requisito → prueba

| Req. | Riesgo | Nivel | Especialista | Artefacto (propuesto) | Evidencia de aceptación | Depende de | Estado |
|---|---|---|---|---|---|---|---|
| STR-01…07 | Todos | Documento | `qa-test-strategy` | `qa-deliverables/01-strategy/test-strategy.md` | Documento con las 7 secciones obligatorias y 8 riesgos (§4, §5, §6, §7, §8, §10) | Análisis | DONE |
| INT-01 | R-01 | Integración | `qa-integration-testing` | `tests/integration/booking-inventory.test.js` | 201 `CONFIRMED`; Inventory recibe availability + reserve; la habitación queda `available=false` | Helper de servicios aislados | PASS |
| INT-02 | R-01 | Integración | `qa-integration-testing` | idem | 409 `ROOM_UNAVAILABLE`; no se crea la reserva; no se llama a `reserve` | idem | PASS |
| INT-03 | R-05 | Integración | `qa-integration-testing` | idem | 404 `ROOM_NOT_FOUND` propagado; `GET /bookings` sin cambios | idem | PASS |
| INT-04 | R-05 | Integración | `qa-integration-testing` | idem + proxy espía | 400 `VALIDATION_ERROR`; **0 llamadas** a Inventory (casos: nights 0/31/"2", nombre vacío) | Proxy espía | PASS |
| INT-05 | R-02 | Integración | `qa-integration-testing` | idem | Inventory detenido → 503 `INVENTORY_SERVICE_UNAVAILABLE`; ninguna reserva creada | idem | PASS |
| INT-06 | R-01 | Integración | `qa-integration-testing` | idem | N reservas concurrentes → exactamente 1×201; 1 reserva en el listado | idem | PASS |
| INT-07 (extra) | R-02 | Integración / resiliencia | `qa-integration-testing` | idem | Inventory que no responde → Booking responde en un tiempo acotado. **Falla hoy (DEF-02)**: se marca como fallo esperado | idem | PASS (fallo esperado) |
| INT-08 (extra) | R-05 | Integración | `qa-integration-testing` | idem | `roomId:""` → 400. **Falla hoy (DEF-03)**: fallo esperado | idem | PASS (fallo esperado) |
| INT-09 (extra) | R-05 | Integración | `qa-integration-testing` | idem | JSON malformado → 400 JSON con `error.code`. **Falla hoy (DEF-05)**: fallo esperado | idem | PASS (fallo esperado) |
| CON-01 | R-03 | Contrato | `qa-contract-testing` | `tests/contract/consumer/*.pact.test.js` | Interacción Pact `GET /rooms/R101/availability` 200 `{roomId, available:boolean, checkedAt}` verificada contra el proveedor | Pact JS | PASS |
| CON-02 | R-03 | Contrato | `qa-contract-testing` | idem | `GET /rooms/R999/availability` 404 `{error:{code:"ROOM_NOT_FOUND", message}}` | idem | PASS |
| CON-03 | R-03 | Contrato | `qa-contract-testing` | idem | `POST /rooms/R102/reserve` 409 `ROOM_UNAVAILABLE` (estado: R102 ya bloqueada por otro cliente) | Provider states | PASS |
| CON-04 | R-03 | Contrato | `qa-contract-testing` | idem | `POST /rooms/R101/reserve` 200 `{roomId, reserved:true, status:"HELD"}` | Provider states | PASS |
| CON-05 | R-03 | Contrato | `qa-contract-testing` | idem | `POST /rooms/R999/reserve` 404 con estructura de error estable (`code` y `message` string) | idem | PASS |
| CON-07 (extra) | R-03 | Contrato | `qa-contract-testing` | idem | `GET /rooms/R103/availability` 200 `available:false`; Booking no intenta bloquear | idem | PASS |
| CON-06 | R-03, R-08 | Contrato + CI | `qa-contract-testing` + `qa-cicd-pipeline` | `tests/contract/provider/*.test.js`, `pacts/` y job de CI | Contratos en QG-3. PR #1 (checkedAt como epoch) bloqueado: 3 pact failures | CON-01…05 | PASS |
| UI-01 | R-07 | UI | `qa-ui-e2e-playwright` | `tests/ui/reserva.spec.js` | 3 tarjetas visibles; estado "Servicios operativos" | App aislada por prueba | PASS |
| UI-02 | R-01 | UI | `qa-ui-e2e-playwright` | idem | R103 marcada "No disponible" y ausente del `<select>` | idem | PASS |
| UI-03 | R-01 | UI | `qa-ui-e2e-playwright` | idem | Mensaje "Reserva B0001 confirmada correctamente." | idem | PASS |
| UI-04 | R-05 | UI | `qa-ui-e2e-playwright` | idem | UI-04a: validación nativa (nombre vacío, 31 noches) y sin `POST`. UI-04b: rechazo del servidor con el mensaje "La habitación no está disponible" | idem | PASS |
| UI-05 | R-01 | UI | `qa-ui-e2e-playwright` | idem | Tras reservar, la habitación pasa a "No disponible", sale del `<select>` y aparece en "Reservas registradas" | idem | PASS |
| UI-06 | R-08 | UI | `qa-ui-e2e-playwright` | idem | Locators por rol/label/texto, sin XPath ni `waitForTimeout` (revisión de código) | — | PASS |
| UI-07 (extra) | R-04 | UI / seguridad | `qa-ui-e2e-playwright` | idem | El nombre con HTML se muestra como texto. **Falla hoy (DEF-01)**: fallo esperado | idem | PASS (fallo esperado) |
| PERF-01 | R-07 | Rendimiento | `qa-performance-k6` | `performance/smoke.js` | 1 VU / 1 min: p95 consulta 5,5 ms, reserva 10,1 ms, 0% errores. En CI será el Quality Gate | k6 | PASS |
| PERF-02 | R-07 | Rendimiento | `qa-performance-k6` | `performance/load.js` | 0→20 VUs, 6 min, 11.900 req: p95 consulta 3,3 ms, reserva 6,2 ms, 0% errores | k6 | PASS |
| PERF-03 | R-07 | Rendimiento | `qa-performance-k6` | `performance/stress.js` | 20→40→60 VUs, 9 min, 230 req/s: sin degradación (p95 3,1 / 5,2 ms). El punto de degradación está por encima de 60 VUs | k6 | PASS (límite no alcanzado) |
| PERF-04 | R-07 | Rendimiento | `qa-performance-k6` | `performance/spike.js` | 5→40→5 VUs: sin errores; recuperación inmediata (p99 de reserva 11,8 ms) | k6 | PASS |
| PERF-05…07 | R-07 | Rendimiento | `qa-performance-k6` | `qa-deliverables/05-performance/resultados.md` + resúmenes JSON | `qa-deliverables/05-performance/resultados.md`: métricas por flujo, análisis, cuellos de botella y recomendaciones | PERF-01…04 | PASS |
| CI-01…03 | R-08 | CI/CD | `qa-cicd-pipeline` | `.github/workflows/ci.yml` | Run 48653364264 (push a main) y run 48655538718 (PR); `npm ci` y `validate` | Scripts reales | PASS |
| CI-04…06 | R-08 | CI/CD | `qa-cicd-pipeline` | idem | Jobs QG-2, QG-3 y QG-4 en paralelo tras QG-1 | Suites | PASS |
| CI-07 | R-08 | CI/CD | `qa-cicd-pipeline` | idem | QG-6 depende de QG-1…5; falló en el PR #1 al fallar QG-3 | PERF-01 | PASS |
| CI-08 | R-08 | CI/CD | `qa-cicd-pipeline` | idem | Artifacts: reporte-integracion, contratos-pact, reporte-playwright, resultados-k6-smoke | — | PASS |
| CI-09 | — | CI/CD | `qa-cicd-pipeline` | — | Opcional; fuera de alcance por ahora (A-06) | — | NOT RUN |
| DOC-01 | — | Entrega | Orquestador | Repo `fransaav/reserva360-proyecto-final` | Repo público con todo el código | — | PASS |
| DOC-02 | — | Entrega | Orquestador | `README.md` | Comandos verificados para cada suite | Suites | PASS |
| DOC-03 | R-08 | Entrega | `qa-cicd-pipeline` | Runs de GitHub Actions | Run exitoso 48653364264 y run fallido 48655538718 (PR #1) | CI | PASS |
| DOC-04 | — | Entrega | Orquestador | Presentación | Diapositivas con arquitectura, estrategia, resultados y defectos | Todo | PASS (entregable aparte) |
| DOC-05 | Todos | Revisión | `qa-deliverables-review` | `qa-deliverables/FINAL-REPORT.md` | Cada requisito con su artefacto y evidencia real | Todo | PASS |

## Defectos → prueba que los evidencia

| Defecto | Prueba | Tratamiento propuesto |
|---|---|---|
| DEF-01 XSS almacenado | UI-07 | Fallo esperado + reporte de defecto (decisión OQ-01: solo reportar) |
| DEF-02 Sin timeout | INT-07 | Fallo esperado + reporte |
| DEF-03 `roomId` vacío → 503 | INT-08 | Fallo esperado + reporte |
| DEF-04 Reserve expuesto en el gateway | Análisis en la estrategia (riesgo R-06) | Reporte |
| DEF-05 JSON malformado → HTML con stack | INT-09 | Fallo esperado + reporte |
| DEF-06 Validación UI ≠ API | Documentado en la estrategia | Reporte |
| DEF-07 `GET /api/inventory` → 404 HTML | Documentado | Reporte (baja) |
