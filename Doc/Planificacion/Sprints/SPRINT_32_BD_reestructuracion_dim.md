# Sprint 32 — Reestructuración BD: Migración a esquema dim_*

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado
> **Estado:** FASE 5 mergeada (commit `2ec355f`). Pendientes: FASE 6 (frontend) y FASE 7 (limpieza legacy).
>
> **Objetivo:** Migrar toda la lógica de concursos CPH y CEETPS desde las tablas legacy
> (`concursos`, `concursos_cph`, `concursos_ceetps`) al esquema `dim_*`. Al finalizar,
> las tablas legacy se eliminan.

---

## Decisiones de diseño (ya tomadas)

| Decisión | Resolución |
|---|---|
| Datos históricos legacy | Se descartan. Las tablas dim parten vacías. |
| Jornadas de sorteo | Funcionalidad eliminada. No se crea equivalente dim. |
| Sorteo de jurado | Solo CPH → `dim_sorteo_jurado_cph` + `dim_miembro_jurado_cph` |
| Jurado CEETPS | `dim_miembro_jurado_ceetps` (sin sorteo, carga manual) |
| FK de satélites | Todas apuntan a `dim_concurso.id` |
| FASE 7 | Solo se ejecuta cuando FASE 6 está verificada en staging |

---

## División de trabajo

| Fase | Responsable | Descripción |
|---|---|---|
| FASE 1 — Schema + BD | **Jorge** | Campos faltantes en `DimConcursoCph`/`DimConcursoCeetps`, tablas satélite nuevas |
| FASE 2 — API dim-concursos-cph | **Jorge** | Módulo completo con todos los endpoints |
| FASE 3 — API dim-concursos-ceetps | **Jorge** | Módulo completo con todos los endpoints |
| FASE 4 — dim-bandeja + corregir tipo | **Jorge** | Reemplazar `bandeja-gestion.service.ts` y `corregirTipo.service.ts` |
| FASE 5 — Dependencias (padron/etiquetas/notif/tareas) | **Jorge** | ✅ Ya mergeada |
| FASE 6 — Frontend CPH y CEETPS | **Agustín** | Reapuntar wizards y páginas a endpoints dim |
| FASE 7 — Limpieza legacy | **Jorge + Agustín** | Eliminar módulos, tablas y tipos legacy |

> Las FASES 2 y 3 pueden hacerse en paralelo si se abre una rama por fase.
> La FASE 6 (Agustín) puede arrancar en paralelo con FASE 4 (Jorge) una vez que FASE 2 y 3 estén mergeadas.

---

## FASE 1 — Schema Prisma + BD (Jorge)

**Campos a agregar en `DimConcursoCph`:**
`especialidadSolicitada`, `puestoSolicitado`, `puestoCargoSolicitadoId`, `sorteoJurado`, `disposicion`,
`fechaInscDesde`, `fechaInscHasta`, `inscripcionCerrada`, `fechaCierreInscripcion`,
`presentadosConfirmados`, `ordenMeritoConfirmado`, `fechaExamen`, `fechaOrdenMerito`,
`fechaIfacs`, `fechaInsal`, `eeDesignacion`, `cargaDocumentacion`, `fechaAptoMedico`, `fechaIte`,
`proyectoResolucion`, `resoALaFirma`, `resolucionDesignacion`, `fechaResolucion`,
`cargoSial`, `dispoDesierta`, `fechaDispoDesierta`, `personaDesignadaId`,
`suspendido`, `ifacs`, `insal`, `insalAceptado`, `insalRechazados`, `inscriptoReservadoId`,
`validado`, `validadoAt`, `validadoIdSialRol`, `cambioEspecialidad`, `motivoCambioEspecialidad`,
`qInscriptos`, `pendienteAutorizacion`, `aprobadoDirector`, `siglaSolicitada`,
`codigoRegistroSolicitadoId`, `designadoRefCuil`, `designadoRefNombre`, `designadoRefIdSialRol`,
`saltoOmAt`, `saltoOmIntegranteId`

**Campos a agregar en `DimConcursoCeetps`:**
`puestoSolicitado`, `puestoCargoSolicitadoId`, `dispoLlamado`, `cargaHoraria`, `apertura2x18`,
`informeApertura`, `expedienteConcurso2`, `fechaIfacs`, `fechaInsal`, `expedienteDesignacion`,
`dispoDesignacion`, `resolucionDesignacion`, `personaDesignadaId`, `tipificadorOrigen`,
`cambioEspecialidad`, `docCambioEspecialidad`, `puestoDesignado`, `estadoApto`,
`numeroAptoMedico`, `fechaProyectoDispo`, `altaSial`, `codigoSial`, `cantidadCargos`

**Nuevas tablas:**
```
dim_concurso_desierto · dim_sorteo_jurado_cph · dim_miembro_jurado_cph
dim_miembro_jurado_ceetps · dim_inscripto_cph · dim_inscripto_ceetps
dim_orden_merito_cph · dim_orden_merito_integrante_cph
dim_orden_merito_ceetps · dim_orden_merito_integrante_ceetps
```

- [ ] `prisma/schema.prisma` actualizado
- [ ] Script SQL `scripts/sql/migrate_fase1_dim_concurso_expand.sql`
- [ ] `prisma generate` exitoso

---

## FASE 2 — API `dim-concursos-cph` (Jorge)

**Archivos a crear en** `apps/api/src/modules/dim-concursos-cph/`:
`dim-concursos-cph.routes.ts` · `dim-concursos-cph.schema.ts` · `dim-concursos-cph.service.ts`
`dim-concursosCph.calc.ts` · `dim-autorizacionNuevoCargo.ts` · `dim-bloqueoEtapa2.ts`
`dim-inscriptos.service.ts` · `dim-omSalto.service.ts` · `dim-recalcularCph.ts` · `dim-sorteoJurado.service.ts`

**Endpoints:**
`GET/POST /dim-concursos-cph` · `GET/PATCH /dim-concursos-cph/:id`
`GET/POST/PATCH/DELETE /dim-concursos-cph/:id/inscriptos/:inscriptoId`
`GET/POST /dim-concursos-cph/:id/sorteo-jurado`
`PATCH /dim-concursos-cph/:id/sorteo-jurado/:sorteoId/confirmar`
`GET /dim-concursos-cph/:id/om-disponibles`
`POST/DELETE /dim-concursos-cph/:id/salto-om`
`POST /dim-concursos-cph/:id/desierto`
`POST /dim-concursos-cph/:id/corregir-tipo`

- [ ] Módulo completo con tests unitarios para `calc` y `autorizacion`
- [ ] Rutas registradas en `app.ts`

---

## FASE 3 — API `dim-concursos-ceetps` (Jorge)

**Archivos a crear en** `apps/api/src/modules/dim-concursos-ceetps/`:
`dim-concursos-ceetps.routes.ts` · `dim-concursos-ceetps.schema.ts` · `dim-concursos-ceetps.service.ts`
`dim-concursosCeetps.calc.ts` · `dim-autorizacionNuevoCargo.ts` · `dim-recalcularCeetps.ts`

**Endpoints:**
`GET/POST /dim-concursos-ceetps` · `GET/PATCH /dim-concursos-ceetps/:id`
`GET/POST/PATCH/DELETE /dim-concursos-ceetps/:id/inscriptos/:inscriptoId`
`POST /dim-concursos-ceetps/:id/corregir-tipo`

- [ ] Módulo completo
- [ ] Rutas registradas en `app.ts`

---

## FASE 4 — dim-bandeja + corregir tipo (Jorge)

- [ ] `dim-incidencias/dim-bandeja.service.ts` — bandeja unificada CPH+CEETPS sobre `dim_concurso`
- [ ] `dim-incidencias/dim-corregirTipo.service.ts` — corregir tipo CPH↔CEETPS

---

## FASE 5 — Dependencias (Jorge) ✅ COMPLETADA

`padron.service.ts` · `etiquetas.service.ts` · `notificaciones.service.ts` · `tareas.service.ts`
— todos actualizados sin referencias a tablas legacy. Mergeado en commit `2ec355f`.

---

## FASE 6 — Frontend CPH y CEETPS (Agustín)

**Puede arrancar en paralelo con FASE 4 una vez que FASE 2 y 3 estén mergeadas.**

**`apps/web/src/modules/concursos-cph/`:**
- [ ] `hooks/useConcursosCph.ts` → apuntar a `/api/v1/dim-concursos-cph`
- [ ] Eliminar `hooks/useJornadasSorteo.ts` (funcionalidad eliminada)
- [ ] Eliminar `components/JornadasSorteoTab.tsx`
- [ ] Actualizar tipos en componentes restantes

**`apps/web/src/modules/concursos-ceetps/`:**
- [ ] `hooks/useConcursosCeetps.ts` → apuntar a `/api/v1/dim-concursos-ceetps`
- [ ] `hooks/useCeetpsWizard.ts` → actualizar

**Módulos dependientes (Agustín):**
- [ ] `cargos/hooks/useBandejaGestion.ts` → endpoint dim-bandeja
- [ ] `cargos/hooks/useBandejaConcursos.ts` → ídem
- [ ] `incidencias/hooks/useIncidencias.ts` → actualizar `referenciaTipo`
- [ ] `tareas/hooks/useTareas.ts` → actualizar `referenciaTipo`
- [ ] `notificaciones/` → actualizar `origenTipo`
- [ ] `autorizaciones/` → actualizar tipos

**Criterio:** wizards CPH y CEETPS funcionando sobre endpoints dim, sin referencias a endpoints legacy en web.

---

## FASE 7 — Limpieza legacy (Jorge + Agustín)

**Solo ejecutar cuando FASE 6 esté verificada en staging.**

**Jorge — API:**
- [ ] Eliminar `apps/api/src/modules/concursos/`
- [ ] Eliminar `apps/api/src/modules/concursos-cph/`
- [ ] Eliminar `apps/api/src/modules/concursos-ceetps/`
- [ ] Eliminar modelos del schema Prisma: `Concurso`, `ConcursoCph`, `ConcursoCeetps`, `JornadaSorteo`, `SorteoJurado`, `MiembroJuradoSorteado`, `InscriptoConcurso`, `OrdenMerito`, `OrdenMeritoIntegrante`, `EtiquetaConcursoCph`, `EtiquetaConcursoCeetps`
- [ ] DROP TABLE en BD (en orden por FK): `etiquetas_concurso_cph`, `etiquetas_concurso_ceetps`, `jornada_sorteo_concursos`, `jornadas_sorteo`, `miembros_jurado_sorteados`, `sorteos_jurado`, `orden_merito_integrantes`, `ordenes_merito`, `inscriptos_concurso`, `concursos_cph_desiertos`, `concursos_ceetps`, `concursos_cph`, `concursos`
- [ ] `prisma generate` exitoso post-limpieza

**Agustín — Web + Types:**
- [ ] Eliminar `apps/web/src/modules/concursos-cph/components/JornadasSorteoTab.tsx`
- [ ] Eliminar `apps/web/src/modules/concursos-cph/hooks/useJornadasSorteo.ts`
- [ ] Eliminar `apps/web/src/modules/concursos-cph/lib/corregirTipo.ts`
- [ ] Eliminar `apps/web/src/modules/concursos-ceetps/lib/ceetpsComoCph.ts`
- [ ] `packages/types/src/index.ts` — eliminar interfaces `ConcursoCph`, `ConcursoCeetps`, `Concurso`, `SaltoOmConcurso` y enums legacy

---

## Módulos fuera de este sprint (siguiente ciclo)

| Módulo | Trabajo |
|---|---|
| `kpis.service.ts` | Reescribir queries sobre `dim_concurso` |
| `bajas.service.ts` | Integrar con `dim-incidencias` |
| `ordenes-merito.service.ts` | Reescribir sobre `dim_orden_merito_cph` |
| `autorizaciones.service.ts` | Actualizar tipos |
