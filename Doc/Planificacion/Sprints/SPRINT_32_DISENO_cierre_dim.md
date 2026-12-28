# Sprint 32 — Diseño de cierre de la reestructuración `dim_*`

> **Nota 23/12/2026:** el plan vigente está en `SPRINT_32_BD_reestructuracion_dim.md`. Este documento queda como referencia (clasificación de tablas y decisiones D1 a D7); sus cifras y fases son de principios de diciembre.

> **Estado:** borrador para revisión (Jorge). Parte ya avanzó: ver la sección 0 (avance al 11/12).
> **Base objetivo:** Neon `ep-crimson-band` (nueva versión). `ep-damp-river` (testing viejo) se elimina.
> **Regla acordada:** toda tabla que queda usa prefijo `dim_`. Las tablas legacy que se reutilizan se renombran a `dim_*` después de auditarlas. Las que tienen reemplazo `dim_*` se eliminan cuando el código deja de usarlas.
> **Fuentes:** `Doc/Contratos/ESTRUCTURA_BD.md`, `Doc/Contratos/Contrato_Datos.md`, `SPRINT_32_BD_reestructuracion_dim.md`, `SPRINT_38_limpieza_y_arquitectura.md`, inventario de `ep-crimson-band` y `git grep` sobre `apps/api/src`, `apps/web/src` y `services/` (rama `jorge`, commit `e171861`, 1 dic 2026).

---

## 0. Avance al 11/12 (Jorge y Agustín)
Las cifras de la sección 1 son del 1/12. Hoy `ep-crimson-band` tiene 110 tablas (56 `dim_*` y 54 legacy) y 91 migraciones; `dim_concurso` tiene 2.866 concursos (1.966 CPH y 900 CEETPS), `dim_cargos` 56.171, `dim_personas` 50.845 y `dim_actividad_hechos` 65.571.

| Fase / tema | Avance |
| --- | --- |
| Fase 2 (tablas muertas) | `jornadas_sorteo` y `jornada_sorteo_concursos` eliminadas (migración `20261229000000_drop_jornadas_sorteo`, con la pantalla). Quedan `miembros_jurado_sorteados`, `etiquetas_concurso_cph`, `etiquetas_concurso_ceetps` y `etiquetas_baja`. |
| Fase 3 (concursos legacy) | CPH: wizard de etapas 1 a 5 sobre `dim_concurso`. CEETPS (Agustín, 11/12): listado, wizard 1 a 5 y autorizaciones nuevas sobre `dim_*`; `concursos_ceetps` está vacía; el wizard y el detalle viejos siguen en el código sin ruta (`CEETPS_MODULO_SOBRE_DIM.md`). Falta: las pantallas viejas que leen `concursos_ceetps` (detalle de cargo y de persona, kanbans, autorizaciones viejas y servicios de cargos, bajas, POU, padrón, KPIs, etiquetas, bandeja, solicitudes de alta y corregir tipo), y las cinco funciones del wizard viejo sin equivalente en `dim_*` (importar inscriptos, documentación de inscriptos, "no apto" con historial, cantidades del jurado, corregir tipo). |
| Bajas y Retenciones | En lugar de migrar Bajas → Vinculaciones y las pantallas de Retenciones, se eliminaron: las reemplazan las pestañas de Incidencias (Bajas sin concurso, Retenciones, Vencimientos). Los permisos `bajas` y `retenciones` (ver y crear) quedan porque los usan las acciones de la API. |
| Alertas de vencimiento | Adelantadas al Sprint 31 y hechas sobre `dim_puestos.puesto_hasta` (no sobre `dim_cargos.periodo_hasta`, que está vacío): pestaña Vencimientos y tabla nueva `dim_alertas_vencimiento` (alertas por rol que crean notificaciones `vencimiento_puesto`). La notificación vieja `vencimiento_conduccion` (sobre la tabla legacy `cargos`) ya no se genera. |
| Regla D1 (sección 1c) | Parcial: toda retención tiene su reemplazo (R-<código>, o <código>-TTR en conducción) y la carga semanal lo crea. Falta el caso "titular cesa". |
| Tablas `dim_*` nuevas para documentar (fase 0) | `dim_alertas_vencimiento`, `dim_actualizador_*` (sesiones, archivos, ítems, propuestas de cargo), `dim_concurso_documento`, `dim_ceetps_jefatura_base` y la columna `dim_carga_padron_snapshot.origen`. |

---
## 1. Estado actual de `ep-crimson-band`

- 101 tablas en el schema `public`: 44 `dim_*`, 56 legacy y `_prisma_migrations`.
- `prisma/schema.prisma` y la base coinciden: no hay tablas sin modelo ni modelos sin tabla.
- Conviven dos modelos de datos que se solapan:

| Entidad | Legacy (filas) | `dim_*` (filas) | Puente hoy |
|---|---|---|---|
| Persona | `personas` (49.725, PK uuid) | `dim_personas` (50.694, PK `cuil`) | ninguno, se cruza por CUIL |
| Cargo | `cargos` (61.675, PK uuid) | `dim_cargos` (53.572, PK `codigo_cargo`) | `dim_cargos.cargo_id_sistema` → `cargos.id` (sin FK) |
| Ocupación / puesto | `ocupaciones` (53.301) | `dim_puestos` (65.336) + `dim_actividad_hechos` (65.253) | por `id_sial_rol` |
| Efector | `hospitales` (77, PK uuid) | `dim_efectores` (79, `sigla` unique) | por sigla |
| Carrera / escalafón | `codigos_registro` (16) + `escalafones` (16) | `dim_carreras` (16, `escalafon` como texto) | por código |
| Catálogo puesto/especialidad | `puestos_cargo` (396) + `especialidades_puesto` (1.920) | `dim_tipos_cargos` (355) + `dim_especialidades` (1.525) + `dim_lista_puestos` (0) | ninguno |
| Padrón semanal | `padron_snapshots` (42) + `padron_diff` (444.169) + `padron_historico` (239.815) + `padron_incidencias` (3.227) | `dim_carga_sesiones` (1) + `dim_carga_diffs` (42.263) + `dim_carga_padron_snapshot` (65.692) + `dim_incidencias` (2.099) | ninguno |
| Bajas | `bajas` (5.259) + `baja_sial_*` (126.049 en total) | `dim_incidencias` tipo `baja_gestionable` + `dim_puestos.fecha_hasta` | ninguno |
| KPIs dotación | `kpis_dotacion_snapshot` (492) | `dim_carga_kpis_periodo` (458) | ninguno |
| POU decreto | `pou_cargas` (3) + `pou_especialidad_mapeo` (12) | `dim_pou_decreto*` (0 / 24 / 0) | ninguno |
| Concursos | `concursos*` y satélites (todas en 0 filas) | `dim_concurso` (2.046) + `_cph` (1.510) + `_ceetps` (536) | `concurso_legacy_id` (sin FK) |

### Desvíos frente a la documentación

1. **Hay 23 tablas `dim_*` sin documentar** en `ESTRUCTURA_BD.md`, y casi todas faltan también en `Contrato_Datos.md`. Entre ellas están las centrales: `dim_cargos`, `dim_personas`, `dim_tipos_cargos`, `dim_carreras`, `dim_especialidades`, `dim_lista_puestos`, `dim_gestionables`, `dim_carga_archivos`, `dim_carga_diffs`, `dim_carga_padron_snapshot`, `dim_carga_kpis_periodo`, `dim_pou_decreto*`, `dim_pou_ocupacion_puestos`, `dim_autorizaciones`, `dim_solicitudes_alta`, `dim_usuario_efectores`, `dim_etiquetas_*`, `dim_organigrama_uploads` y `dim_sync_corridas`.
2. **Las reglas del contrato chocan con el modelo `dim_*`.**
   - "UUID como PK en todas las tablas": `dim_cargos` usa `codigo_cargo`, `dim_personas` usa `cuil` y los catálogos usan enteros autoincrementales.
   - "Soft delete con `deleted_at`": ninguna tabla `dim_*` tiene `deleted_at`. Usan `activo` o `fecha_hasta`.
   - La convención "snake_case plural" no se cumple en varias tablas, por ejemplo `dim_concurso` y `dim_inscripto_cph`.
3. Las 5 tablas `ref_*` huérfanas del Sprint 38 (L-J4) ya no existen en esta base.
4. **Hay tablas `dim_*` que en realidad son legacy renombradas** y conservan FKs a tablas legacy:
   - `dim_usuarios` → `hospitales`, `roles`.
   - `dim_solicitudes_alta` → `hospitales`, `escalafones`, `codigos_registro`, `puestos_cargo`, `especialidades_puesto`, `bajas`.
   - `dim_concurso_cph/ceetps` → `personas`, `puestos_cargo`, `codigos_registro`.
   - `dim_inscripto_*`, `dim_miembro_jurado_*` y `dim_orden_merito_integrante_*` → `personas`.
   - `dim_etiquetas_*` → `etiquetas`.

---

## 1b. Decisiones ya tomadas (Jorge, 1 dic 2026)

- **No se usa más nada legacy.** Todo código nuevo o corregido lee y escribe solo `dim_*`.
- **`padron_historico` y `padron_diff` se conservan como históricos.** Se ajustan y renombran a `dim_*` más adelante (resuelve D3 a favor de conservar la historia).
- **El resto de las tablas legacy se borra**, en una etapa posterior (fases 3, 4 y 6).
- **Importación:** se retiraron las pestañas Padrón Semanal, Bajas Consolidadas, Árbol Organigrama y Carga POU. Carga Semanal es la única vía de carga y ahora exporta el padrón procesado a Excel.
- **Permisos:** solo `admin` tiene `carga_semanal:ver` por ahora.
- **Transferencias:** se persisten en la tabla nueva `dim_transferencias_declaradas` (Sprint 31, G-J1).
- **Dotaneitor:** solo lo usaba el Padrón Semanal legacy. Hoy no levanta (le faltan tablas `ref_*`) y no hace falta para Carga Semanal. Queda para retirar en la limpieza.

---

## 1c. Regla de Jorge D1: titular y reemplazante R (3 dic 2026, fuera del MVP)

No confundir con la decisión de diseño D1 de la sección 2 (tipo de clave). Esta es la regla del estado "Titular cesa" del flujo de cargos.

- Un cargo con reemplazante (R) tiene un titular y otro cargo R que lo cubre mientras el titular no está.
- Cuando el titular vuelve, quedan los dos cargos activos y las dos personas trabajando.
- Si uno de los dos se va, el otro queda como titular, y el cargo R pasa a ser un cargo sin R.
- Hay que vigilar cuando un titular se va: en ese momento el cargo R se convierte en cargo sin R.
- Queda para después del MVP. Para el MVP no se modela ni se automatiza. Antes de implementarlo hay que definir cómo se ocupa un cargo reemplazante (R).

---

## 2. Decisiones de diseño a tomar (bloquean el plan)

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| D1 | Tipo de clave en el mundo `dim_*` | (a) claves naturales (`cuil`, `codigo_cargo`, `sigla`, `codigo_registro`) como hoy; (b) volver a UUID en todo | **(a)**. Ya es lo que usan `dim_cargos`, `dim_personas` y `dim_efectores` y los procesadores semanales. Hay que actualizar la regla 1 del contrato. |
| D2 | Borrado lógico | (a) `activo` / `fecha_hasta` como hoy; (b) agregar `deleted_at` en todas | **(a)**. Hay que actualizar la regla 2 del contrato y documentarla por tabla. |
| D3 ✅ | Histórico del padrón | (a) `dim_carga_padron_snapshot` acumula una foto por sesión y reemplaza a `padron_historico`; (b) renombrar `padron_historico` a `dim_padron_historico` y conservar sus 239.815 filas | Decidir. `padron_historico` es la única fuente con historia previa a la carga semanal nueva, que tiene 1 sesión. Si la historia vieja no hace falta, (a). |
| D4 | Datos legacy sin equivalente | (a) se descartan, como se decidió para concursos en el Sprint 32; (b) se migran a `dim_*` | Decidir por entidad: `bajas`, `padron_diff`, `baja_sial_*`, `kpis_dotacion_snapshot`. |
| D5 | Catálogo de puestos | (a) `dim_tipos_cargos` + `dim_especialidades` + `dim_lista_puestos` reemplazan a `puestos_cargo` + `especialidades_puesto`; (b) renombrar los legacy | Decidir. `dim_lista_puestos` está vacía y `puestos_cargo` lo usa el Dotaneitor. |
| D6 | `escalafones` | (a) se absorbe en `dim_carreras.escalafon`; (b) `dim_escalafones` | Decidir. Hoy `cargos`, `codigos_registro` y `dim_solicitudes_alta` la referencian con FK. |
| D7 | Momento | (a) post-MVP, como dice el Sprint 32; (b) adelantar una parte al MVP del 18 dic | **(b) solo para las fases 0, 1, 2 y 5**, que son de bajo riesgo. Las fases 3, 4 y 6 quedan post-MVP. |

---

## 3. Clasificación de tablas legacy

La columna **Uso** indica en qué módulos de la API aparece la tabla, según `git grep`. Es orientativa: la auditoría de cada fase la confirma.

### A. Reemplazadas por `dim_*`: se eliminan cuando el código deja de usarlas

| Tabla | Reemplazo | Uso en código | Fase |
|---|---|---|---|
| `concursos`, `concursos_cph`, `concursos_ceetps`, `concursos_cph_desiertos`, `sorteos_jurado`, `inscriptos_concurso`, `ordenes_merito`, `orden_merito_integrantes`, `jornadas_sorteo` | `dim_concurso*` | 12–15 módulos y 111 llamadas en web | 3 |
| `inscriptos_ceetps`, `miembros_jurado_ceetps`, `designaciones_historial_ceetps` | `dim_inscripto_ceetps`, `dim_miembro_jurado_ceetps`, *(ninguno para el historial)* | `concursos-ceetps` | 3 |
| `jornada_sorteo_concursos`, `miembros_jurado_sorteados`, `etiquetas_concurso_cph`, `etiquetas_concurso_ceetps`, `etiquetas_baja` | — o `dim_etiquetas_concurso` | **ninguno fuera del schema**, 0 filas | 2 |
| `hospitales` | `dim_efectores` | ~20 módulos y el Dotaneitor | 4 |
| `codigos_registro`, `escalafones` | `dim_carreras` (depende de D6) | ~15 módulos y el Dotaneitor | 4 |
| `puestos_cargo`, `especialidades_puesto` | `dim_tipos_cargos`, `dim_especialidades`, `dim_lista_puestos` (depende de D5) | ~10 módulos y el Dotaneitor | 4 |
| `personas` | `dim_personas` | ~25 módulos, incluidos `dim-concursos-*` y `retenciones` | 4 |
| `cargos` | `dim_cargos` | ~30 módulos, incluidos `cargos`, `retenciones` y `padron` | 4 |
| `ocupaciones` | `dim_puestos` + `dim_actividad_hechos` | ~18 módulos | 4 |
| `padron_snapshots`, `padron_diff`, `padron_incidencias`, `padron_historico` | `dim_carga_*` + `dim_incidencias` (depende de D3) | `padron`, `bajas`, `incidencias`, `kpis`, `dotacion` | 4 |
| `bajas`, `baja_sial_snapshots`, `baja_sial_registros`, `baja_sial_diffs` | `dim_incidencias` + `dim_puestos.fecha_hasta` (depende de D4) | `bajas`, `bajas-sial`, `incidencias` y otros | 4 |
| `kpis_dotacion_snapshot` | `dim_carga_kpis_periodo` | `kpis`, `dotacion`, `padron` | 4 |
| `pou_cargas`, `pou_especialidad_mapeo` | `dim_pou_decreto_cargas`, `dim_pou_decreto_mapeo` | `pou` | 4 |
| `usuario_siglas` | `dim_usuario_efectores` | `usuarios` | 4 |
| `etiquetas_cargo` | `dim_etiquetas_cargo` | `autorizaciones`, `etiquetas` | 4 |

### B. Sin equivalente: se reutilizan y se renombran a `dim_*` tras auditarlas

| Tabla | Renombre propuesto | Notas |
|---|---|---|
| `etiquetas` | `dim_etiquetas` | Las referencian `dim_etiquetas_*` por FK |
| `roles`, `permisos`, `role_permisos`, `role_jerarquias` | `dim_roles`, `dim_permisos`, `dim_role_permisos`, `dim_role_jerarquias` | RBAC. `dim_usuarios` → `roles` |
| `notificaciones` | `dim_notificaciones` | Es polimórfica: revisar los valores de `origen_tipo` |
| `tareas_pendientes` | `dim_tareas_pendientes` | Ídem con `referencia_tipo` |
| `concursos_asignados` | `dim_concursos_asignados` | `ESTRUCTURA_BD.md` la marca como "no cambia"; solo se renombra |
| `areas_programaticas`, `cesacs`, `unidades_fijas_apayc` | `dim_areas_programaticas`, `dim_cesacs`, `dim_unidades_fijas_apayc` | Confirmar si siguen vigentes con `dim_organigrama` |
| `regimenes` | `dim_regimenes` | Usado por `padron`; confirmar que sigue vigente |
| `jcat_cargo_jefatura` | `dim_jcat_cargo_jefatura` | Usado por organigrama y el Dotaneitor |
| `ref_abreviaturas_tecnicas`, `ref_abreviaturas_titulo`, `ref_conectores_minuscula`, `ref_correcciones_lit_puesto`, `ref_sufijos_ordinales` | `dim_ref_*` | El Dotaneitor las lee por SQL directo |

---

## 4. Plan por fases

Antes de cada fase destructiva se crea una **rama Neon** de `ep-crimson-band` como respaldo. Es instantánea y se puede restaurar. Todo cambio de schema va como migración Prisma versionada, según la regla 6 del contrato.

### Fase 0 — Documentación y decisiones (bajo riesgo)
- Resolver D1 a D7.
- Documentar las 23 tablas `dim_*` faltantes en `ESTRUCTURA_BD.md` y `Contrato_Datos.md`.
- Actualizar las reglas 1 y 2 del contrato según D1 y D2.
- **Listo cuando** cada tabla de la base aparece en `ESTRUCTURA_BD.md` con su destino (A, B o `dim_*` vigente).

### Fase 1 — Respaldo y migraciones base
- Crear una rama Neon de respaldo con un nombre fechado.
- Verificar que `_prisma_migrations` de `ep-crimson-band` está al día con `prisma/migrations`: tiene 72 filas, contra la carpeta del repo.
- Confirmar que nada en `.env`, Render ni Docker apunta a `ep-damp-river` antes de borrarla.

### Fase 2 — Eliminar tablas muertas (bajo riesgo)
- Afecta las 5 tablas de la categoría A que tienen 0 filas y ningún uso fuera del schema: ~~`jornada_sorteo_concursos`~~ (eliminada), `miembros_jurado_sorteados`, `etiquetas_concurso_cph`, `etiquetas_concurso_ceetps` y `etiquetas_baja`.
- Pasos: quitar los modelos y sus relaciones inversas del schema, crear la migración `DROP TABLE` y correr `prisma generate` y el build de API y web.
- `jornadas_sorteo` y `jornada_sorteo_concursos`: ✅ eliminadas el 11/12 junto con la pantalla.

### Fase 3 — Concursos legacy (Sprint 32, FASES 6 y 7)
- Sigue el plan ya documentado en `SPRINT_32_BD_reestructuracion_dim.md`. Agustín reapunta el frontend a `dim-concursos-*` y después se borran los módulos y las tablas legacy.
- Agregado de este diseño: antes del DROP, repuntar las FKs de `dim_concurso_*`, `dim_inscripto_*`, `dim_miembro_jurado_*` y `dim_orden_merito_integrante_*` de `personas` a `dim_personas.cuil`, o dejarlas sin FK según D1. Si no, la fase 4 queda bloqueada.
- **Post-MVP.**

### Fase 4 — Entidades núcleo (la de mayor trabajo)
El orden va de las hojas al centro, para que cada paso solo dependa de lo ya migrado:
1. **Catálogos:** `hospitales` → `dim_efectores`, `codigos_registro`/`escalafones` → `dim_carreras`, `puestos_cargo`/`especialidades_puesto` → catálogo `dim_*` (D5, D6). Incluye repuntar las FKs de `dim_usuarios` y `dim_solicitudes_alta`.
2. **Personas:** `personas` → `dim_personas`.
3. **Cargos y ocupación:** `cargos` → `dim_cargos` y `ocupaciones` → `dim_puestos`/`dim_actividad_hechos`. Requiere eliminar el puente `cargo_id_sistema` y los `concurso_legacy_id`.
4. **Padrón, bajas y KPIs:** `padron_*`, `bajas`, `baja_sial_*` y `kpis_dotacion_snapshot` (D3, D4).
5. **Resto:** `pou_cargas`, `pou_especialidad_mapeo`, `usuario_siglas` y `etiquetas_cargo`.

Cada paso migra el código de API, web y Dotaneitor, incluidos los 36 archivos de la API con `$queryRaw`/`$executeRaw` y el SQL directo del Dotaneitor. Pasa build y tests y recién después elimina el modelo legacy.
- **Post-MVP.** Toca `cargos`, `retenciones`, `padron` y `kpis`, que son los mismos módulos que cierra la Semana 3 del Sprint 31.

### Fase 5 — Renombrar tablas reutilizadas (categoría B)
- Por cada tabla: cambiar `@@map("x")` a `@@map("dim_x")` y crear la migración `ALTER TABLE x RENAME TO dim_x`, que no mueve datos.
- El código Prisma no cambia porque usa nombres de modelo. Sí hay que corregir:
  - el SQL crudo de la API (`$queryRaw`) que nombra la tabla;
  - el SQL directo del Dotaneitor (`ref_*`, `jcat_cargo_jefatura`).
- **Listo cuando** `git grep -w <tabla_vieja>` no devuelve nada fuera de las migraciones.
- Puede hacerse antes del MVP si se aprueba D7(b), una vez cerrada la Semana 3 del Sprint 31 para no chocar en `schema.prisma`.

### Fase 6 — Eliminación final y borrado de `ep-damp-river`
- Crear una rama Neon de respaldo.
- Hacer el `DROP` de las tablas de la categoría A restantes, en orden de FKs.
- Verificar que el schema cumple la regla `dim_*` con esta consulta, que debe devolver solo `_prisma_migrations`:
  ```sql
  select tablename from pg_tables where schemaname='public' and tablename not like 'dim\_%';
  ```
- Borrar `ep-damp-river` del proyecto Neon, con aprobación explícita.

---

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Conflictos en `schema.prisma` con la Semana 3 del Sprint 31, que ahora está en curso | No tocar el schema hasta que se mergee esa semana. `schema.prisma` es archivo compartido y requiere avisar a Agustín. |
| SQL crudo y Dotaneitor que nombran tablas | Hacer un `git grep -w` por tabla antes de cada rename o drop, en `apps/` y `services/` |
| Pérdida de historia del padrón | Resolver D3 antes de la fase 4.4 y crear una rama Neon antes del DROP |
| Diferencia de claves (uuid frente a natural) al repuntar FKs | Resolver D1 primero. Repuntar con columnas nuevas, backfill y luego drop de la columna vieja, en tres migraciones |
| Datos que cambian entre el análisis y la ejecución | Los conteos de este documento son del 1 dic. Recontar al inicio de cada fase |
