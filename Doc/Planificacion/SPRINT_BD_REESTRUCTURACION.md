# Sprint: Reestructuración BD — Migración a esquema dim_*

## Objetivo

Migrar toda la lógica de concursos (CPH y CEETPS) desde las tablas legacy
(`concursos`, `concursos_cph`, `concursos_ceetps` y sus satélites) al esquema
`dim_*`. Al finalizar, las tablas legacy se eliminan. Los datos nuevos se
generan desde cero en el esquema dim; no se migran registros históricos.

---

## Decisiones de diseño

| Decisión | Resolución |
|---|---|
| Datos históricos legacy | Se descartan. Las tablas dim parten vacías. |
| Jornadas de sorteo | Funcionalidad eliminada. No se crea equivalente dim. |
| Sorteo de jurado | Solo CPH → `dim_sorteo_jurado_cph` + `dim_miembro_jurado_cph` |
| Jurado CEETPS | `dim_miembro_jurado_ceetps` (sin sorteo, carga manual) |
| Inscriptos | Separados: `dim_inscripto_cph` y `dim_inscripto_ceetps` |
| Órdenes de mérito | Separadas: `dim_orden_merito_cph` y `dim_orden_merito_ceetps` |
| Desiertos | Solo CPH → `dim_concurso_desierto` (FK → `dim_concurso`) |
| FK de satélites | Todas apuntan a `dim_concurso.id` (no a los hijos cph/ceetps) |
| `ConcursoAsignado` | Se mantiene la tabla polimórfica; `referenciaTipo = 'dim_concurso'` ya funciona |
| Módulos para después | `kpis`, `bajas`, `cargos`, `ordenes-merito`, `autorizaciones`, `incidencias` |
| Módulos en este sprint | `padron`, `etiquetas`, `notificaciones`, `tareas` (dependencias cruzadas) |

---

## Fases

### FASE 1 — Schema Prisma + BD (nuevas tablas dim)

**Objetivo:** Agregar todos los campos faltantes a `DimConcursoCph` y
`DimConcursoCeetps`, y crear las tablas satélite nuevas.

**Cambios en `DimConcursoCph`** (campos a agregar):
- `especialidadSolicitada`, `puestoSolicitado`, `puestoCargoSolicitadoId`
- `sorteoJurado`, `disposicion`
- `fechaInscDesde`, `fechaInscHasta`, `inscripcionCerrada`, `fechaCierreInscripcion`
- `presentadosConfirmados`, `ordenMeritoConfirmado`
- `fechaExamen`, `fechaOrdenMerito`, `fechaIfacs`, `fechaInsal`
- `eeDesignacion`, `cargaDocumentacion`, `fechaAptoMedico`, `fechaIte`
- `proyectoResolucion`, `resoALaFirma`, `resolucionDesignacion`, `fechaResolucion`
- `cargoSial`, `dispoDesierta`, `fechaDispoDesierta`
- `personaDesignadaId` (FK → `dim_personas.cuil` o string libre)
- `suspendido`, `ifacs`, `insal`, `insalAceptado`, `insalRechazados`
- `inscriptoReservadoId` (FK → `dim_inscripto_cph`)
- `validado`, `validadoAt`, `validadoIdSialRol`
- `cambioEspecialidad`, `motivoCambioEspecialidad`
- `qInscriptos`, `pendienteAutorizacion`, `aprobadoDirector`
- `siglaSolicitada`, `codigoRegistroSolicitadoId`
- `designadoRefCuil`, `designadoRefNombre`, `designadoRefIdSialRol`
- `saltoOmAt`, `saltoOmIntegranteId` (FK → `dim_orden_merito_integrante_cph`)

**Cambios en `DimConcursoCeetps`** (campos a agregar):
- `puestoSolicitado`, `puestoCargoSolicitadoId`
- `dispoLlamado`, `cargaHoraria`, `apertura2x18`, `informeApertura`
- `expedienteConcurso2`
- `fechaIfacs`, `fechaInsal`
- `expedienteDesignacion`, `dispoDesignacion`, `resolucionDesignacion`
- `personaDesignadaId`
- `tipificadorOrigen`, `cambioEspecialidad`, `docCambioEspecialidad`
- `puestoDesignado`, `estadoApto`, `numeroAptoMedico`, `fechaProyectoDispo`
- `altaSial`, `codigoSial`, `cantidadCargos`

**Nuevas tablas:**

```
dim_concurso_desierto          (FK → dim_concurso)
dim_sorteo_jurado_cph          (FK → dim_concurso)
dim_miembro_jurado_cph         (FK → dim_sorteo_jurado_cph)
dim_miembro_jurado_ceetps      (FK → dim_concurso)
dim_inscripto_cph              (FK → dim_concurso)
dim_inscripto_ceetps           (FK → dim_concurso)
dim_orden_merito_cph           (FK → dim_concurso)
dim_orden_merito_integrante_cph(FK → dim_orden_merito_cph)
dim_orden_merito_ceetps        (FK → dim_concurso)
dim_orden_merito_integrante_ceetps (FK → dim_orden_merito_ceetps)
```

**Entregables:**
- [ ] `prisma/schema.prisma` actualizado
- [ ] Script SQL `scripts/sql/migrate_fase1_dim_concurso_expand.sql`
- [ ] `npx prisma generate` exitoso

---

### FASE 2 — Módulo API `dim-concursos-cph`

**Objetivo:** Reescribir el módulo `concursos-cph` apuntando a `DimConcurso` /
`DimConcursoCph` y sus satélites dim.

**Archivos a crear** en `apps/api/src/modules/dim-concursos-cph/`:
- `dim-concursos-cph.routes.ts`
- `dim-concursos-cph.schema.ts`
- `dim-concursos-cph.service.ts`
- `dim-concursosCph.calc.ts` (lógica de estado/subEstado)
- `dim-autorizacionNuevoCargo.ts`
- `dim-bloqueoEtapa2.ts`
- `dim-inscriptos.service.ts`
- `dim-omSalto.service.ts`
- `dim-recalcularCph.ts`
- `dim-sorteoJurado.service.ts`

**Endpoints a implementar** (misma interfaz que legacy):
- `GET /dim-concursos-cph` — lista paginada con filtros
- `GET /dim-concursos-cph/:id` — detalle completo
- `POST /dim-concursos-cph` — crear (desde `dim_incidencias`)
- `PATCH /dim-concursos-cph/:id` — actualizar campos del wizard
- `GET /dim-concursos-cph/:id/inscriptos`
- `POST /dim-concursos-cph/:id/inscriptos`
- `PATCH /dim-concursos-cph/:id/inscriptos/:inscriptoId`
- `DELETE /dim-concursos-cph/:id/inscriptos/:inscriptoId`
- `GET /dim-concursos-cph/:id/sorteo-jurado`
- `POST /dim-concursos-cph/:id/sorteo-jurado`
- `PATCH /dim-concursos-cph/:id/sorteo-jurado/:sorteoId/confirmar`
- `GET /dim-concursos-cph/:id/om-disponibles`
- `POST /dim-concursos-cph/:id/salto-om`
- `DELETE /dim-concursos-cph/:id/salto-om`
- `POST /dim-concursos-cph/:id/desierto`
- `POST /dim-concursos-cph/:id/corregir-tipo`

**Entregables:**
- [ ] Módulo completo con tests unitarios para `calc` y `autorizacion`
- [ ] Rutas registradas en `app.ts`

---

### FASE 3 — Módulo API `dim-concursos-ceetps`

**Objetivo:** Reescribir el módulo `concursos-ceetps` apuntando a `DimConcurso` /
`DimConcursoCeetps`.

**Archivos a crear** en `apps/api/src/modules/dim-concursos-ceetps/`:
- `dim-concursos-ceetps.routes.ts`
- `dim-concursos-ceetps.schema.ts`
- `dim-concursos-ceetps.service.ts`
- `dim-concursosCeetps.calc.ts`
- `dim-autorizacionNuevoCargo.ts`
- `dim-recalcularCeetps.ts`

**Endpoints a implementar:**
- `GET /dim-concursos-ceetps`
- `GET /dim-concursos-ceetps/:id`
- `POST /dim-concursos-ceetps` — crear (desde `dim_incidencias`)
- `PATCH /dim-concursos-ceetps/:id`
- `GET /dim-concursos-ceetps/:id/inscriptos`
- `POST /dim-concursos-ceetps/:id/inscriptos`
- `PATCH /dim-concursos-ceetps/:id/inscriptos/:inscriptoId`
- `DELETE /dim-concursos-ceetps/:id/inscriptos/:inscriptoId`
- `POST /dim-concursos-ceetps/:id/corregir-tipo`

**Entregables:**
- [ ] Módulo completo
- [ ] Rutas registradas en `app.ts`

---

### FASE 4 — Módulo API `dim-bandeja` + corregir tipo

**Objetivo:** Reemplazar `concursos/bandeja-gestion.service.ts` y
`concursos/corregirTipo.service.ts` con versiones dim.

**Archivos:**
- `dim-incidencias/dim-bandeja.service.ts` (o nuevo módulo `dim-bandeja/`)
- `dim-incidencias/dim-corregirTipo.service.ts`

**Nota:** `dim-incidencias.service.ts` ya tiene `listDimConcursosService` —
extender ese servicio o extraer a módulo propio.

**Entregables:**
- [ ] Bandeja unificada CPH+CEETPS sobre `dim_concurso`
- [ ] Corregir tipo CPH↔CEETPS sobre `dim_concurso`

---

### FASE 5 — Módulos dependientes: padron, etiquetas, notificaciones, tareas

**`padron.service.ts`** — cambios puntuales:
- Reemplazar `prisma.concursoCph.findMany(...)` → `prisma.dimConcurso.findMany({ where: { tipo: 'cph' } })`
- Reemplazar `tx.concursoCph.findUnique/update` → equivalentes dim
- `referenciaTipo: 'concurso_cph'` → `'dim_concurso'` en notificaciones de padrón
- Función de enganche concurso → padrón: apuntar a `DimConcurso`

**`etiquetas.service.ts`** — cambios puntuales:
- Eliminar ramas `concurso_cph` y `concurso_ceetps` del switch de entidades
- Agregar rama `dim_concurso` usando `DimEtiquetaConcurso` (ya existe en schema)
- Actualizar tipo `entidad` en schema Zod

**`notificaciones.service.ts`** — cambios puntuales:
- Reemplazar `prisma.concursoCph.findUnique` → `prisma.dimConcurso.findUnique`
- Reemplazar `prisma.concursoCeetps.findUnique` → ídem
- `origenTipo: 'concurso_cph'` / `'concurso_ceetps'` → `'dim_concurso'`
- Actualizar detección de concursos estancados → query sobre `dim_concurso`

**`tareas.service.ts`** — cambios puntuales:
- `referenciaTipo: 'concurso_cph' | 'concurso_ceetps'` → `'dim_concurso'`
- `prisma.concursoAsignado` ya usa `referenciaTipo: 'dim_concurso'` en kanban — unificar
- Eliminar ramas legacy en `asignarConcurso` y `desasignarConcurso`

**Entregables:**
- [ ] Los 4 servicios actualizados sin referencias a tablas legacy

---

### FASE 6 — Frontend: módulos web CPH y CEETPS

**Objetivo:** Reapuntar los wizards y páginas de concursos a los nuevos endpoints
`/dim-concursos-cph` y `/dim-concursos-ceetps`.

**`apps/web/src/modules/concursos-cph/`** — cambios:
- `hooks/useConcursosCph.ts` → apuntar a `/api/v1/dim-concursos-cph`
- Eliminar `hooks/useJornadasSorteo.ts` (funcionalidad eliminada)
- Eliminar `components/JornadasSorteoTab.tsx`
- Resto de componentes: actualizar tipos importados desde `@srrhh/types` o tipos locales dim

**`apps/web/src/modules/concursos-ceetps/`** — cambios:
- `hooks/useConcursosCeetps.ts` → apuntar a `/api/v1/dim-concursos-ceetps`
- `hooks/useCeetpsWizard.ts` → actualizar

**Módulos dependientes web:**
- `cargos/hooks/useBandejaGestion.ts` → apuntar a endpoint dim-bandeja
- `cargos/hooks/useBandejaConcursos.ts` → ídem
- `incidencias/hooks/useIncidencias.ts` → actualizar `referenciaTipo`
- `tareas/hooks/useTareas.ts` → actualizar `referenciaTipo`
- `notificaciones/` → actualizar `origenTipo`
- `autorizaciones/` → actualizar tipos

**Entregables:**
- [ ] Wizards CPH y CEETPS funcionando sobre endpoints dim
- [ ] Sin referencias a endpoints legacy en web

---

### FASE 7 — Limpieza

**Objetivo:** Eliminar todo el código y BD legacy.

**API — eliminar módulos completos:**
- `apps/api/src/modules/concursos/`
- `apps/api/src/modules/concursos-cph/`
- `apps/api/src/modules/concursos-ceetps/`

**API — eliminar archivos sueltos:**
- `apps/api/scripts/carga-concursos/`
- `scripts/backfill_concursos_legacy.mjs` (si existe)

**Web — eliminar:**
- `apps/web/src/modules/concursos-cph/components/JornadasSorteoTab.tsx`
- `apps/web/src/modules/concursos-cph/hooks/useJornadasSorteo.ts`
- `apps/web/src/modules/concursos-cph/lib/corregirTipo.ts` (reemplazado por dim)
- `apps/web/src/modules/concursos-ceetps/lib/ceetpsComoCph.ts` (adaptador ya no necesario)

**Schema Prisma — eliminar modelos:**
- `Concurso`, `ConcursoCph`, `ConcursoCeetps`
- `JornadaSorteo`, `JornadaSorteoConcurso`
- `ConcursoCphDesierto`, `SorteoJurado`, `MiembroJuradoSorteado`
- `InscriptoConcurso`, `OrdenMerito`, `OrdenMeritoIntegrante`
- `EtiquetaConcursoCph`, `EtiquetaConcursoCeetps`
- Relaciones en `Cargo`, `Hospital`, `Persona`, `Baja`, `Escalafon`, `Usuario`
- Enums: `EstadoConcursoCph`, `EstadoConcursoCeetps`, `EstadoOrdenMerito`

**BD — DROP TABLE** (en orden por FK):
```sql
DROP TABLE etiquetas_concurso_cph;
DROP TABLE etiquetas_concurso_ceetps;
DROP TABLE jornada_sorteo_concursos;
DROP TABLE jornadas_sorteo;
DROP TABLE miembros_jurado_sorteados;
DROP TABLE sorteos_jurado;
DROP TABLE orden_merito_integrantes;
DROP TABLE ordenes_merito;
DROP TABLE inscriptos_concurso;
DROP TABLE concursos_cph_desiertos;
DROP TABLE concursos_ceetps;
DROP TABLE concursos_cph;
DROP TABLE concursos;
```

**`packages/types/src/index.ts`** — eliminar:
- Interfaces `ConcursoCph`, `ConcursoCeetps`, `Concurso`, `SaltoOmConcurso`
- Tipos `EstadoConcursoCph`, `EstadoConcursoCeetps`, `EstadoOrdenMerito`
- Requests legacy de concurso

**Entregables:**
- [ ] Cero referencias a tablas legacy en todo el codebase
- [ ] `npx prisma generate` exitoso post-limpieza
- [ ] BD sin tablas legacy

---

## Módulos fuera de este sprint (para después)

| Módulo | Dependencia legacy | Trabajo estimado |
|---|---|---|
| `kpis.service.ts` | `concursoCph.count/groupBy/findMany` | Medio — reescribir queries sobre `dim_concurso` |
| `bajas.service.ts` | Crea concursos al registrar bajas | Medio — integrar con `dim-incidencias` |
| `cargos.service.ts` | Lee `concursosCph` del cargo | Bajo — cambiar join |
| `ordenes-merito.service.ts` | 100% sobre `OrdenMerito` legacy | Alto — reescribir sobre `dim_orden_merito_cph` |
| `autorizaciones.service.ts` | `concurso_cph` / `concurso_ceetps` tipos | Medio |
| `incidencias/` (legacy) | Lee concursos legacy para clasificación | Alto |

---

## Orden de ejecución recomendado

```
FASE 1 (schema/BD) → FASE 2 (API CPH) → FASE 3 (API CEETPS)
     → FASE 4 (bandeja) → FASE 5 (dependencias) → FASE 6 (web) → FASE 7 (limpieza)
```

Cada fase es independiente y mergeable. Las fases 2 y 3 pueden hacerse en
paralelo. La fase 7 solo se ejecuta cuando todas las anteriores están
verificadas en staging.
