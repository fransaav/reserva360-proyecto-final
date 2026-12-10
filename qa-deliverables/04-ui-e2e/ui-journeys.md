# Pruebas UI / E2E — Playwright

> Enunciado §5.4 · Archivos: `tests/ui/reserva.spec.js`, `tests/ui/reserva.page.js`, `tests/ui/fixtures.js`, `playwright.config.js`
> Comando: `npm run test:ui` (headless, Chromium) · Ejecutado el 10/12/2026 con Playwright 1.66.0.
> Resultado: **7/7 PASS** en 13,6 s (6 pruebas normales + 1 fallo esperado). Con `--repeat-each=3`: **21/21 PASS**, sin pruebas inestables.

## Montaje

- **Aislamiento:** el fixture `stack` levanta UI + gateway, Booking e Inventory **reales** en puertos libres para cada prueba,
  y `baseURL` apunta a esa instancia. Cada prueba parte de los datos iniciales y las pruebas corren en paralelo (4 workers en local, 2 en CI).
- **Page Object** (`reserva.page.js`): uno solo y ligero, porque la app tiene una única pantalla y varias pruebas repiten
  el llenado del formulario y la búsqueda de tarjetas.
- **Locators:** por rol (`article`, `heading`, `option`, `button`, `status`), por label (`Nombre del huésped`, `Habitación`, `Noches`)
  y por texto. El panel de reservas no tiene nombre accesible, así que se ubica por su encabezado visible. **Sin XPath ni `waitForTimeout`**:
  las esperas son las aserciones auto-reintentables de Playwright.
- **Evidencias:** trazas, capturas y video solo cuando una prueba falla. Reporte HTML en `playwright-report/` y JUnit en `reports/junit/`.

## Matriz de recorridos

| ID | Requisito | Recorrido | Aserciones visibles para el usuario | Resultado |
|---|---|---|---|---|
| UI-01 | La pantalla carga y presenta las habitaciones | Abrir `/` | Título, estado "Servicios operativos", 3 tarjetas, datos de R101 (código, tipo, capacidad, precio), "Disponible" y "Todavía no hay reservas." | **PASS** |
| UI-02 | La habitación no disponible no puede seleccionarse | Abrir `/` | Tarjeta "Habitación Familiar" con "No disponible"; el selector tiene exactamente: placeholder, R101, R102 | **PASS** |
| UI-03 | Reserva válida con confirmación | Nombre + R101 + 3 noches → Confirmar | Mensaje "Reserva B0001 confirmada correctamente."; formulario limpio (nombre vacío, noches = 2) | **PASS** |
| UI-04a | Solicitud incompleta con validación comprensible | Confirmar sin nombre; luego con 31 noches | El navegador marca el campo (`valueMissing` / `rangeOverflow`) con un mensaje de validación no vacío; **no se envía ningún `POST`** | **PASS** |
| UI-04b | Solicitud rechazada con mensaje comprensible | Con la pantalla abierta, otro cliente reserva R101 por API; el usuario intenta reservar R101 | Mensaje "La habitación no está disponible"; la reserva del usuario no aparece en el listado | **PASS** |
| UI-05 | Tras reservar, la habitación deja de estar disponible y la reserva se lista | Reservar R102 por 4 noches | Tarjeta "Habitación Ejecutiva" → "No disponible"; R102 sale del selector; listado "B0001 · Luis Prueba · R102 · 4 noches · CONFIRMED" | **PASS** |
| UI-07 | DEF-01 (seguridad) | Reservar con el nombre `<img src="x" onerror="window.__xss = true">` | *Esperado correcto:* el nombre se ve como texto y no se ejecuta. *Real:* se inserta como HTML | **PASS como fallo esperado** (`test.fail`) |

**Sin duplicar el API.** La matriz completa de validaciones (8 variantes) ya está en INT-04. En la UI solo se prueba lo que
el usuario ve: la validación nativa del formulario y el mensaje cuando el servidor rechaza la reserva.

## Evidencia de que las pruebas detectan errores

| Mutación temporal en `public/app.js` (restaurada con git) | Resultado |
|---|---|
| El selector incluye también habitaciones no disponibles (`if (room.available)` → `if (true)`) | **2 FAIL detectados:** UI-02 (`toHaveText` del selector) y UI-05 (R102 sigue en el selector) |

## Diferencias observadas entre la UI y el API

- DEF-06: el formulario exige `minlength=2` en el nombre y el API acepta 1 carácter. La UI es más estricta que el API.
  No afecta al usuario de la interfaz, pero el API no protege la regla.
- El selector oculta las habitaciones no disponibles **según el estado al cargar la pantalla**. Si otro cliente reserva
  mientras tanto, la opción sigue visible y el rechazo lo da el servidor, con un mensaje comprensible (UI-04b).

## Salida de la ejecución

```
Running 7 tests using 4 workers
  ok 1 UI-02 la habitación no disponible se muestra así y no se puede seleccionar (3.0s)
  ok 2 UI-01 la pantalla carga y presenta las habitaciones con su estado (3.1s)
  ok 3 UI-04a datos incompletos: el navegador muestra la validación y no se envía la reserva (3.5s)
  ok 4 UI-03 una reserva válida termina con confirmación y el formulario se limpia (3.5s)
  ok 5 UI-04b solicitud rechazada por el servidor: el usuario ve un mensaje comprensible (2.7s)
  ok 6 UI-05 tras confirmar, la habitación deja de estar disponible y la reserva aparece en el listado (2.6s)
  x  7 UI-07 [DEF-01] un nombre con HTML debería mostrarse como texto y no ejecutarse (7.3s)   ← fallo esperado
  7 passed (13.6s)
```
