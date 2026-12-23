# Sprint 32 — Reestructuración BD: Migración a esquema dim_*

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado
> **Estado:** FASE 5 mergeada (commit `2ec355f`). Pendientes: FASE 6 (frontend) y FASE 7 (limpieza legacy).
>
> **Avance al 11/12:** FASE 6 casi completa. CPH: wizard de etapas 1 a 5 sobre `dim_concurso` (Jorge). CEETPS: listado, wizard 1 a 5 y autorizaciones nuevas sobre `dim_*` (Agustín, 11/12; ver `CEETPS_MODULO_SOBRE_DIM.md`). Jornadas de sorteo eliminadas (pantalla y tablas). Falta para cerrar la FASE 6: las pantallas viejas que todavía leen `concursos_ceetps` (detalle de cargo y de persona, kanbans, autorizaciones viejas). FASE 7 sin empezar. Detalle en `SPRINT_32_DISENO_cierre_dim.md`, sección 0.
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

---

## Migración total a `dim_*` (decisión de Agustín, 2026-12-01)

**Regla:** todo lo legacy se descarta y todo debe apuntar a `dim_*`. **No se borra nada de la base por ahora** (el DROP queda en las FASES 6-7 del plan de cierre, con respaldo y OK): solo se reapunta el código. El plan de limpieza vive en `SPRINT_32_BD_reestructuracion_dim.md` y `SPRINT_32_DISENO_cierre_dim.md` (el `SPRINT_38` solo cubre las tablas `ref_*` del Dotaneitor). Decisión ya tomada allí: **las jornadas de sorteo se eliminan, sin equivalente `dim_*`**; los datos históricos legacy se descartan.

### Inventario (2026-12-01)
- **API, módulos con mayor uso de modelos legacy:** `padron` (164 refs, lo reemplaza la Carga Semanal), `concursos-cph` (145), `bajas` (56), `concursos-ceetps` (44), `cargos` (34), `concursos` (34), `retenciones` (27), `autorizaciones` (20), `kpis` (15), `ordenes-merito` (15), `solicitudes-alta` (15), `puestos-cargo` (12).
- **Sin modelo `dim_*` donde escribir:** `bajas`, `retenciones` (cadena de remplazantes), `comisiones` y las listas de Vencimientos. Hay que diseñar el modelo antes de mover nada (D2 y D3 pasan a ser obligatorias).
- **Web:** `concursos-cph` (~42 llamadas) y `concursos-ceetps` (~25) apuntan a la API legacy; también `cargos`, `bajas`, `retenciones`, `padron`, `kpis`, `reportes` y `personas`. Ya están sobre `dim_*`: `dim-incidencias`, `dim-kanban`, la pestaña MSGC de Dotación.

### Orden de trabajo
- **Fase A — Concursos CPH/CEETPS (FASE 6 del plan de cierre).** Reapuntar wizards y listados a `/api/v1/dim-concursos-*`, sacar jornadas de sorteo.
- **Fase B — Lecturas:** Dotación (abrir en MSGC, sacar la pestaña Legacy), KPIs, Reportes, Personas sobre `dim_actividad_hechos` y `dim_carga_kpis_periodo`.
- **Fase C — Escrituras sin modelo `dim_*`:** bajas, retenciones, comisiones (diseño primero).
- **Fase D — Eliminar:** módulos legacy de API y web, y recién después el DROP (con respaldo, OK y viendo Neon producción).

### Fase A — brecha del backend `dim` frente al wizard (verificado contra `*.routes.ts`)
| | Rutas dim | Faltan (las usa el frontend hoy) |
|---|---|---|
| CPH | 23 | `GET :id/om-disponibles`, `GET :id/om-compatibles`, `POST :id/om/reservar|liberar|designar|rechazar`, `GET :id/candidato-om`, `GET :id/designacion-estado`, `POST importar-csv`, `POST :id/inscriptos/importar`, `POST :id/jurado/reutilizar`, `GET jurados-vigentes`, `GET ordenes-merito-vigentes`, `POST :id/examen/despublicar`, `GET deja-gestion` |
| CEETPS | 17 | `POST :id/asignar-designado`, `GET :id/designacion/historial`, `POST :id/designacion/no-apto`, `POST :id/inscriptos/documentacion`, `POST :id/inscriptos/importar`, `PUT :id/jurado/cantidades`, `POST|DELETE :id/jurado/miembros` |
Las rutas dim de jurado CEETPS (`POST :id/jurado`, `DELETE :id/jurado/:miembroId`) y de orden de mérito/presentados (`orden-merito/*`, `presentados/*`) existen pero el frontend no las usa todavía. Además la respuesta de dim es `DimConcurso` con `cph`/`ceetps` anidados, distinta de la forma `ConcursoCph` que esperan los componentes (hay un adaptador `dimToCph` en `useBandejaGestionDim.ts`).

---
## Pendientes heredados del Sprint 31 (nota de Agustín del 14/12, revisada el 23/12/2026)
El archivo `SPRINT_31_PARA_JORGE_14DIC.md` se eliminó: lo demás (demo del 18/12, commits subidos, pruebas de laboratorio) ya no aplica. Quedan abiertos:

### Para decidir (Jorge)
- [ ] **Permisos que la API pide y no existen** (solo `admin` pasa): `etiquetas/crear`, `ordenes_merito/crear`, `cargos/editar`, `tareas/ver_kanban_sgrasv`, `tareas/asignar_concurso`. Decidir cuáles se siguen usando y crearlos o quitar la exigencia.
- [ ] **Transferencias, regla de «Confirmar»:** si el puesto ya tiene cargo en el efector destino, usa ese; si no, lo crea, lo vincula a la actividad y da por resuelto el «puesto sin cargo»; si el cargo está en otro efector, rechaza. Se asumió que la persona **no** conserva el código que tenía en el efector de origen. Confirmar o corregir.
- [ ] **Organigrama, permiso del director:** el rol `director` no tiene `organigrama/ver` (con `admin` la pantalla Estructura dice «Sin acceso»). Confirmar que los roles que deben verlo lo tengan.
- [ ] **Alertas de vencimiento:** al eliminar una alerta, los avisos que ya generó quedan. ¿Es lo esperado?
- [ ] **Alta por baja, rol de la baja:** «Nueva Baja» ya guarda `id_sial_rol_baja` (toma el rol del último ocupante del cargo), pero los concursos creados antes con esa pantalla siguen sin rol. Decidir si se completan.
- [ ] **Test de `kpisDotacion`:** se le dio 30 s de límite al test que importa el CTE; confirmar que ya pasa en la máquina de Jorge (antes tardaba 5,3 s con límite de 5).

### Datos (medidos el 23/12/2026)
- [ ] **Cadena de mando:** falla para las personas cuya repartición no está en `dim_organigrama`: hoy **6.667** (el 14/12 eran 6.599; el 15/12, 6.681 actividades). Son unidades como «Residentes» o «Sup. Guardia» (cod_rep 40220501, 40220701, 40210021, 40221001, 40220601, 40220706, 40210011…). Falta cargarlas en el organigrama o decidir de qué nodo cuelgan.
- [ ] **`dim_mapeo_cargo`:** 111 filas apuntan a 94 códigos que no existen en `dim_cargos`.

### Técnico
- [ ] Borrar `apps/api/src/modules/kpis/cargos-indicadores.service.ts` (ninguna ruta lo llama; los indicadores salen de `cargos-indicadores.dim.service.ts`).
- [ ] **Pool de conexiones:** hubo 500 en los contadores de autorizaciones y de tareas por `Timed out fetching a new connection` (límite 13, espera 10 s) y cortes de conexiones abiertas con Neon. El 21/12 se agregó el reintento de `P1017` / `Closed` (`shared/reintentoConexion.ts`), pero no se encontró la causa de fondo. Mirar los logs del servidor.
- [ ] Exportar todos los cargos tarda unos 18 s; una vez la consulta siguiente se quedó sin conexión.
- [ ] POU: la triangulación y la comparación siguen leyendo la tabla vieja `cargos`.
