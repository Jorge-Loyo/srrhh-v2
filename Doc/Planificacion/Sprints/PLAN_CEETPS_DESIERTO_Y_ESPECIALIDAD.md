# CEETPS: Declarar desierto y Cambio de especialidad (como CPH) — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En el wizard de Concursos CEETPS, "Declarar desierto" y "Cambio de especialidad" funcionan igual que en CPH, con migración de base; Suspender ya se eliminó.

**Architecture:** Dos rutas propias en `/api/v1/concursos-ceetps/:id` (`declarar-desierto`, `cambio-especialidad`) en vez de abrir el PATCH, que rechaza a propósito los campos de la etapa 1 (D5). Una migración aditiva agrega las columnas que CPH ya tiene. La lógica de armado (archivar la ronda, limpiar la ronda) es pura y se prueba sin base.

**Tech Stack:** Fastify + Prisma 5.22 + Postgres (Neon); React + vitest (web) y vitest (API).

**Spec:** `Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md` (sección "Decisiones de Jorge y Agustín, 21/12"). Referencia de comportamiento: `apps/api/src/modules/dim-concursos-cph/dim-concursos-cph.service.ts` (`declararDesiertoDimCphService` ~l.468, PATCH con `tieneCambioProtegido` ~l.314 y ~l.405-430).

## Global Constraints

- Basarse en CPH. **Suspender se elimina**: no se implementa nada de suspensión.
- **Orden obligatorio con la base:** la migración se aplica en Neon y se marca como resuelta **antes** de desplegar código que use las columnas nuevas. El laboratorio ES producción (misma Neon): un modelo Prisma con columnas que la base no tiene rompe TODAS las consultas de CEETPS.
- Migración solo aditiva (columnas nuevas nulas y ensanchar `varchar`); nombre `20270104000000_ceetps_desierto_y_especialidad`. Aplicarla requiere OK explícito de Agustín, foto de las 111 tablas antes/después y confirmar `DATABASE_URL` efectiva. Jorge debe saber de ella antes del push (su deploy corre `prisma migrate deploy`).
- Pruebas con escritura en el laboratorio: concurso de prueba HGAT `5b959d05-8665-4b14-a59f-4fbb3a0e4ee2`; revertir por id hasta 0 diferencias (compartido con otra persona: no restaurar globalmente).
- No se tocan permisos (los define Agustín). Las rutas nuevas usan `WRITE_PERMISO = { modulo: 'concursos-ceetps', accion: 'editar' }`.
- No se modifica el motor de etapa 1 de Jorge (`dim-concursos-comun/etapa1.*`, `autorizaciones.service.ts`) sin su OK.
- Cada cambio: entrada en `(bitácora eliminada)`; commits con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. No push sin OK.

## Review Focus

- Declarar desierto sobre un concurso **hermano** (ENF-ATP dividido; el jurado y el orden de mérito son del principal): 409, no se archiva ni borra nada.
- Declarar desierto sobre un concurso **finalizado**: 409 y nada archivado.
- Declarar desierto con **0 inscriptos y 0 miembros de jurado**: funciona, archiva arreglos vacíos.
- **Fallo a mitad** (por ejemplo, falla el alta del archivo): la transacción revierte y los inscriptos y el jurado siguen ahí (no hay pérdida de datos).
- Cambio de especialidad pedido **dos veces** seguidas: la segunda da 409 y no duplica la autorización pendiente.
- `viewer` (sin `concursos-ceetps/editar`): 403 en ambas rutas.

---

## File Structure

- Create `prisma/migrations/20270104000000_ceetps_desierto_y_especialidad/migration.sql` — columnas nuevas.
- Modify `prisma/schema.prisma` — `DimConcursoCeetps` (+2 campos), `DimConcursoDesierto` (+`datos`, tipos ensanchados).
- Create `apps/api/src/modules/concursos-ceetps/desierto.ronda.ts` — funciones puras: archivo de la ronda y limpieza.
- Modify `apps/api/src/modules/concursos-ceetps/concursos-ceetps.service.ts` — dos servicios nuevos.
- Modify `apps/api/src/modules/concursos-ceetps/concursos-ceetps.schema.ts` y `concursos-ceetps.routes.ts` — esquemas y rutas.
- Modify `apps/web/src/modules/concursos-ceetps/hooks/useCeetpsWizard.ts` y `pages/ConcursoCeetpsWizard.tsx` — hooks reales, modal de desierto, modal de especialidad; quitar los avisos de "no se guardaron".

---

### Task 1: Migración y esquema Prisma

**Files:**
- Create: `prisma/migrations/20270104000000_ceetps_desierto_y_especialidad/migration.sql`
- Modify: `prisma/schema.prisma` (modelos `DimConcursoCeetps` ~l.2143 y `DimConcursoDesierto` ~l.2237)

**Interfaces:**
- Produces: `DimConcursoCeetps.especialidadSolicitada: string | null` (`especialidad_solicitada VARCHAR(200)`), `.motivoCambioEspecialidad: string | null` (`motivo_cambio_especialidad TEXT`); `DimConcursoDesierto.datos: Prisma.JsonValue | null` (`datos JSONB`); `disposicion` y `resolucionDesignacion` a `VARCHAR(500)`, `cargoSial` a `VARCHAR(100)`.

- [ ] **Step 1: Escribir `migration.sql`** con `ALTER TABLE` aditivos (columnas nulas; `ALTER COLUMN ... TYPE VARCHAR(n)` solo para ensanchar). Revisar que NO haya `DROP`, `NOT NULL` ni `DEFAULT` nuevos.
- [ ] **Step 2: Actualizar `schema.prisma`** con los mismos campos y `@map`. Correr `cd apps/api && npx prisma generate` (local).
- [ ] **Step 3: Verificar** `npx tsc --noEmit` en `apps/api`: sin errores nuevos fuera de pruebas (hoy 0).
- [ ] **Step 4: Commit** (`feat(db): migración CEETPS desierto y especialidad`). **No aplicar todavía en la base** (ver Task 8).

### Task 2: Lógica pura de la ronda desierta

**Files:**
- Create: `apps/api/src/modules/concursos-ceetps/desierto.ronda.ts`
- Test: `apps/api/src/__tests__/ceetps-desierto-ronda.unit.test.ts`

**Interfaces:**
- Produces: `armarArchivoRonda(h: DimConcursoCeetps, inscriptos: unknown[], jurado: unknown[], body: { dispoDesierta: string; fechaDispoDesierta: string; observaciones?: string | null }, nroRonda: number, usuarioId: string): Prisma.DimConcursoDesiertoUncheckedCreateInput` — copia en columnas tipadas lo que CPH copia (fechas de inscripción, examen, orden de mérito, `qInscriptos = inscriptos.length`, `disposicion ← dispoLlamado`, `eeDesignacion ← expedienteDesignacion`, `cargaDocumentacion`, `fechaAptoMedico`, `proyectoResolucion`, `resoALaFirma`, `resolucionDesignacion`, `fechaResolucion`, `cargoSial ← codigoSial`) y en `datos` todo lo demás de etapas 2 a 5 más `inscriptos` y `jurado` completos.
- Produces: `limpiezaRonda(body: { dispoDesierta: string; fechaDispoDesierta: string }): Prisma.DimConcursoCeetpsUncheckedUpdateInput` — deja en `null`/`false`/`[]` todo lo de etapas 2 a 5 (secciones Llamado, IFACS/INSAL, Designación y Sprint 27 del modelo), conserva etapa 1 y autorización, y fija `dispoDesierta`, `fechaDispoDesierta`, `subEstado: 'k-desierto'`, `inscripcionCerrada: false`, `ordenMeritoConfirmado: false`, `insalRechazados: []`.

- [ ] **Step 1: Escribir las pruebas que fallan**: (a) `armarArchivoRonda` con un concurso completo copia las columnas tipadas y deja `datos.inscriptos`/`datos.jurado` iguales a la entrada; (b) con listas vacías `qInscriptos = 0` y `datos.inscriptos = []`; (c) `limpiezaRonda` pone `subEstado: 'k-desierto'`, `insalRechazados: []` y no incluye ninguna clave de la etapa 1 (`fechaBaja`, `expedienteConcurso`, `ifAutorizacion`, `puestoSolicitado`, `cambioEspecialidad`).
- [ ] **Step 2: Ejecutar** `cd apps/api && npx vitest run ceetps-desierto-ronda` → FALLA (módulo inexistente).
- [ ] **Step 3: Implementar** las dos funciones; las claves de limpieza salen de las columnas del modelo bajo los comentarios "Llamado", "IFACS / INSAL", "Designación", "Desierto" y "Módulo Concursos CEETPS" (revisar el modelo completo, que sigue después de `puntajeMinimoCv`).
- [ ] **Step 4: Ejecutar** la misma prueba → PASA.
- [ ] **Step 5: Commit.**

### Task 3: Servicio y ruta `POST /concursos-ceetps/:id/declarar-desierto`

**Files:**
- Modify: `apps/api/src/modules/concursos-ceetps/concursos-ceetps.service.ts`, `concursos-ceetps.schema.ts`, `concursos-ceetps.routes.ts`
- Test: `apps/api/src/__tests__/ceetps-desierto.unit.test.ts` (mismo estilo con `vi.mock('../shared/prisma.js')` que las pruebas de `registrarNoAptoCeetpsService`)

**Interfaces:**
- Consumes: `armarArchivoRonda`, `limpiezaRonda` (Task 2); `cargarCeetpsDimEditable`, `concursoDeDatos`, `recalcularEstadoDimTx`, `respuestaModulo`.
- Produces: `declararDesiertoCeetpsService(id: string, body: DeclararDesiertoCeetpsBody, usuarioId: string)`; esquema `declararDesiertoCeetpsSchema = { dispoDesierta: string (1..50), fechaDispoDesierta: fecha ISO, observaciones?: string | null }`.

- [ ] **Step 1: Pruebas que fallan**: (a) finalizado → `AppError.conflict`; (b) hermano (`concursoDeDatos(...).id !== id`) → `AppError.conflict` y ninguna escritura; (c) nuevo cargo sin autorizar → mismo conflicto que el resto de las etapas 2+; (d) camino feliz: dentro de UNA `$transaction`, se crea el archivo (`nroRonda = count + 1`), se borran inscriptos y jurado del concurso, se limpia la ronda y el padre queda `estado: 'no_iniciado', etapa: 1`; (e) si el alta del archivo lanza error, no se llega a borrar inscriptos ni jurado.
- [ ] **Step 2: Ejecutar** y verificar que FALLAN.
- [ ] **Step 3: Implementar** el servicio en una sola transacción, en este orden: crear archivo → borrar `dimInscriptoCeetps` y `dimMiembroJuradoCeetps` del concurso → `update` de `dimConcursoCeetps` con `limpiezaRonda` → `update` de `dimConcurso` → verificar con `recalcularEstadoDimTx` que el sub-estado quede en `k-desierto` (si el cálculo lo cambia, fijarlo después). No tocar `dim_designacion_historial_ceetps` ni notificaciones. Registrar la ruta con `requirePermiso(WRITE_PERMISO)` y devolver `respuestaModulo(id)`.
- [ ] **Step 4: Ejecutar** `npx vitest run ceetps` y `npx tsc --noEmit` (sin errores nuevos fuera de pruebas) → PASA.
- [ ] **Step 5: Commit.**

### Task 4: Servicio y ruta `POST /concursos-ceetps/:id/cambio-especialidad`

**Files:**
- Modify: mismos tres archivos de Task 3.
- Test: `apps/api/src/__tests__/ceetps-cambio-especialidad.unit.test.ts`

**Interfaces:**
- Consumes: `crearAutorizacion`, `resolverSlugPorPermiso` (como en `dim-concursos-cph.service.ts` ~l.425-428), `cerrarTareasDeConcurso` si aplica a dim.
- Produces: `cambioEspecialidadCeetpsService(id: string, body: { especialidadSolicitada: string; motivo: string }, usuarioId: string)`; esquema con `especialidadSolicitada` (1..200) y `motivo` (1..2000).

- [ ] **Step 1: Pruebas que fallan**: (a) finalizado → conflicto; (b) camino feliz: `especialidadSolicitada`, `motivoCambioEspecialidad`, `docCambioEspecialidad = motivo.slice(0, 500)`, `cambioEspecialidad: true`, `pendienteAutorizacion: true` y se crea UNA `dimAutorizacion` `{ tipo: 'concurso_ceetps', referenciaTipo: 'dim_concurso', referenciaId: id, resolverPorRolSlug: <slug de resolver_sgrasv> }`; (c) si ya hay una autorización `pendiente` del mismo concurso → conflicto 409 y no se crea otra.
- [ ] **Step 2: Ejecutar** y verificar que FALLAN.
- [ ] **Step 3: Implementar** en una transacción (actualizar la hija, recalcular estado con `recalcularEstadoDimTx`, crear la autorización) y registrar la ruta con el mismo permiso.
- [ ] **Step 4: Ejecutar** `npx vitest run ceetps` → PASA.
- [ ] **Step 5: Commit.**

### Task 5: Front — Declarar desierto

**Files:**
- Modify: `apps/web/src/modules/concursos-ceetps/hooks/useCeetpsWizard.ts` (hoy `useDeclararDesiertoCph = useAccionNoDisponible…`), `pages/ConcursoCeetpsWizard.tsx` (constante `MOSTRAR_DESIERTO`, modal `modalDesierto` ya copiado de CPH).

**Interfaces:**
- Consumes: `POST /api/v1/concursos-ceetps/:id/declarar-desierto` con `{ dispoDesierta, fechaDispoDesierta, observaciones }`.
- Produces: `useDeclararDesiertoCph(id)` devuelve una mutación real con la misma forma que la de CPH (`mutate`/`mutateAsync`, `isPending`) que invalida `[CEETPS_WIZARD_KEY, id]` y la lista.

- [ ] **Step 1: Leer** cómo termina el flujo en `ConcursoCphWizard.tsx` (mensaje de éxito y navegación tras declarar desierto) y repetirlo.
- [ ] **Step 2: Implementar** el hook real y poner `MOSTRAR_DESIERTO = true` (el menú Acciones ya se oculta a quien no puede editar).
- [ ] **Step 3: Verificar** `npx tsc --noEmit` y `npx vitest run` en `apps/web` → sin errores.
- [ ] **Step 4: Commit.**

### Task 6: Front — Cambio de especialidad

**Files:**
- Modify: `hooks/useCeetpsWizard.ts` (hook nuevo `useCambioEspecialidadCeetps(id)`), `pages/ConcursoCeetpsWizard.tsx` (modal ~l.1989-2090: reemplazar `patchMutation` por el hook; tras éxito, volver a la etapa 1 como hoy), y el filtro que produce los avisos "No se guardaron (todavía no existen en CEETPS): especialidadSolicitada, motivoCambioEspecialidad".

**Interfaces:**
- Consumes: `POST /api/v1/concursos-ceetps/:id/cambio-especialidad` con `{ especialidadSolicitada, motivo }` (el motivo arma el texto `Expediente X — observaciones` que ya arma el modal).
- Produces: mutación que invalida `[CEETPS_WIZARD_KEY, id]`.

- [ ] **Step 1: Prueba que falla** (vitest web) para la función pura que arma el `motivo` a partir de expediente y observaciones, si se extrae a `lib/`; si queda dentro del modal, omitir.
- [ ] **Step 2: Implementar** el hook y reemplazar el uso de `patchMutation` en el modal; quitar de la lista de campos "no existentes" a `especialidadSolicitada` y `motivoCambioEspecialidad`.
- [ ] **Step 3: Verificar** `tsc` y `vitest` en `apps/web`.
- [ ] **Step 4: Commit.**

### Task 7: Verificación del flujo de aprobación (solo lectura de código + laboratorio)

**Files:** ninguno (informe en `(bitácora eliminada)`).

- [ ] **Step 1: Leer** `aplicarEtapa1Tx` (`dim-concursos-comun/etapa1.service.ts` ~l.635-740): sin propuesta, recalcula `cambioEspecialidad` y, en la rama CEETPS, `docCambioEspecialidad` desde el cargo. Determinar si aprobar la autorización de la Task 4 borra `cambioEspecialidad`, `docCambioEspecialidad` o `especialidadSolicitada`.
- [ ] **Step 2: Prueba en el laboratorio (con OK, foto antes y después):** pedir el cambio en el concurso HGAT, aprobarlo como `admin` y leer las columnas. Revertir por id.
- [ ] **Step 3: Si la aprobación borra lo pedido** (puede pasar también en CPH): NO modificar el motor de Jorge; documentarlo y consultarle.

### Task 8: Aplicar la migración, probar de punta a punta y revertir

**Files:** ninguno (base de datos).

- [ ] **Step 1: Pedir OK explícito** a Agustín nombrando el alcance: ejecutar `migration.sql` en la Neon del laboratorio (es producción) y marcarla con `prisma migrate resolve --applied`.
- [ ] **Step 2: Foto de las 111 tablas** (`foto_tablas.sql` con `lab.sh`) y confirmar `DATABASE_URL`.
- [ ] **Step 3: Aplicar** el SQL en una transacción, marcar la migración como aplicada y verificar las columnas con `information_schema` (solo lectura). Recién entonces reiniciar la API local.
- [ ] **Step 4: Ronda con escritura en HGAT:** preparar jurado e inscriptos, declarar desierto por pantalla (verificar etapa 1, archivo en `dim_concurso_desierto` con `datos`, jurado e inscriptos vacíos), pedir cambio de especialidad (verificar la autorización pendiente para SGRASV), probar con `viewer` (403 y sin botones).
- [ ] **Step 5: Revertir** por id (borrar el archivo creado, la autorización, restaurar `dim_concurso` y `dim_concurso_ceetps` desde el respaldo previo) hasta 0 diferencias. Las columnas nuevas quedan (son aditivas).

### Task 9: Cierre

- [ ] **Step 1:** `tsc` y `vitest` completos (web y API); las 3 pruebas de `dim-cargos` ya son de Jorge.
- [ ] **Step 2:** Actualizar `CEETPS_MODULO_SOBRE_DIM.md` y la bitácora ya no se mantiene.
- [ ] **Step 3:** Avisar a Jorge de la migración y esperar su visto bueno antes del push (la migración ya estará aplicada y marcada; su deploy no debe fallar por `P3009`).
