# Sprint 32 — Cierre de la migración a `dim_*` (plan reestructurado)

> **Estado:** plan reestructurado el 23/12/2026 (Jorge + Kiro). Reemplaza el plan del 1 al 11/12, que se escribió antes de los cambios de las últimas tres semanas.
> **Documento de referencia:** `SPRINT_32_DISENO_cierre_dim.md` (clasificación de tablas, decisiones D1 a D7, riesgos). Sus cifras son del 1/12.
> **Objetivo:** que en Neon quede solo `dim_*` (más `_prisma_migrations`) y que el código no lea ni escriba ninguna tabla legacy.
> **Reglas fijas:**
> - Todo lo legacy se descarta y todo apunta a `dim_*`. No se migra historia de concursos (las tablas están vacías).
> - `padron_historico` y `padron_diff` se conservan como historia (D3).
> - Antes de cada DROP o migración destructiva: rama Neon de respaldo y CSV en `.agents/backups/`. Sin OK de Jorge no se borra nada.
> - `schema.prisma` es compartido con Agustín: avisarle antes de tocarlo.
> - No pushear mientras corre un Actualizador o la Carga Semanal.

---

## 1. Qué cambió desde que se escribió el plan

| Antes (1 al 11/12) | Hoy (23/12) |
|---|---|
| Era post-MVP, "después del 18/12" | El MVP pasó. El sprint entra completo. D7 queda resuelta: se hace todo. |
| 110 tablas, 91 migraciones | 111 tablas (56 `dim_*`, 54 legacy), 102 migraciones |
| Tablas legacy de concursos con datos por decidir | Todas con 0 filas: se borran sin migrar nada |
| Bajas y Retenciones por migrar | Las pantallas se eliminaron. Las reemplazan las pestañas de Incidencias. Falta sacar el código de API que las respaldaba |
| Padrón legacy por reemplazar | Carga Semanal es la única vía. Faltan módulos `padron/*` que todavía lean `padron_*` |
| Concursos CEETPS por reapuntar (Agustín) | Wizard 1 a 5 y listado ya sobre `dim_*`. Quedan pantallas y servicios viejos que leen `concursos_ceetps` |
| Sin gestión de incidencias ni vencimientos | `dim_incidencias` (Bajas sin concurso, Retenciones, Vencimientos), `dim_alertas_vencimiento`, `dim_actualizador_*` |
| Organigrama sin datos reales | Prototipo sobre `dim_organigrama`; hay 13 nodos con 2+ vacantes y 6.667 personas sin nodo |

### Legacy con filas (pg_stat da conteos desactualizados; recontar con `count(*)` al empezar cada bloque)
`padron_diff` 444k · `padron_historico` 239k · `baja_sial_registros` 94k · `baja_sial_diffs` 31k · `cargos` ~61,7k · `ocupaciones` ~53,3k · `personas` ~49,7k · `bajas` 5.259 · `padron_incidencias` 3.227 · `especialidades_puesto` 1.920 · `kpis_dotacion_snapshot` 492 · `puestos_cargo` 396 · `role_permisos` 219 · `etiquetas` 114 · `hospitales` 77 · `permisos` 54 · `cesacs` 52 · `padron_snapshots` 42 · `notificaciones` 25 · `pou_especialidad_mapeo` 18. El resto de las legacy tiene 0 filas.

### Dependencias que bloquean los DROP (verificado en Neon el 23/12)
**23 FKs de `dim_*` hacia legacy** (hay que repuntarlas antes de borrar el destino):
- `personas` ← `dim_concurso_cph`, `dim_concurso_ceetps`, `dim_inscripto_*`, `dim_miembro_jurado_*`, `dim_orden_merito_integrante_*`.
- `puestos_cargo` ← `dim_concurso_cph`, `dim_concurso_ceetps`, `dim_solicitudes_alta`.
- `codigos_registro` ← `dim_concurso_cph`, `dim_solicitudes_alta`.
- `hospitales` ← `dim_usuarios`, `dim_solicitudes_alta`.
- `roles` ← `dim_usuarios`, `dim_alertas_vencimiento`.
- `etiquetas` ← `dim_etiquetas_cargo`, `dim_etiquetas_concurso`, `dim_etiquetas_solicitud_alta`.
- `escalafones`, `especialidades_puesto`, `bajas` ← `dim_solicitudes_alta`.

**14 FKs de legacy hacia `dim_usuarios`** (`bajas`, `cargos`, `concursos`, `concursos_cph_desiertos`, `padron_snapshots`, `pou_cargas`, `sorteos_jurado`, `tareas_pendientes`, `usuario_siglas`, `concursos_asignados`). Desaparecen solas al borrar esas tablas.

### Uso de legacy en el código (conteo aproximado de referencias `prisma.<modeloLegacy>`)
- **API:** `concursos-cph` 86, `bajas` 39, `cargos` 20, `ordenes-merito` 15, `solicitudes-alta` 14, `puestos-cargo` 12, `kpis` 11, `concursos` 7, `shared/derivarCargosConduccion.ts` 5, `etiquetas` 5. Con 1 a 3 referencias: `notificaciones`, `concursos-ceetps`, `usuarios`, `puestos`, `hospitales`, `escalafones`, `codigos-registro`, `actualizadores`. Además, 20 archivos con SQL crudo sobre tablas legacy.
- **Web:** 17 archivos de `cargos`, 10 de `concursos-cph`, 8 de `concursos-ceetps`, 3 de `personas`, 3 de `actualizadores`, más sueltos en `reportes`, `organigrama`, `kpis`, `dotacion`, `shared`. Hay que separar, uno por uno, los que son realmente legacy de los que ya apuntan a `dim_*` con un nombre de ruta parecido.
- Los módulos `dim-concursos-cph` (18), `dim-concursos-ceetps` (3) y `dim-incidencias` (3) todavía tocan modelos legacy. Eso también hay que sacarlo.

---

## 2. Decisiones previas (Jorge)

Se mantienen las del 1/12: no se usa más nada legacy; `padron_historico` y `padron_diff` se conservan; Carga Semanal es la única vía de carga; las transferencias se guardan en `dim_transferencias_declaradas`.

Quedan por resolver, con la recomendación de Kiro:

| # | Decisión | Recomendación |
|---|---|---|
| D1 | Clave de las tablas `dim_*` | Claves naturales (`cuil`, `codigo_cargo`, `sigla`), como ya es hoy. Actualizar la regla 1 del contrato. |
| D2 | Borrado lógico | `activo` / `fecha_hasta`, como hoy. Actualizar la regla 2 del contrato. |
| D4 | `bajas`, `baja_sial_*`, `padron_incidencias`, `kpis_dotacion_snapshot` | Historia que ya no usa ninguna pantalla: exportar a CSV y borrar. Si alguna se quiere conservar, renombrarla `dim_*` como `padron_historico`. Decidir por tabla. |
| D5 | Catálogo de puestos y especialidades | `dim_tipos_cargos` + `dim_especialidades` reemplazan a `puestos_cargo` + `especialidades_puesto`. Ya los usa el flujo nuevo. |
| D6 | `escalafones` y `codigos_registro` | Se absorben en `dim_carreras`. |
| D8 (nueva) | ¿Algo sigue escribiendo en `cargos`, `ocupaciones`, `personas`? | Verificarlo con la API en marcha (triggers y logs). Si nada escribe, se congelan y se borran. |

---

## 3. Bloques de trabajo

El orden va de menor a mayor riesgo. Cada bloque termina con build, tests y OK de Jorge antes del DROP.

### Bloque 0 — Base y decisiones
- [ ] Resolver D1, D2, D4, D5 y D6 (D8 resuelta abajo).
- [x] Recontar filas con `count(*)` (28/12): 54 tablas legacy, 35 con datos. Mayores: `padron_diff` 444.169, `padron_historico` 239.815, `baja_sial_registros` 94.268, `cargos` 61.675, `ocupaciones` 53.301, `personas` 49.725, `baja_sial_diffs` 31.775, `bajas` 5.259. Las 19 tablas de concursos y satélites, `tareas_pendientes`, `usuario_siglas`, `etiquetas_cargo` y `concursos_asignados` están en 0.
- [x] **D8 (28/12):** nada escribe hoy en las tablas legacy de datos. Última escritura: `cargos` 01/12, `bajas` 26/11, `ocupaciones` 19/11, `personas` 15/11. Siguen activas `etiquetas` y `notificaciones` (categoría B: se renombran). Todavía hay código que podría escribir (`bajas.service.ts`, ABM de `puestos-cargo`, `autorizaciones`, `usuarios` → `usuario_siglas`, `cargos/subEstado.repo.ts`, `shared/derivarCargosConduccion.ts`): se saca en el bloque de cada uno.
- [x] Respaldo (28/12): rama Neon `respaldo-pre-sprint32-20261228` (`br-wild-pine-aen9ts0c`, sin cómputo) y CSV comprimidos de las 35 tablas con datos en `.agents/backups/sprint32_2026-12-28/` (66 MB, con `_indice.txt`).
- [ ] Avisar a Agustín: `schema.prisma` y CEETPS.

**Estado del Bloque 1 al 28/12:** la web todavía llama a endpoints legacy de concursos desde 8 archivos (`useConcursosCph`, `ConcursoCphWizard`, `ConcursosListaTab`, `useConcursosCeetps`, `useCeetpsWizard`, `ConcursoCeetpsWizard`, `useBandejaGestion`, `AutorizacionesPage`). En la API, los modelos legacy de concursos se usan sobre todo en `concursos-cph/` (inscriptos 34, servicio 24, sorteo 13), `ordenes-merito` 14, `kpis` 5 y `bajas` 5. Siguen registradas las rutas `/concursos`, `/concursos-cph`, `/concursos-ceetps` y `/ordenes-merito`.

### Bloque 1 — Concursos legacy (DROP sin migrar datos)
Tablas vacías: `concursos`, `concursos_cph`, `concursos_ceetps`, `concursos_cph_desiertos`, `sorteos_jurado`, `inscriptos_concurso`, `inscriptos_ceetps`, `ordenes_merito`, `orden_merito_integrantes`, `miembros_jurado_ceetps`, `miembros_jurado_sorteados`, `designaciones_historial_ceetps`, `etiquetas_concurso_cph`, `etiquetas_concurso_ceetps`, `etiquetas_baja`.
- [ ] Repuntar las FKs `dim_concurso_*`, `dim_inscripto_*`, `dim_miembro_jurado_*` y `dim_orden_merito_integrante_*` desde `personas` a `dim_personas.cuil` (tres migraciones: columna nueva, backfill, drop de la vieja) o dejarlas sin FK según D1. Lo mismo con `puestos_cargo` y `codigos_registro` (según D5 y D6).
- [ ] Reapuntar la web: 18 archivos de `concursos-cph` y `concursos-ceetps` más las pantallas viejas de CEETPS (detalle de cargo y persona, kanbans, autorizaciones viejas).
- [ ] Cinco funciones del wizard CEETPS viejo sin equivalente: importar inscriptos, documentación de inscriptos, "no apto" con historial, cantidades del jurado, corregir tipo. Decidir si se hacen en `dim-concursos-ceetps` o se descartan.
- [ ] Borrar los módulos `concursos/`, `concursos-cph/` y `concursos-ceetps/` y sacar de `dim-*` las referencias a modelos legacy.
- [ ] Quitar modelos del `schema.prisma`, migración `DROP TABLE` en orden de FKs, `prisma generate`.
- [ ] Limpiar `packages/types`: `ConcursoCph`, `ConcursoCeetps`, `Concurso`, `SaltoOmConcurso` y enums legacy.
- **Listo cuando:** `git grep` de los modelos y rutas legacy de concursos no devuelve nada, y los wizards CPH y CEETPS pasan una prueba manual en local.

### Bloque 2 — Bajas, padrón y KPIs
- [ ] `bajas`: sacar el servicio y rutas que quedaron sin pantalla (39 referencias). `dim_solicitudes_alta.baja_id` se repunta a la incidencia correspondiente.
- [ ] `padron/*`, `baja_sial_*`, `padron_incidencias`, `padron_snapshots`: borrar los servicios que leen estas tablas. Conservar `padron_historico` y `padron_diff` (D3) y renombrarlos a `dim_*`.
- [ ] `kpis`: pasar a `dim_carga_kpis_periodo` (11 referencias) y borrar `kpis_dotacion_snapshot` y `cargos-indicadores.service.ts`.
- [ ] `ordenes-merito`: reescribir sobre `dim_orden_merito_*` o borrar si no tiene pantalla.
- **Listo cuando:** ningún módulo de `bajas/`, `padron/`, `kpis/` ni `ordenes-merito/` nombra una tabla legacy.

### Bloque 3 — Catálogos y personas
- [ ] `hospitales` → `dim_efectores` (repuntar `dim_usuarios` y `dim_solicitudes_alta`).
- [ ] `codigos_registro`, `escalafones` → `dim_carreras`.
- [ ] `puestos_cargo`, `especialidades_puesto` → `dim_tipos_cargos`, `dim_especialidades` (módulo `puestos-cargo/`, 12 referencias).
- [ ] `personas` → `dim_personas`.
- [ ] `usuario_siglas` → `dim_usuario_efectores`; `etiquetas_cargo` → `dim_etiquetas_cargo`.
- Antes de cada paso: `git grep -w <tabla>` en `apps/` y `services/` (API, web y Dotaneitor), incluido el SQL crudo.

### Bloque 4 — Cargos y ocupaciones (el de mayor riesgo)
- [ ] `cargos` → `dim_cargos`: módulo `cargos/` (20 referencias), `shared/derivarCargosConduccion.ts` y la triangulación POU, que todavía lee `cargos`.
- [ ] `ocupaciones` → `dim_puestos` y `dim_actividad_hechos`.
- [ ] Eliminar el puente `dim_cargos.cargo_id_sistema` y los `concurso_legacy_id`.
- [ ] `pou_cargas` y `pou_especialidad_mapeo` → `dim_pou_decreto_*` (el mapeo tiene 18 filas: copiarlas antes).
- **Listo cuando:** la API arranca y pasa los tests sin ningún modelo de `cargos`, `ocupaciones` ni `personas`.

### Bloque 5 — Renombrar lo que se queda (sin equivalente `dim_*`)
`etiquetas`, `roles`, `permisos`, `role_permisos`, `role_jerarquias`, `notificaciones`, `tareas_pendientes`, `concursos_asignados`, `areas_programaticas`, `cesacs`, `unidades_fijas_apayc`, `regimenes`, `jcat_cargo_jefatura` y las cinco `ref_*`.
- [ ] Revisar primero cuáles siguen vigentes (por ejemplo `cesacs`, `unidades_fijas_apayc`, `regimenes`). Las que no, se borran.
- [ ] `@@map("dim_x")` y migración `ALTER TABLE x RENAME TO dim_x` (no mueve datos).
- [ ] Corregir el SQL crudo de la API y del Dotaneitor que nombra la tabla.
- **Listo cuando:** `git grep -w <tabla_vieja>` no devuelve nada fuera de `prisma/migrations`.

### Bloque 6 — Cierre
- [ ] Rama Neon de respaldo.
- [ ] Verificar que esta consulta devuelve solo `_prisma_migrations`:
  ```sql
  select tablename from pg_tables where schemaname='public' and tablename not like 'dim\_%';
  ```
- [ ] Documentar las `dim_*` que faltan en `ESTRUCTURA_BD.md` y `Contrato_Datos.md` (23 al 1/12, más `dim_alertas_vencimiento`, `dim_actualizador_*`, `dim_concurso_documento`, `dim_ceetps_jefatura_base`), y actualizar las reglas 1 y 2 del contrato.
- [ ] Borrar la base `ep-damp-river`, con aprobación explícita y confirmando antes que nada la usa (`.env`, Render, Docker).

---

## 4. Quién hace qué
- **Jorge:** bloques 0, 2, 3, 4, 5 y 6, y la parte de API del bloque 1.
- **Agustín:** parte web del bloque 1 (reapuntar CPH y CEETPS) y revisión de lo que toque CEETPS.
- **Kiro (con Jorge):** ejecución de los bloques que Jorge indique, siempre con backup previo y OK antes de cada DROP.

## 5. Riesgos
| Riesgo | Mitigación |
|---|---|
| Conflictos en `schema.prisma` | Avisar a Agustín, un bloque por vez, commits chicos |
| SQL crudo y Dotaneitor que nombran tablas | `git grep -w` por tabla antes de cada rename o drop, incluido `services/` |
| Algo escribe en `cargos` o `personas` sin que lo sepamos | D8: verificarlo antes del bloque 4 |
| Pérdida de historia | Rama Neon + CSV de cada tabla con datos antes del DROP |
| Cambiar las FKs de `personas` (uuid) a `cuil` | Tres migraciones: columna nueva, backfill, drop de la vieja |
| Producción en uso durante las migraciones | No migrar durante un Actualizador ni la Carga Semanal; probar primero contra una rama Neon |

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
