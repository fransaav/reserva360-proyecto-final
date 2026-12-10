# Pruebas de contrato — Booking API (consumidor) → Inventory API (proveedor)

> Enunciado §5.3 · Herramienta: Pact JS 17 (especificación V3) · Comando: `npm run test:contract`
> CON-06 (ejecución en el pipeline) se cumplirá en la fase CI/CD.
> Ejecutado el 10/12/2026: consumidor **4/4 PASS**; verificación del proveedor **6/6 interacciones OK**.

## Por qué Pact

La única relación entre servicios es Booking → Inventory (`src/booking.js` llama a dos endpoints) y no existe un
OpenAPI mantenido. Pact permite que el **consumidor** declare lo que necesita y que el **proveedor** lo verifique
de forma independiente, sin levantar Booking. Eso es justo lo que separa al contrato de la integración.
No se añadió OpenAPI ni JSON Schema porque duplicarían la misma garantía sin aportar nada.

## Cómo está construido

| Lado | Archivo | Qué hace |
|---|---|---|
| Consumidor | `tests/contract/consumer/booking-inventory.pact.test.js` | Arranca el **proceso real de Booking** con `INVENTORY_URL` apuntando al mock de Pact y le hace `POST /bookings`. Pact registra y valida las peticiones que Booking hace de verdad |
| Contrato | `pacts/BookingAPI-InventoryAPI.json` | Generado en cada ejecución desde cero. Se versiona como evidencia |
| Proveedor | `tests/contract/provider/inventory.provider.test.js` | Reproduce cada interacción contra un **Inventory real**. Los *provider states* arrancan un Inventory nuevo por interacción, porque `reserve` cambia el estado |

**Reglas de matching:**
- Tipos y formatos con matchers: `string`, `boolean`, `iso8601DateTimeWithMillis` y regex para `Content-Type`.
- Valores exactos donde el valor **es** el contrato: `reserved: true`, `status: "HELD"`, `available: false` y `error.code`.
- `error.message` solo se exige como string, porque es texto para personas.

## Mapa de interacciones

| Req. | Interacción | Provider state | Request | Response verificada |
|---|---|---|---|---|
| CON-01 | Disponibilidad de una habitación disponible | R101 existe y está disponible | `GET /rooms/R101/availability` | 200 · `Content-Type: application/json…` · `{roomId:string, available:boolean, checkedAt:ISO-8601 con ms}` |
| CON-02 | Disponibilidad de una habitación inexistente | R999 no existe | `GET /rooms/R999/availability` | 404 · `{error:{code:"ROOM_NOT_FOUND", message:string}}` |
| CON-03 | Bloqueo de una habitación ya bloqueada (conflicto) | R102 ya fue bloqueada por otro cliente | `POST /rooms/R102/reserve` | 409 · `{error:{code:"ROOM_UNAVAILABLE", message:string}}` |
| CON-04 | Bloqueo de una habitación disponible | R101 existe y está disponible | `POST /rooms/R101/reserve` | 200 · `{roomId:string, reserved:true, status:"HELD"}` |
| CON-05 | Estructura estable del error del proveedor | (en CON-02 y CON-03) | — | `error.code` exacto y `error.message` string. Booking reenvía este cuerpo tal cual al cliente y la UI lee `error.message` |
| CON-07 | Disponibilidad de una habitación no disponible | R103 existe y no está disponible | `GET /rooms/R103/availability` | 200 · `available: false` (Booking responde 409 sin intentar bloquear) |
| (apoyo) | Disponibilidad previa al conflicto de CON-03 | R102 existe y está disponible | `GET /rooms/R102/availability` | 200 · `available: true` |

**Sobre CON-03.** Booking solo llama a `reserve` si la consulta previa dijo `available: true`. El 409 del proveedor
ocurre en la **carrera real** observada en INT-06: otro cliente bloquea la habitación entre la consulta y el bloqueo.
El contrato modela exactamente eso.

## Evidencia de que el contrato detecta cambios incompatibles

Se introdujeron mutaciones temporales en `src/inventory.js` y luego se restauró con `git checkout -- src`:

| Mutación del proveedor | Resultado de la verificación |
|---|---|
| `checkedAt` pasa de ISO-8601 a epoch en ms (`Date.now()`) | **FAIL** en 3 interacciones: `$.checkedAt -> Expected '1796936089385' to match '^\d{4}-…'` |
| `ROOM_UNAVAILABLE` renombrado a `UNAVAILABLE` | **FAIL** en CON-03: `$.error.code -> Expected 'UNAVAILABLE' to be equal to 'ROOM_UNAVAILABLE'` |

**Hallazgo durante la verificación.** La primera versión validaba `error.code` solo con un regex de formato, y el
renombrado **no se detectaba**. Como el código llega intacto al cliente final, se cambió a valor exacto.
Con ese ajuste la mutación quedó detectada.

## Compatibilidad y versionado

- El contrato se regenera en cada ejecución del consumidor. En CI, la verificación del proveedor usa el contrato
  recién generado en el mismo pipeline, de modo que un cambio en `src/inventory.js` que rompa a Booking **bloquea el PR**.
- No se usa Pact Broker: hay un solo repositorio y un solo consumidor, así que el archivo versionado en `pacts/` basta.
  Con más equipos se publicaría en un broker y se usaría `can-i-deploy`.
- Agregar campos opcionales en Inventory es compatible. Quitar o renombrar campos, cambiar tipos o códigos HTTP, o cambiar `error.code`, rompe el contrato.

## Salida de la ejecución

```
PASS contract-consumer tests/contract/consumer/booking-inventory.pact.test.js
    √ CON-01 + CON-04: disponibilidad 200 y bloqueo 200 en una reserva exitosa
    √ CON-02 + CON-05: habitación inexistente devuelve 404 con la estructura de error estable
    √ CON-07 habitación no disponible: disponibilidad 200 con available=false y Booking no intenta bloquear
    √ CON-03 + CON-05: conflicto al bloquear (otro cliente la reservó antes) devuelve 409 con estructura de error
Tests:       4 passed, 4 total
PASS contract-provider tests/contract/provider/inventory.provider.test.js
    √ Inventory API cumple todas las interacciones del contrato de Booking API
Tests:       1 passed, 1 total
```
