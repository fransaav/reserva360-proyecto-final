# Pruebas de integración — Booking API ↔ Inventory API

> Enunciado §5.2 · Archivo: `tests/integration/booking-inventory.test.js` · Comando: `npm run test:integration`
> Ejecutado el 10/12/2026 en Windows 11 con Node 24.1.0. Resultado: **16/16 PASS** en 12–13 s.

## Montaje

Cada prueba levanta procesos **reales** en puertos libres (`tests/support/services.js`):

```
Jest ──HTTP──► Booking API (real) ──► proxy espía ──► Inventory API (real)
```

- **Proxy espía** (`tests/support/spy-proxy.js`): reenvía sin alterar y **registra** cada llamada de Booking a Inventory.
  Sirve para afirmar qué se invocó, en qué orden y cuántas veces. En modo `hang` deja la conexión abierta sin responder,
  para simular un proveedor colgado. No sustituye a ningún servicio: el que responde es siempre el Inventory real.
- **Aislamiento:** los procesos se detienen al terminar cada prueba. El siguiente arranque parte de los datos iniciales
  (R101 y R102 disponibles, R103 no disponible), sin endpoints de reset ni cambios en la app.
- **Sin esperas fijas:** el arranque sondea `/health` hasta que el servicio responde.

## Escenarios y resultado

| ID | Requisito | Preparación | Pasos | Resultado esperado | Resultado real |
|---|---|---|---|---|---|
| INT-01 | 5.2 Reserva exitosa | Stack limpio | `POST /bookings` R101, 2 noches | 201, `B0001`, `CONFIRMED`, `createdAt` ISO; espía: `GET availability` → `POST reserve`; R101 `available=false`; 1 reserva | **PASS** |
| INT-02 | 5.2 No disponible | Stack limpio | `POST /bookings` R103 | 409 `ROOM_UNAVAILABLE`; 1 consulta y 0 bloqueos; 0 reservas | **PASS** |
| INT-03 | 5.2 Inexistente | Stack limpio | `POST /bookings` R999 | 404 `ROOM_NOT_FOUND` propagado; 0 bloqueos; 0 reservas | **PASS** |
| INT-04 (×8) | 5.2 Datos inválidos | Stack limpio | Nombre vacío o con espacios; noches 0, 31, `"2"` o 1.5; `roomId` numérico; body vacío | 400 `VALIDATION_ERROR`; **0 llamadas a Inventory**; R101 intacta | **PASS** (8/8) |
| INT-05 | 5.2 Fallo de Inventory | Inventory detenido | `POST /bookings` R101 | 503 `INVENTORY_SERVICE_UNAVAILABLE`; 0 reservas | **PASS** |
| INT-06 | 5.2 Concurrencia (valorada) | Stack limpio | 5 `POST /bookings` simultáneos de R102 | Exactamente 1×201 y 4×409 `ROOM_UNAVAILABLE`; 1 reserva; R102 bloqueada | **PASS** |
| INT-07 | DEF-02 | Espía en modo `hang` | `POST /bookings` R101 con límite de 3 s en el cliente | *Esperado correcto:* 503 en ≤ 3 s. *Real:* sin respuesta | **PASS como fallo esperado** (defecto presente) |
| INT-08 | DEF-03 | Stack limpio | `POST /bookings` con `roomId:""` | *Esperado correcto:* 400. *Real:* 503 | **PASS como fallo esperado** |
| INT-09 | DEF-05 | Stack limpio | `POST /bookings` con body `{bad` | *Esperado correcto:* 400 JSON con `error.code`. *Real:* 400 HTML con stack trace | **PASS como fallo esperado** |

**Fallos esperados.** Las pruebas INT-07 a INT-09 usan `test.failing` de Jest: describen el comportamiento correcto
y "pasan" mientras el defecto exista (decisión OQ-01: reportar, no corregir). Si un defecto se corrige, la prueba
falla y obliga a convertirla en una prueba normal, así que el defecto no puede "desaparecer" sin que nadie lo note.

## Evidencia de que las pruebas detectan errores

Se introdujeron mutaciones temporales en el código y luego se restauró con `git checkout -- src`:

| Mutación | Suite | Resultado |
|---|---|---|
| Booking deja de comprobar `available` antes de bloquear | Integración | **FAIL detectado** en INT-02 (1 failed, 15 passed) |

## Salida de la ejecución

```
PASS integration tests/integration/booking-inventory.test.js
  Booking API ↔ Inventory API
    √ INT-01 reserva exitosa: consulta disponibilidad, bloquea la habitación y confirma
    √ INT-02 habitación no disponible: 409 ROOM_UNAVAILABLE y no se intenta bloquear
    √ INT-03 habitación inexistente: el 404 de Inventory se propaga de forma controlada
    √ INT-04 datos inválidos (…8 casos…): 400 VALIDATION_ERROR sin invocar a Inventory
    √ INT-05 Inventory caído: 503 INVENTORY_SERVICE_UNAVAILABLE y ninguna reserva confirmada
    √ INT-06 concurrencia: 5 intentos simultáneos sobre R102 producen una sola reserva
    √ INT-07 [DEF-02] Inventory que no responde: Booking debería responder en ≤ 3 s
    √ INT-08 [DEF-03] roomId vacío debería rechazarse con 400 VALIDATION_ERROR
    √ INT-09 [DEF-05] JSON malformado debería devolver el modelo de error en JSON
Tests:       16 passed, 16 total
```

El reporte JUnit se genera en `reports/junit/jest-junit.xml`. No se versiona; en CI se publicará como artifact.
