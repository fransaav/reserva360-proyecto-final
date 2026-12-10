# Reserva360 — Informe final y revisión independiente

> Fase 6 de `qa-project-orchestrator` y revisión de `qa-deliverables-review`. Fecha: 10/12/2026.
> Repositorio: https://github.com/fransaav/reserva360-proyecto-final
> **Estado general: LISTO CON BRECHAS MENORES** (READY WITH GAPS). Todos los requisitos obligatorios del enunciado
> tienen un artefacto y evidencia real. Las brechas abiertas son opcionales o requieren aprobación humana (§6).

## 1. Resumen ejecutivo

Se diseñó y ejecutó una estrategia de calidad basada en riesgos para Reserva360 **sin modificar la aplicación**:

- **Integración (16 pruebas):** con servicios reales y un proxy espía. Cubren éxito, rechazo funcional, inexistente, validación
  sin invocar al proveedor, caída del proveedor y concurrencia (5 intentos simultáneos → 1 sola reserva).
- **Contrato (6 interacciones Pact):** el consumidor es el proceso real de Booking. Inventory se verifica de forma independiente.
- **UI (7 recorridos Playwright):** cada uno con una instancia aislada de la app, estables en 3 repeticiones.
- **Rendimiento (4 escenarios k6):** todos los thresholds cumplidos con 0% de errores. Con 60 VUs no se alcanzó el punto de degradación.
- **CI/CD (6 Quality Gates):** run verde en `main`. Un PR con un cambio incompatible del proveedor quedó **bloqueado** por el
  contrato, mientras integración, UI y smoke pasaban. Es la evidencia del valor del contract testing.
- **7 defectos reales encontrados** (2 de severidad alta). Se reportan sin corregir, por decisión del proyecto. 4 de ellos
  quedan cubiertos por pruebas de "fallo esperado".

## 2. Cobertura de requisitos

| Requisito del enunciado | Mínimo | Entregado | Evidencia | Estado |
|---|---|---|---|---|
| 5.1 Test Strategy | 7 secciones, ≥5 riesgos | 7 secciones y 8 riesgos priorizados | `01-strategy/test-strategy.md` | ✅ |
| 5.2 Integración | ≥5 comportamientos distintos | 6 comportamientos + 8 variantes de validación + 3 fallos esperados (16 pruebas) | `02-integration/integration-test-plan.md`, CI QG-2 | ✅ |
| 5.2 Concurrencia (valorada) | Opcional | INT-06 | idem | ✅ |
| 5.3 Contrato | ≥5 | 6 interacciones (CON-01…05 y CON-07) con verificación del proveedor | `03-contract/contract-map.md`, `pacts/` | ✅ |
| 5.3 Contratos en el pipeline | Sí | QG-3; PR #1 bloqueado | `06-cicd/pipeline.md` | ✅ |
| 5.4 UI | ≥5 | 7 (UI-01…05 con 04a/04b, y UI-07) | `04-ui-e2e/ui-journeys.md`, CI QG-4 | ✅ |
| 5.5 k6 | 4 escenarios, thresholds, métricas, informe | Smoke, Load, Stress y Spike; métricas por flujo; análisis | `05-performance/resultados.md` y `resultados/` | ✅ |
| 5.6 CI/CD | PR y push a main; integración, contrato, UI, gate con smoke; artifacts | Todo lo requerido | Runs 48653364264 / 48655538718 | ✅ |
| 5.6 Despliegue de demo | Opcional | No implementado | — | ➖ |
| 6 Evidencia exitosa y fallida | Sí | 1 run verde y 1 PR bloqueado | `06-cicd/pipeline.md` | ✅ |
| 6 README | Sí | Instalación, comandos verificados y estructura | `README.md` | ✅ |
| 6 Presentación | Sí | Presentación técnica | Entregable aparte (pptx/pdf) | ✅ |
| 7 Trazabilidad y aserciones | Sí | Matriz requisito → riesgo → prueba → evidencia. Ninguna prueba sin aserciones | `00-intake/traceability-matrix.md` | ✅ |

## 3. Comandos ejecutados en la revisión (10/12/2026, Windows 11, Node 24.1.0)

| Comando | Resultado |
|---|---|
| `npm run validate` | **PASS** |
| `npm run test:integration` | **PASS**: 16/16 (3 son fallos esperados que confirman DEF-02, DEF-03 y DEF-05) |
| `npm run test:contract` | **PASS**: consumidor 4/4; proveedor 6/6 interacciones |
| `npm run test:ui` | **PASS**: 7/7 (UI-07 es un fallo esperado que confirma DEF-01); `--repeat-each=3` → 21/21 |
| `node performance/run.js smoke load stress spike` | **PASS**: los 4 escenarios cumplen los thresholds |
| GitHub Actions en `main` (commit `884111d`) | **PASS**: 6/6 gates |
| GitHub Actions en el PR #1 (commit `c5b6960`) | **FAIL esperado**: QG-3 y QG-6 en rojo |

**Mutaciones** para comprobar que las pruebas detectan errores (aplicadas en local y revertidas con git):

| Cambio | Detectado por |
|---|---|
| `checkedAt` pasa a epoch | Contrato (3 interacciones) |
| `ROOM_UNAVAILABLE` → `UNAVAILABLE` | Contrato (CON-03). **No se detectaba en la primera versión; se corrigió** |
| Booking no comprueba la disponibilidad | Integración (INT-02) |
| El selector UI muestra habitaciones no disponibles | UI (UI-02 y UI-05) |

## 4. Defectos de la aplicación

| ID | Severidad | Defecto | Evidencia automatizada | Recomendación |
|---|---|---|---|---|
| DEF-01 | Alta | XSS almacenado: `customerName` se inserta con `innerHTML` (`public/app.js`) | UI-07 | Usar `textContent` o escapar el HTML |
| DEF-02 | Alta | Sin timeout hacia Inventory: Booking queda colgado | INT-07 | `AbortSignal.timeout()` y reintento con backoff en la consulta |
| DEF-03 | Media | `roomId: ""` → 503 en vez de 400 | INT-08 | Validar `roomId` no vacío y su formato |
| DEF-04 | Media | El gateway expone `POST /api/inventory/rooms/:id/reserve`: se puede bloquear sin reservar | Manual (fase 1) | No enrutar ese endpoint desde el navegador |
| DEF-05 | Media | JSON malformado → 400 en HTML con stack trace | INT-09 | Manejador de errores JSON; `NODE_ENV=production` |
| DEF-06 | Baja | La UI exige un nombre de ≥2 caracteres y el API acepta 1 | Documentado | Unificar la regla |
| DEF-07 | Baja | `GET /api/inventory` → 404 en HTML | Manual | Respuesta JSON coherente |
| RISK-01 | Media | Sin compensación si la reserva falla después del bloqueo | Análisis de código | Liberar el bloqueo o hacer `reserve` idempotente |

## 5. Hallazgos de la revisión independiente

| # | Severidad | Hallazgo | Evidencia / referencia | Acción |
|---|---|---|---|---|
| R-1 | Media | `main` no tiene branch protection: el Quality Gate pinta el PR en rojo, pero GitHub permitiría mergearlo | Settings del repo | **Aprobación humana:** hacer obligatorio el check `QG-6 · Quality Gate` |
| R-2 | Baja | Stress no encontró el punto de degradación (60 VUs, 230 req/s y latencia plana). El enunciado pide identificarlo | `05-performance/resultados.md` §Análisis 3 | Se reporta como "límite no alcanzado"; la recomendación es una prueba de breakpoint con `ramping-arrival-rate` |
| R-3 | Baja | En el flujo de reserva de k6, solo 2 peticiones por escenario recorren el camino completo; el resto es 409 por los datos de la app | idem §Limitaciones | Declarado; se necesita sembrar más habitaciones o poder liberarlas |
| R-4 | Baja | Load, Stress y Spike se ejecutaron en local, no en CI. El workflow los soporta bajo demanda, pero no se corrieron ahí | `ci.yml`, job `performance-full` | Opcional (OQ-02) |
| R-5 | Baja | DEF-04 y DEF-07 no tienen prueba automatizada | §4 | Opcional |
| R-6 | Baja | Fuera de CI, los reportes JUnit del consumidor y del proveedor de contrato usan el mismo archivo y el segundo pisa al primero | `package.json` → `jest.reporters` | En CI se separan por la variable `JEST_JUNIT_OUTPUT_NAME`; en local no afecta el resultado |
| R-7 | Info | Resiliencia sin suite propia (no está en la rúbrica). Se cubren caída y lentitud del proveedor en INT-05 e INT-07 | `test-strategy.md` §5.5 | Decisión A-05 |

No se encontraron credenciales, datos personales reales, métricas inventadas, `test.only`, XPath ni `waitForTimeout`.
Las salidas de k6 se guardaron con rutas relativas.

## 6. Pendientes que requieren aprobación humana

1. Activar branch protection en `main` con `QG-6 · Quality Gate` como check obligatorio (R-1).
2. Cerrar el PR #1 sin mergear cuando ya no haga falta como evidencia.
3. Decidir si se corrigen los defectos DEF-01 a DEF-05. El proyecto solo los reporta. Si se corrigen, las pruebas de fallo esperado
   empezarán a fallar y habrá que convertirlas en pruebas normales.
4. Confirmar que los umbrales de rendimiento del enunciado (800 / 1500 ms y < 1% de errores) son aceptables como objetivo de negocio.

## 7. Cómo reproducir cada nivel

Ver el [README](../README.md#ejecutar-las-pruebas). Cada suite arranca sus servicios aislados. La única herramienta externa es k6, para rendimiento.

## 8. Uso de IA en el proyecto

El trabajo se organizó con las Agent Skills de QA de la Clase 7 (`.github/skills/`). Primero vino un diagnóstico del orquestador;
después, los especialistas de estrategia, integración, contrato, UI, rendimiento y CI/CD; al final, esta revisión independiente.
Cada resultado se verificó ejecutándolo. Ninguna prueba se marcó como aprobada sin haberse ejecutado, y la revisión encontró y
corrigió una debilidad real del contrato (la mutación de `error.code` no se detectaba).

### Checklist de revisión humana
- [ ] Revisar los defectos DEF-01…07 y su severidad.
- [ ] Activar la branch protection (R-1).
- [ ] Validar la interpretación de la limitación de datos en k6 (409 como resultado esperado).
- [ ] Cerrar el PR #1 de demostración.
