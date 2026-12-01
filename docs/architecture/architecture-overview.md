# Arquitectura del Sistema Web de Reservas de Citas

Este documento describe la arquitectura técnica vigente del sistema (stack MERN con MongoDB 8.0 Replica Set `rs0`), contrastada directamente contra el código fuente. Para la especificación de migración desde SQLite y el modelo de colecciones/índices, véase [docs/specs/mongodb-migration-spec.md](../specs/mongodb-migration-spec.md). Para la operación local de MongoDB, véase [docs/ops/mongodb-local-setup.md](../ops/mongodb-local-setup.md).

---

## 1. Flujo de capas y enrutamiento real

```text
React (SPA) → Express (app.js) → Middleware (JWT / RBAC / Identidad) → Controller → Service → Repository → MongoDB (rs0)
```

### Enrutamiento montado en `backend/src/app.js`
No existe un archivo centralizado `routes/index.js`; todas las rutas se montan directamente en `backend/src/app.js`:
- `GET /api/health` — verificación básica de salud (`{ status: 'ok' }`).
- `/api/v1/onboarding` (`modules/onboarding/onboarding.routes.js`)
- `/api/v1/auth` (`modules/auth/auth.routes.js`)
- `/api/v1/services` (`modules/services/service.routes.js`)
- `/api/v1/professionals` (`modules/professionals/professional.routes.js`, que monta `professionalServices`, `weeklySchedules` y `availabilityBlocks`)
- `/api/v1/clients` (`modules/clients/client.routes.js`)
- `/api/v1/appointments` (`modules/appointments/appointment.routes.js`)
- `/api/v1/dashboard` (`modules/dashboard/dashboard.routes.js`)
- `/api/v1/availability` (`modules/availability/availability.routes.js`)
- `/api/v1/receptionists` (`modules/receptionists/receptionist.routes.js`)
- `/api/v1/me/notifications` (`modules/notifications/notification.routes.js`)
- `/api/v1/me` (`modules/self/self.routes.js`)

Al final de la cadena se montan `notFoundHandler` y `errorHandler` (`backend/src/middleware/errorHandler.js`).

### Responsabilidad de cada capa
- **React (SPA) (`frontend/src`):** interfaz por rol (`ADMIN`, `RECEPTIONIST`, `PROFESSIONAL`, `CLIENT`), gestión de sesión en `AuthContext`, validaciones previas al request y visualizaciones (FullCalendar y Chart.js).
- **Middleware (`backend/src/middleware/`):**
  - `auth.middleware.js`: extrae el token Bearer, verifica el JWT (`verifyAuthToken`), consulta en MongoDB que el usuario y la organización sigan activos (`resolveActiveIdentity`) e inyecta `req.user = { id, organizationId, role }`.
  - `authorizeRoles.middleware.js`: valida `req.user.role` contra los roles permitidos por la ruta.
  - `domainIdentity.middleware.js`: `requireProfessionalIdentity` y `requireClientIdentity` resuelven el registro de dominio activo vinculado a `req.user.id` dentro de `req.user.organizationId` e inyectan `req.domain = { type, id, professional | client }`.
  - `errorHandler.js`: traduce errores de dominio (`httpError`) y excepciones no controladas a respuestas JSON consistentes.
- **Controller (`*.controller.js`):** lee `req.user.organizationId`, `req.domain` (en rutas `/me`), `req.params`, `req.query` y `req.body`, delega en el Service y emite el código HTTP.
- **Service (`*.service.js`):** aplica validaciones de entrada, reglas de negocio, transiciones de estado, cálculo de disponibilidad, coordinación de transacciones y generación de notificaciones.
- **Repository (`backend/src/database/mongodb/repositories/*.repository.js`):** encapsula el acceso a MongoDB, exige `organizationId` en cada operación (`requireOrganizationId`), propaga `{ session }` transaccional y excluye `_id` interno (`projection: { _id: 0 }`).

---

## 2. Autenticación, contraseñas, RBAC y aislamiento multi-tenant

- **Almacenamiento de contraseñas (`backend/src/utils/password.js`):** derivación con `crypto.scrypt` nativo de Node.js (salt aleatorio de 16 bytes, clave derivada de 64 bytes), persistida con formato `scrypt:<saltHex>:<hashHex>` y verificada en tiempo constante mediante `timingSafeEqual`.
- **JWT (`backend/src/utils/jwt.js` y `auth.service.js`):**
  - Al autenticarse en `POST /api/v1/auth/login` con `organizationSlug`, `email` y `password`, se verifica que la organización y la cuenta existan y estén activas (`is_active === 1`).
  - Claims firmados en el JWT: `{ sub: user.id, organizationId: organization.id, role: user.role }` con expiración configurada por `JWT_EXPIRES_IN` (`2h` por defecto).
  - En cada petición protegida, `authMiddleware` vuelve a validar en base de datos (`resolveActiveIdentity`) que tanto el usuario como la organización sigan activos; por lo tanto, una cuenta desactivada pierde acceso de inmediato incluso con un JWT aún vigente.
- **RBAC e identidad self-scoped:**
  - `ADMIN` y `RECEPTIONIST` acceden a la gestión operativa y analítica (`/dashboard`, `/appointments`, `/clients`, `/professionals`).
  - `PROFESSIONAL` y `CLIENT` operan sobre sus propios recursos mediante `/api/v1/me/...`, donde `req.domain.id` (resuelto desde `req.user.id` y `req.user.organizationId`) impide suplantar identidades ajenas.
  - Los enriquecimientos de nombres (`clientName` en `/me/professional/appointments` y `professionalName` en `/me/client/appointments`) usan consultas agrupadas `$in` acotadas por `organizationId` con proyección mínima `{ _id: 0, id: 1, name: 1 }`, manteniendo `/api/v1/clients` y `/api/v1/professionals` restringidos a `ADMIN` y `RECEPTIONIST`.
- **Semántica real de códigos HTTP de seguridad:**
  - **`401 Unauthorized`:** cabecera `Authorization` ausente/malformada, JWT inválido o expirado, o cuenta/organización desactivada tras la emisión del token.
  - **`403 Forbidden`:** usuario autenticado sin rol autorizado (`authorizeRoles`) o sin entidad de dominio activa vinculada (`requireProfessionalIdentity` / `requireClientIdentity`).
  - **`404 Not Found`:** acceso directo por identificador (`/:id`) a un recurso inexistente dentro de `req.user.organizationId` (incluye IDs pertenecientes a otra organización o a otra identidad en endpoints `/me/...`).
  - **`200 OK` con resultado vacío:** consultas de listado/filtro (`GET /api/v1/dashboard`, `GET /api/v1/appointments`) cuando se filtra por un UUID válido sin coincidencias dentro de `req.user.organizationId` (nunca expone registros ajenos).

---

## 3. Disponibilidad, solapamiento y concurrencia

- **Cálculo de disponibilidad (`backend/src/modules/availability/availability.service.js`):**
  1. Valida servicio activo y profesionales activos asignados al servicio (o el profesional específico solicitado).
  2. Obtiene los bloques de `weeklySchedules` del día de la semana correspondiente.
  3. Genera candidatos cada **30 minutos** (`SLOT_STEP_MINUTES = 30`) verificando que `candidateStart + serviceDurationMinutes <= scheduleEnd` (sin exceder la jornada ni cruzar descansos).
  4. Descarta candidatos que se solapen con `availabilityBlocks` (simples o multi-día) o con citas activas (`PROGRAMADA`, `CONFIRMADA`).
  5. Esta consulta es una fotografía del estado actual; toda reserva/reprogramación revalida las reglas dentro de una transacción MongoDB.
- **Regla de solapamiento (intervalos semiabiertos):** dos intervalos `[A_start, A_end)` y `[B_start, B_end)` se solapan si y solo si `A_start < B_end && A_end > B_start`. Los bloques **consecutivos/adyacentes** (`end === start`) están permitidos.
- **Transacciones y Day Locks (`backend/src/database/mongodb/transaction.js` y `professionalDayLock.repository.js`):**
  - `withTransaction` ejecuta transacciones multi-documento en MongoDB Replica Set `rs0` con `readConcern: { level: 'snapshot' }`, `writeConcern: { w: 'majority' }` y `readPreference: 'primary'`.
  - `withDayLockTransaction` añade hasta `5` reintentos acotados (`DEFAULT_DAY_LOCK_MAX_ATTEMPTS = 5`) únicamente cuando ocurre `E11000` sobre el índice único de `professionalDayLocks` durante el upsert concurrente inicial.
  - En `appointment.service.js`, cada operación mutadora con validación de solapamiento adquiere un lock diario `(organizationId, professionalId, date)` mediante `acquireProfessionalDayLock`:
    - `createAppointment`: sobre `(organizationId, professionalId, extractLockDate(startAt))`.
    - `rescheduleAppointment`: sobre `(organizationId, current.professional_id, extractLockDate(newStartAt))`.
    - `updateAppointment`: sobre `(organizationId, targetProfessionalId, extractLockDate(current.start_at))`.
  - **Garantía de integridad:** la combinación de lock diario, transacción ACID y revalidación de solapamiento garantiza que nunca se persistan dos citas activas solapadas para el mismo profesional y que la creación/actualización de la cita y sus notificaciones internas ocurran de forma atómica (si falla la cita, no se persisten notificaciones). En pruebas controladas de dos solicitudes simultáneas sobre el mismo slot libre, la contención serializa ambas operaciones de modo que una se confirma y la competidora es rechazada con conflicto de negocio (`409`).

---

## 4. Ciclo de vida de citas, snapshots y notificaciones

- **Estados de cita:** activos (`PROGRAMADA`, `CONFIRMADA`) y terminales (`CANCELADA`, `COMPLETADA`, `NO_ASISTIO`).
- **Transiciones:** `completeAppointment` y `markNoShowAppointment` validan `now >= endAt` mediante `assertAppointmentHasEndedAt`. Confirmar una cita ya `CONFIRMADA` o cancelar una cita ya `CANCELADA` es idempotente (`200` sin alterar `updatedAt` ni duplicar notificaciones).
- **Snapshots de servicio:** cada cita almacena `serviceDurationMinutes` y `servicePriceMinorUnits` al crearse o editarse su servicio.
- **Notificaciones internas (`notification.service.js`):** se insertan dentro de la misma sesión transaccional de la cita con `isRead: false` y `readAt: null` (`APPOINTMENT_CREATED`, `APPOINTMENT_ASSIGNED`, `APPOINTMENT_CONFIRMED`, `APPOINTMENT_RESCHEDULED`, `APPOINTMENT_CANCELLED`, `APPOINTMENT_UPDATED`, `APPOINTMENT_REASSIGNED`).

---

## 5. Dashboard analítico con filtros combinados (`GET /api/v1/dashboard`)

- **Contrato REST y validaciones (`dashboard.service.js`):**
  - Soporta combinación AND de `from`, `to`, `professionalId`, `serviceId`, `clientId` y `status`, conservando compatibilidad con `GET /api/v1/dashboard` (día operativo local del servidor) y `GET /api/v1/dashboard?date=YYYY-MM-DD`.
  - Rechaza con HTTP `400`: combinación ambigua de `date` con `from`/`to`, rangos incompletos (`from` sin `to` o viceversa), fechas inexistentes o invertidas (`from > to`), UUID inválidos, estados fuera del catálogo y tipos no string (arrays/objetos).
  - La semántica temporal usa límites locales sin conversión UTC (`startAt < nextDay(to)T00:00` y `endAt > fromT00:00`).
- **Agregación MongoDB (`dashboard.repository.js`):**
  - Reutiliza `buildAppointmentFilterQuery(organizationId, filters)` (extraído de `appointment.repository.js`) como `$match` común.
  - Ejecuta una única agregación `$match` + `$facet` con cuatro ramas sobre el mismo conjunto de entrada: `byStatus`, `topServices` (top 5, orden `total: -1, _id: 1`), `frequentClients` (top 5, orden `total: -1, _id: 1`) e `items` (orden cronológico `startAt: 1, id: 1`).
  - Los totales de `activeResources` (`clients`, `professionals`, `services`) se consultan como métricas generales de la organización y no se alteran por los filtros de citas.
  - **Alcance de consistencia y límite BSON:** `$facet` asegura que `byStatus`, `topServices`, `frequentClients` e `items` se calculen sobre el mismo conjunto de documentos que supera `$match` en una sola operación de lectura; esto es distinto de una transacción multi-colección con lectura `snapshot` entre `appointments` y `activeResources`. Asimismo, la salida de `$facet` está sujeta al límite BSON de **16 MB** de MongoDB, por lo que para volúmenes históricos muy grandes sería necesario incorporar paginación en `items`.
- **Frontend reactivo (`DashboardPage.jsx`):**
  - Carga catálogos una sola vez por `organizationId` (incluyendo recursos inactivos para consultas históricas).
  - Aplica debounce de `150 ms` y guarda `requestIdRef` que se incrementa inmediatamente al cambiar cualquier filtro (antes de esperar el debounce), invalidando respuestas en vuelo y limpiando métricas previas ante filtros inválidos o en carga.
