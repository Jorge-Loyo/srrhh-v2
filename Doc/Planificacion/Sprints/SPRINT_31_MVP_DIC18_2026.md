# Sprint 31 — MVP Entrega 18 de Diciembre 2026

> **Empezar por [Estado al 14/12](#estado-al-1412--manda-sobre-las-secciones-anteriores)**: lo hecho desde el 11/12, lo que falta para el 18 y el deploy. [Estado al 11/12 (noche)](#estado-al-1112-noche) sigue valiendo para lo hecho antes. El [Traspaso Jorge ↔ Agustín (2 dic)](#traspaso-jorge--agustín-2-dic) y lo que sigue quedan como historia.

> **Deadline:** 18 de diciembre de 2026
> **Equipo:** Jorge (Backend) + Agustín (Frontend)
> **Capacidad:** ~6h/día por dev = 12h/día equipo
> **Días disponibles:** 19 días hábiles (1 dic → 18 dic)
> **Rama:** `jorge` → merge a `main` al cerrar cada semana

---

## Estado al 14/12 — manda sobre las secciones anteriores

`jorge` = `origin/main` = `Jorge-Loyo/main` (`ae4b98a`). Base de datos: la de laboratorio, con 91 migraciones aplicadas (la última, `20261231000000_dim_alertas_vencimiento`).

### Deploy (decisión del 14/12)

- **Base:** se cambió de base de datos en Neon y la clave quedó rotada (X-2 resuelto). Producción usa la base de **laboratorio**, que es la que está probada: ya no se copia el laboratorio a otra base.
- **Antes de abrir a los usuarios:** `prisma migrate status` sin pendientes contra esa base, y revisar que no queden datos de prueba (concursos, cargos o usuarios creados en las pruebas).

### Hecho del 12 al 14/12

| Tema                         | Qué quedó                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Carga Semanal                | Padrón del 13-12 cargado y verificado (sesión `cd1f9b1f`). El cargo de un puesto que sale del padrón sin baja queda Vacante. El designado de un concurso (CPH y CEETPS) que aparece en el padrón ocupa el cargo si está libre, es del mismo efector y carrera, y la actividad es nueva (empezó después de creado el concurso). El concurso se finaliza y la incidencia de puesto nuevo se resuelve: 25 concursos con la regla. |
| Concursos                    | Botón "Mis efectores" en la bandeja `/cargos/concurso`.                                                                                                                                                                                                                                                                                                                                                                        |
| Personas                     | `/personas` con el formato de `/cargos`: el detalle se abre en un panel lateral sobre `dim_*` (datos, cargos, concursos donde fue designada, cadena de mando, roles SIAL). `/personas/:id` redirige al panel.                                                                                                                                                                                                                  |
| Tablero y Dotación (Agustín) | KPIs, distribución de cargos, áreas programáticas y tarjetas de Bajas e Indicadores de cargos sobre `dim_*`. Dotación MSGC corregida. Pantalla de error propia.                                                                                                                                                                                                                                                                |
| Incidencias                  | Cambios de campos sin falsos positivos y más rápido (Agustín). El aviso de Vencimientos ya no dice "1 días".                                                                                                                                                                                                                                                                                                                   |
| Limpieza                     | Eliminados Mi kanban viejo, Gestión concursos (kanban viejo), la API vieja de padrón y de Bajas SIAL, el módulo de presentación y los endpoints de Retenciones. Permisos: quedan solo los reales (55). Las acciones de baja y retención usan las pestañas de Gestión de Cargos (`tab:baja-cargo`, `tab:cobertura-vacantes`). La limpieza de `sync-cargos-msgc` queda retirada: borraba tablas en uso.                          |

### Falta para el 18/12

1. **Prueba de punta a punta en el navegador (X-4):** alta por baja, etapa 1 con un Supervisor (Joel Estrada) y con SGRASV (AlexisJeremias), transferencias, retenciones, operaciones de la POU, Actualizador de Cargos y una alerta de Vencimientos real.
2. **Deploy el 17/12 a la tarde** sobre la base de laboratorio (ver arriba).
3. **Test de `kpisDotacion` (Agustín):** "el CTE real del sistema se puede importar y no trae parámetros" falla desde `a028897` (tarda 5,3 s; puede ser el límite de 5 s del test).
4. **Decisiones abiertas:** qué operaciones de D2 se muestran en la demo; X-14 (el Actualizador corre en local).

El enganche CEETPS con el padrón (punto 3 del 11/12) quedó hecho. D10 (quién escribe en el laboratorio) pasa a ser la regla de producción: toda escritura sobre la base lleva backup previo.

### Para después del 18 (Sprint 32)

- O-12, O-17 y O-23 del organigrama.
- Regla D1 de titular y reemplazante: 5 personas volvieron de la retención y su R- sigue existiendo.
- El detalle de persona ya lee `dim_*`. Siguen pendientes las otras pantallas viejas que leen `concursos_ceetps` y la migración total a `dim_*` (ver `SPRINT_32_DISENO_cierre_dim.md`).

---

## Estado al 11/12 (noche)

`jorge` = `origin/main` = `Jorge-Loyo/main`. Neon laboratorio `ep-crimson-band`: 91 migraciones aplicadas (la última, `20261231000000_dim_alertas_vencimiento`). Las secciones de más abajo son históricas (1 al 3/12): sirven de contexto, pero sus estados quedaron viejos.

### Hecho del alcance del MVP

| Flujo            | Qué quedó (sobre `dim_*`)                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Carga de datos   | Carga Semanal: el padrón es ley. Un puesto vigente sin actividad abierta se reabre (no reusa un código ocupado); la revista de la actividad sigue al padrón; cada retención tiene su reemplazo (R- o -TTR); un período nuevo trae su propia fecha de fin; el snapshot guarda el origen de cada fila (`cargos_salud` / `bajas_salud`). O-30 resuelto: las fechas de `dim_puestos` coinciden con el padrón del 09-12 en todos los puestos. |
| Actualizadores   | Concursos: cargo de la baja (o su R-/TTR), cargo automático si la baja está en Bajas SIAL o en las semanales y la persona no tenía cargo, propuestas con aceptación para el resto. Cargos (Seguimiento MSGC): reporte de solo lectura, comparado primero por persona; reconoce R-, -TTR, `-R` y `DGAH<sigla>`; cruza concursos con la Traza por expediente.                                                                              |
| Incidencias MSGC | Pestañas revisadas y corregidas: Puestos sin cargo, Bajas sin concurso (desde 2026, sub-pestañas Con cargo / Sin cargo, acciones Pasar a No vigente y Crear cargo), Desaparición sin baja SIAL, Cambios de campos (suma puesto y especialidad), Bloqueados, Retenciones (mapa titular → cargo retenido → suplente) y Vencimientos (conducción y estructura, con alertas por rol que notifican).                                          |
| Cargos           | Retención: R-<código>, y <código>-TTR en conducción. Alta por baja con el botón "Habilitar cargos activos". Datos normalizados con el Seguimiento MSGC 06-12: 75 cargos creados, 517 personas al código del mapeo, 838 cargos sin uso borrados, estados y efectores alineados, cada jefatura con su cargo base en `dim_ceetps_jefatura_base`.                                                                                            |
| Concursos        | Wizard CPH etapas 1 a 5 y CEETPS etapas 1 a 5 (Agustín, 11/12) sobre `dim_concurso`. Etapa 1: la editan solo SGRASV y su rol hijo Supervisión de Concursos; quien no es SGRASV la deja pendiente de SGRASV; la baja ya no bloquea; un cargo CPH-G se concursa por uno igual; después de la etapa 1 solo se edita el IF de autorización. Concursos de designados ya en el padrón finalizados (137).                                       |
| Limpieza         | Eliminadas las páginas `/bajas`, `/bajas/vinculacion`, `/retenciones/*`, `/dim-incidencias/concursos` y la Jornada de sorteos (pantalla y tablas). Permisos ordenados como el menú; sin el permiso de la Incidencias vieja.                                                                                                                                                                                                              |

### Falta para el 18/12

1. **Prueba de punta a punta en el navegador (X-4):** Carga Semanal con un padrón nuevo, alta por baja, etapa 1 con un Supervisor y con SGRASV, transferencias, retenciones, operaciones de la POU, Actualizador de Cargos y una alerta de Vencimientos real.
2. **Deploy:** rotar la clave de Neon (X-2); copiar el laboratorio limpio a producción (decisión del 3/12) revisando antes que no queden datos de prueba.
3. **Enganche CEETPS con el padrón (Agustín → Jorge):** al cargar el padrón, el designado de un concurso CEETPS debería dejar el cargo ocupado, como ya pasa en CPH (`CEETPS_MODULO_SOBRE_DIM.md`, sección 4).
4. **Decisiones abiertas:** qué operaciones de D2 se muestran en la demo; D10 (laboratorio compartido); O-12, O-17 y O-23 del organigrama; X-14 (entorno de la API: el Actualizador corre en local).

### Estado de las decisiones y preguntas

| #                | Estado al 11/12                                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| D6               | ✅ Resuelto: ninguna actividad guarda el número de carrera como código de cargo; `dim_cargos.estado` tiene solo Vigente, En validación y No vigente. |
| D10              | ⏳ Sigue abierto: quién escribe en el laboratorio y cuándo.                                                                                          |
| D11              | ✅ Resuelto (3/12) y reforzado: la carga alinea la revista de la actividad con el padrón.                                                            |
| X-11             | ✅ Actualizador de concursos subido y aplicado (última corrida 11/12).                                                                               |
| X-12             | ✅ Diferencias con el mapeo MSGC normalizadas con el Seguimiento 06-12 (lo que queda en el reporte es dato real, no de código).                      |
| O-12, O-17, O-23 | ⏳ Pendientes de Jorge (organigrama).                                                                                                                |

### Para después del 18 (Sprint 32)

Pantallas viejas que todavía leen `concursos_ceetps` (vacía): detalle de cargo y de persona, kanbans, autorizaciones viejas y varios servicios. Regla D1 de titular y reemplazante (cuando el titular cesa). Migración total a `dim_*` y borrado de tablas legacy (ver `SPRINT_32_DISENO_cierre_dim.md`, sección "Avance al 11/12").

---

## Alcance

| Módulo                         | Funcionalidades                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Procesamiento                  | Carga cargos semanales · bajas semanales · POU ocupación · norma POU · árbol salud                                 |
| Incidencias                    | Nuevos puestos sin cargo · nuevas bajas sin concurso · desaparición sin baja SIAL · cambios de campos · bloqueados |
| Creación/Modificación de Cargo | Ejecución POF/POU · POU · estructura · transferencias                                                              |
| Gestión de Cargos              | Alta por Baja · Retención de Cargo · Cobertura de Dotación                                                         |

**Post-MVP (no entra):** designación SIAL · KPIs informativos · Reportes, Dotación (pestaña Legacy) y Bajas → Vinculaciones sobre `dim_*` · alertas de vencimiento · reglas finas de sub-estados de concursos fuera de la etapa 1.

**Cambio de alcance (3/12, Jorge):** el **wizard de concursos CPH/CEETPS sobre `dim_concurso` entra en el MVP** (abrir con "Ver", designar con CUIL, solapas, transformar el cargo en la etapa 1). **Prioridad del MVP:** flujo de carga de datos, cargos y concursos con el esquema `dim_*`. Lo demás, aunque hoy lea legacy, va después del 18.

---

## Estado al 3/12 (tarde)

`jorge` local = `ba5a17b` (sin push; `origin/jorge` = `origin/main` = `50e7c0e`). Base: Neon laboratorio `ep-crimson-band`, 74/74 migraciones aplicadas.

### Documentos de inicio de concursos (rama `feat/documentos-inicio-concursos`, sin push)

La pestaña "Cobertura de vacantes" pasa a llamarse **"Documentos de inicio de concursos"** (misma ruta `/cargos/alta-por-baja`, mismo permiso `tab:cobertura-vacantes`). Ya no lista las bajas pendientes de SIAL: lista lo que se gestiona desde el sistema (tabla nueva `dim_gestiones_concurso`).

- **Columnas:** Fecha, Tipo, Documento de origen, Código de cargo, Puesto, Efector, Carrera, Especialidad, Concurso, Estado y Descargar. Filtros por efector, carrera y estado.
- **Cuatro tipos y su documento de origen:** Alta por baja = el EE de baja. Retención de cargo = el documento respaldatorio (el código del cargo es el `R-`). Cobertura de dotación = `dim_puestos.doc_respald_alta` del puesto. Ampliación = el expediente de la solicitud de alta de cargo.
- **Cuándo se registra:** alta por baja, retención y cobertura se registran en la misma transacción que el concurso. La ampliación se registra cuando el director autoriza la acción de alta de cargo (alta nueva siempre; Pasar POU a POF y Modificar POU solo si el cargo queda vacante). Si el cargo está ocupado no hay concurso: la persona pasa al cargo nuevo y no se registra gestión.
- **Descargas:** ampliación = PDF de la solicitud (lo arma la API). Resto = "Gestión" y "Autorización", armados en el navegador con `exportConcursoDocs.ts` desde datos dim (`GET /api/v1/dim-gestiones-concurso/:id/documentos`). "Autorización" queda deshabilitado hasta que existe la fecha de autorización.
- **Tabla vacía hoy:** la migración no hace backfill. Se llena con las gestiones nuevas.
- **Migración `20261222000000_dim_gestiones_concurso`: escrita, SIN aplicar.** Se aplica con el OK de Jorge.
- **Pregunta abierta para Jorge:** tras confirmar una gestión el sistema sigue yendo a `/cargos/concurso`. Se mantuvo el comportamiento actual. ¿Queremos que vuelva a esta tabla?
- **Fase 2:** migrar "Baja de cargo" a `dim_*` y recién ahí borrar el módulo bajas legacy y el modo legacy de `NuevaBajaPage`. No se tocaron.
- **Vacantes de cobertura sin documento de alta:** de 2.290 vacantes (`dim_cargos` Vigente, sub-estado Vacante) solo 261 (11,4 %) llegan a un `doc_respald_alta` (9 por actividad, 261 por `dim_mapeo_cargo.id_sial_rol`, 5 por `dim_concurso.id_sial_rol_baja`, unión = 261). Las otras 2.029 generan la gestión con documento de origen vacío.

### Hecho el 3/12

| Tema                              | Qué quedó                                                                                                                                                                                                                                           | Dónde                                                                |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Comisiones                        | Función eliminada (nos enteramos por el padrón semanal). Cadena de mando sobre `dim_*`                                                                                                                                                              | `feat/quitar-comisiones-cadena-mando-dim`, mergeado                  |
| Personas                          | Fecha de alta = `dim_personas.salud_1er_cargo` (respaldo: puesto); especialidad principal = `dim_personas.especialidad`                                                                                                                             | `799fb84`                                                            |
| D2: operaciones sobre cargos      | Pasar POU a POF, Eliminar, Modificar POU, Editar Estructura y alta nueva sobre `dim_cargos`. Ninguna crea cargo de más. Selector del wizard sobre `dim_cargos`. Cadena director → SGRAVS. Migraciones `20261219000000` y `20261219000100` aplicadas | `1ecdb18`..`ba5a17b`                                                 |
| Pestaña del navegador             | "DGAYDRH - Gobierno de la Ciudad de Buenos Aires"                                                                                                                                                                                                   | `19add2a`                                                            |
| Datos: concursos                  | 2 CPH sin etapa → etapa 1; 137 "q-desierto" → `no_iniciado`, etapa 1; 274 concursos duplicados unificados (quedó el del Actualizador, con expediente)                                                                                               | `.agents/backups/2026-12-03_dim_concurso_*`                          |
| Datos: códigos de actividad       | 2.499 códigos corregidos al mapeo MSGC (mismo número con otro prefijo, o carrera en lugar de código)                                                                                                                                                | `.agents/backups/2026-12-03_actividad_antes_fix_codigos_faciles.csv` |
| Datos: modalidad                  | POU = solo `CPH-G-*` y `R-CPH-G-*` (7.015); el resto POF (46.558). 1.384 corregidos                                                                                                                                                                 | `.agents/backups/2026-12-03_dim_cargos_modalidad_antes.csv`          |
| Datos: situación de revista (D11) | Normalizada a `activo` / `retencion de cargo` / `comision` en `dim_puestos` y `dim_actividad_hechos` (16.299 filas)                                                                                                                                 | `.agents/backups/2026-12-03_D11_*`                                   |

### Tanda chica de D2 (rama `tanda-d2-cargos-alta`, antes del deploy a los testers)

| Tema                                   | Qué quedó                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permiso del selector de `/cargos/alta` | `GET /api/v1/dim-incidencias/cargos` acepta `dim_incidencias:ver` o `solicitudes-alta:crear`, esto último solo con `universo=pou\|estructura`. Sin `universo` y el resto de `/dim-incidencias` siguen pidiendo `dim_incidencias`. Director, editor, concursales_cph y alta_cargo ven la lista del wizard y no ven la pestaña Incidencias. No se tocaron permisos en la base.                                                                                                        |
| N+1 del alta nueva                     | `crearAltaNuevaDimTx` crea primero todos los cargos, resuelve puesto/especialidad una vez y llama a `crearDimConcursosParaCargosTx` una sola vez con todos los códigos (antes una vez por cargo, ~600 consultas con 50 cargos). El test de costo acota ≤ 3 consultas por cargo y exige un solo insert de concursos con 20 y 25 cargos.                                                                                                                                              |
| Vínculo jefatura ↔ base                | `bajas-salud` no pasa a Vacante un cargo base de `dim_ceetps_jefatura_base` mientras su jefatura tiene fila abierta en `dim_actividad_hechos` (helper `basesConJefaturaOcupada`, 2 consultas por lote). Si la jefatura se libera, el base sigue la regla normal. Los demás procesos que escriben `dim_cargos` (`cargos-salud`, retenciones, D2, transferencias) no recalculan Ocupado/Vacante sobre cargos existentes, así que no hizo falta tocarlos. EG no tiene base y no entra. |
| Jefaturas que no se concursan          | `esCargoNoConcursable` (`ENF-J`, `TEC-J`, `SGAII-J`, `EG-J` y `EG-`) se aplica en: el helper por lote de concursos, `crearDimConcursoDesdeBaja`, `crearConcursoDimTx` (rechaza con 400), la incidencia `baja_gestionable` de `bajas-salud` y la incidencia `puesto_nuevo_gestionable` de `cargos-salud`. `CPH-J-*` sigue concursándose. El Actualizador (importa concursos de archivos) no se tocó.                                                                                 |

Pruebas: tests nuevos `dim-cargos-permiso-selector`, `jefatura-base` y casos nuevos en `alta-concursos-automaticos`; `operaciones-cargo-alta` ajustado (un insert por lote en vez de uno por cargo). Suite completa de la API: 1919 pasan; fallan 5 de `scripts/sync-cargos-msgc/limpieza.test.ts` (ya fallaban antes de esta tanda) y 1 de `crPorCarrera` que pasó sola (timeout de 5 s bajo carga). `tsc` API: 98 errores (igual que la base). `tsc` web: 0.

### Reglas decididas el 3/12

- **POU:** un cargo POU es siempre `CPH-G-*` o `R-CPH-G-*` (G = guardia). Pasar de POU a POF = el POU pasa a "No vigente" y se crea un POF nuevo; la persona pasa al nuevo.
- **"No vigente":** un cargo que deja de estar en validación pasa a "No vigente". Eliminar en la modificación de la POU = "No vigente". La modificación de la POU puede borrar y crear cargos, por puesto y especialidad.
- **Repartición:** es del puesto. Solo los cargos de estructura y conducción guardan la suya en `dim_cargos_reparticion`; si alguien ocupa el cargo, manda la del padrón.
- **Autorizaciones:** SGRAVS aprueba todo; el director interviene antes si cambia efector o carrera, si el cargo tiene concurso abierto, y siempre en el alta nueva (director → SGRAVS).
- **Concursos en etapa 1:** se puede transformar el cargo (efector, carrera, especialidad; ej. ENF → ENF-ATP), con autorización. Al completar la etapa 1 se puede cambiar el efector del cargo en `dim_cargos`.
- **"q-desierto":** concurso suspendido que vuelve a no iniciado al declararse desierto: etapa 1.
- **C1:** para el MVP solo se ajustan los sub-estados de la etapa 1; los demás conservan la etapa declarada.
- **Alertas de vencimiento:** manda `dim_cargos.periodo_hasta` (post-MVP).
- **Códigos MSGC:** manda el mapeo (numeración y prefijo); las cargas futuras usan el código del mapeo.
- **Duplicados:** no puede haber dos cargos iguales ni dos concursos abiertos con el mismo cargo. Si el expediente de baja es distinto, son dos cargos distintos.
- **Historial de un cargo:** el de Personas → "Historial de roles SIAL" (no se crea tabla nueva).
- **Producción:** la base de producción se reemplaza por una copia del laboratorio.

### En curso

- **Datos MSGC** (rama `msgc-renumeracion`): renumerar la actividad al mapeo MSGC (unos 16.900 casos) con dry-run y OK de Jorge antes de escribir; procesadores de la carga con código del mapeo y situación de revista normalizada; M4 (385 actividades abiertas sin cargo: buscar en el mapeo e informe de vigentes/no vigentes); X-7 (sacar la validación POU de la transferencia); X-6 (conservar los nodos del organigrama creados a mano hasta que aparezcan en el Árbol); D1 documentado para el Sprint 32.

### Falta (MVP)

1. **Wizard de concursos sobre `dim_concurso`** (después de MSGC): "Ver" abre el concurso (A1), designar con CUIL (A2), solapas CPH/CEETPS (A3), `dim-concursosCph.calc.ts` con "q-desierto" en el paso 1, transformación del cargo en la etapa 1, y los 37 cargos CEETPS ENF con dos concursos (cada uno con su cargo ENF-ATP).
2. **Tanda chica de D2:** permiso del selector (`GET /dim-incidencias/cargos` exige `dim_incidencias:ver`; director, editor y concursales_cph no lo tienen) y el alta de muchos cargos sin consulta por cargo (N+1). El rol `alta_cargo_5cda3b3` (el que va a usar `/cargos/alta`) necesita `solicitudes-alta:crear`.
3. **Fechas (O-30):** script con dry-run y respaldo para `dim_puestos` (hoy solo están bien las de fin de las bajas).
4. **"Baja sin concurso" y borradores** todavía usan el buscador legacy.
5. **Pruebas de punta a punta antes del deploy** (paso a paso con Jorge): Carga Semanal (X-4), Árbol y POU (D3, coordinado con Agustín), transferencia completa (D4), Retenciones, operaciones de D2 y alta con el selector nuevo, Actualizadores, wizard de concursos.
6. **Deploy:** rotar la clave de Neon, copiar la base del laboratorio a producción, push a `jorge-loyo`, probar.

### Después del 18 (Sprint 32)

KPIs, Reportes, Dotación (Legacy) y Bajas → Vinculaciones a `dim_*`; alertas de vencimiento desde `dim_cargos.periodo_hasta` y `GET /notificaciones` sin escritura; sub-estados de concursos flujo por flujo; titular y reemplazante (D1); totales de la norma POU; Pasar POU a POF en detalle; observaciones del organigrama y R-01 con Negocio; borrar tablas legacy (salvo `padron_historico` y `padron_diff`).

**CEETPS desenganchado de lo legacy (11/12, Agustín):** el módulo CEETPS usa solo `dim_*` en lo que tiene ruta: listado, wizard de etapas 1–5 y autorizaciones nuevas. La bandeja y `/dim-incidencias/concursos` navegan con el id de `dim_concurso`; `/concursos/ceetps/:id` lleva al wizard. El wizard y el detalle viejos (`ConcursoCeetpsWizard`, `ConcursoCeetpsDetail` y sus componentes) siguen en el código sin ruta: no se borran todavía. En laboratorio `concursos_ceetps` está vacía (0 filas) y `dim_concurso` tiene 898 concursos CEETPS, todos con `dim_concurso_ceetps`.

**Pendiente (Sprint 32): pantallas viejas que muestran concursos CEETPS.** El detalle de cargo (`/cargos/:id`), el detalle de persona, los kanbans `/tareas/kanban-sgrasv` y `/tareas/kanban-supervisor`, las autorizaciones viejas (`ReferenciaCeetps`) y los servicios de cargos, bajas, POU, padrón, KPIs, etiquetas, bandeja, solicitudes de alta y corregir tipo siguen leyendo `concursos_ceetps`, que está vacía. No se pueden conectar a `dim_concurso` cambiando solo la consulta: el código del cargo viejo no coincide con ningún código `dim` (ni directo, ni por `codigo_legacy` ni por `codigo_cargo_mapeo`). El único puente es el `id_sial_rol` del ocupante, que alcanza a 396 de 898 concursos y no sirve para cargos vacantes. Se resuelven migrando cada pantalla entera a `dim_cargos` / `dim_personas`. Tampoco están en `dim` cinco funciones del wizard viejo: importar inscriptos desde Excel, documentación de inscriptos, "no apto" con historial de designaciones, cantidades del jurado y corregir tipo. La documentación de inscriptos, el historial de designaciones y las cantidades del jurado necesitan migración (no hay dónde guardarlos en `dim_*`); Negocio decide si van.

---

## Estado actual (2/12)

Actualizado 2026-12-02 (noche): semanas 1 y 2 cerradas; semana 3 cerrada en código, con decisiones abiertas. `origin/main` = `origin/jorge` = `316a342`.

| Módulo                         | Backend                                                                                                                                                                                                              | Frontend                                                                             | Qué falta                                                                                                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Carga semanal (5 procesadores) | ✅ completo. Fechas `DD/MM/AAAA` y número de serie Excel en una sola función (`procesadores/fecha.ts`). B-12: índice único + 2.099 duplicadas borradas en laboratorio. B-19: fechas de baja reparadas en laboratorio | ✅ revisión, aprobar/rechazar, errores y origen por archivo; export Excel del padrón | Revisar los datos de producción antes del deploy (ver checklist)                                                                                                                           |
| Incidencias dim                | ✅ endpoints. B-13 corregido y probado con dos padrones reales                                                                                                                                                       | ✅ 5 pestañas + detalle de bloqueados                                                | Migraciones en producción                                                                                                                                                                  |
| Creación de cargos             | ✅ G-J1 a G-J3. X-5: el código de cargo de una transferencia sigue el formato de su carrera y reutiliza el cargo si el puesto ya lo tiene                                                                            | ✅ G-A1 cerrado; G-A2 verificado salvo la detección con una carga real               | Aprobar una solicitud de alta no se probó; operaciones sobre cargos existentes (D2): reglas aprobadas e implementadas en backend, falta probarlas con datos reales y aplicar 2 migraciones |
| Alta por Baja                  | ✅ crea `dim_concurso` por un solo camino (B-17); buscador sobre `dim_cargos` (por ID SIAL ROL, expediente de baja, DNI/CUIL)                                                                                        | ✅ asistente probado                                                                 | "Baja sin concurso" y borradores siguen con el buscador legacy (deuda)                                                                                                                     |
| Retención de Cargo             | ✅ todo en `dim_*` (B-16, decisión de Jorge): listados y acciones por `codigoCargo`; migración `20261218000300` aplicada                                                                                             | ✅ G-A4 verificado con la versión anterior                                           | Re-verificar en pantalla con el contrato nuevo (ver "Cambio de contrato de Retenciones")                                                                                                   |
| Cobertura de Dotación          | ✅                                                                                                                                                                                                                   | ✅ probada con carrera 23                                                            | Origen "Retención de Cargo" del asistente (G-A5)                                                                                                                                           |
| Actualizadores (nuevo)         | ✅ Concursos CPH/CEETPS: diff + aplicar, validación de baja SIAL, mapeo MSGC cargado (52.555 filas)                                                                                                                  | ✅ pestaña en Importación (solo admin)                                               | Subir los dos Excel y confirmar con las bajas ya reparadas; revisar 19.420 diferencias de códigos MSGC                                                                                     |

---

## Alcance acordado para el 18/12 (3 dic) — manda sobre el resto del documento

Solo el MVP, con `dim_*` de punta a punta. Todo lo demás queda para después, aunque hoy lea legacy (KPIs, Reportes, Dotación, Vinculaciones, alertas).

| Flujo          | Incluye                                                                                    | Pendiente de Jorge                                                                                    | Pendiente de Agustín                   |
| -------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Carga de datos | Carga Semanal, Actualizadores de concursos, Incidencias MSGC                               | Fechas (script O-30)                                                                                  | Probar con escritura                   |
| Cargos         | Alta (POF y Estructura), operaciones de la POU, Alta por Baja, transferencias, retenciones | Operaciones de la POU y alta sobre `dim_*` (en curso)                                                 | Probar con escritura; POU cuando avise |
| Concursos      | Wizard CPH y CEETPS sobre `dim_concurso`: abrir con "Ver", designar con CUIL, solapas      | Todo el backend (arranca al terminar la POU); estado de los `q-desierto` y `dim-concursosCph.calc.ts` | Parte de pantalla                      |

**Reglas:** avisar a Jorge antes de cualquier prueba con escritura en laboratorio. No tocar los 309 cargos con dos concursos abiertos (los está revisando). Producción, cuando Jorge avise.

**Entornos (Jorge, 3/12):**

- El MVP se muestra sobre **laboratorio**.
- Producción va a ser una **copia de laboratorio, una vez limpio**. Lo que hoy figura como producción es una base de testing, igual que el resto: estamos en desarrollo.
- Por eso, lo que quede de las pruebas en laboratorio pasaría a producción: revertir siempre.
- Reemplaza el "Checklist de deploy a producción" y el deploy del "Día de cierre" como condición para el 18.

**Concursos:** según Jorge, se pueden probar desde el 4/12.

**Hecho el 3/12 (Agustín):** los desiertos se dibujan en el paso 1 y se sacaron de la app los slides con cifras de ejemplo (sección en Reportes y ruta `/presentacion`; el código queda en `modules/presentacion`, sin acceso).

## Traspaso Jorge ↔ Agustín (2 dic)

> Integra el antiguo `SPRINT_31_TRASPASO_JORGE.md` (de Agustín, 2/12) con lo que hizo Jorge el 2/12. Lo que escribe en una base, borra datos o va a producción se hace solo con OK de Jorge. Si algo de acá no coincide con el código, vale el código.

### 1. Antes de empezar

- `git fetch origin`. Hoy `origin/main` = `origin/jorge` = `316a342`: no hay nada pendiente de mergear entre las dos ramas.
- Levantar la API **reconstruyendo y regenerando Prisma** (hay columnas nuevas): `docker compose up -d --build api` o, sin Docker, `pnpm --filter @srrhh/api dev` desde WSL.
- No empujar a `Jorge-Loyo/main` (producción) sin cumplir el checklist de deploy.
- Correr `vitest` y `tsc` de a uno y desde el checkout principal: en los worktrees sobre `/mnt/c` se cuelgan (I/O de WSL sobre `C:\` + antivirus).

### 2. Urgente

**2.1 Fechas de Carga Semanal — ✅ resuelto en código y en laboratorio.**

- Código: `procesadores/fecha.ts` (Agustín, `eed7c3f`) es la única función de fechas de los procesadores; Jorge le sumó el número de serie de Excel (B-19). `bajas-salud` y `cargos-salud` ya no pisan una `puesto_hasta` existente (COALESCE).
- Datos de laboratorio reparados el 2/12 con `apps/api/scripts/corregir_fechas_bajas_salud.ts` y el archivo `Bajas_salud_20261122.xlsx`: 15.832 `dim_puestos.puesto_hasta`, 15.832 en el snapshot de la sesión `fa3e1a5d…`, 2 actividades con fecha invertida y 29 llevadas a la fecha exacta. Re-dry-run: todo en 0. Respaldo: `.agents/backups/2026-12-02_B19_*.csv`.
- `dim_actividad_hechos` ya tenía la fecha exacta en 16.032 de las 16.104 bajas; 72 solo tienen actividades posteriores a la baja y no se tocaron.
- **Producción: sin revisar.** Antes del deploy, correr el script en modo dry-run contra producción con su archivo de bajas.

**2.2 Concursos en el wizard — ⏳ decisión pendiente.** `concursos` (legacy) tiene 0 filas y `dim_concurso` 2.046; el wizard usa `/api/v1/concursos-cph|ceetps` (legacy), así que "Ver" en Gestión de Concursos da "No se encontró el concurso". Opciones para el 18/12: (a) solo listados y detalle, ocultando "Ver"; (b) wizard básico sobre `dim_*`; (c) esperar al Sprint 32.

### 3. Resuelto

| Bug                    | Qué era                                                                                                   | Commit                                                                                                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-12                   | Incidencias de baja duplicadas                                                                            | `1b09d7e` (Agustín) + índice único `20261218000000` (Jorge). En laboratorio se borraron las 2.099 copias (ninguna con concurso); respaldo `.agents/backups/2026-12-02_dim_incidencias_antes_B12.csv`                  |
| B-13                   | Desaparición daba 500 y comparaba cargas de distinto tipo                                                 | `1b09d7e`                                                                                                                                                                                                             |
| B-15                   | Incidencias sin especialidad/código; `dim_cargos.estado` con dos vocabularios                             | `1b09d7e` + vocabulario único (`shared/dimCargoEstados.ts`); 30 filas normalizadas con `apps/api/scripts/normalizar_estados_dim_cargos.sql`. Hoy: `Vigente`/`En validación` + `Ocupado`/`Vacante`                     |
| B-16                   | Retenciones sobre legacy                                                                                  | Primero listados (`c9cf260`, `87e32e1`); luego todo en `dim_*` por decisión de Jorge (FEAT-004, migración `20261218000300`). Se borró `retenciones-listados-dim.unit.test.ts`, que probaba los servicios reemplazados |
| B-17                   | La baja con concurso no creaba `dim_concurso`                                                             | `74050da` + buscador y wizard dim (Jorge, migración `20261218000200`)                                                                                                                                                 |
| B-18                   | Concursos dim sin puesto ni especialidad                                                                  | `1b09d7e`                                                                                                                                                                                                             |
| B-19                   | Fechas de baja mal guardadas                                                                              | Ver 2.1                                                                                                                                                                                                               |
| B-20, B-21, B-23, B-24 | POU a POF/Modificar/Editar; Iniciar concurso; alta aprobada sin `dim_concurso`; código viejo en retención | `2023e3e`, `74050da`, `bfe521a` + `08131e0`, `5f83c0e`                                                                                                                                                                |
| B-22                   | Copias de incidencias de la carga del 01/12                                                               | Borradas junto con B-12                                                                                                                                                                                               |
| G-J3 (parte)           | El cargo de una Estructura queda en el `codigo_repa` del nodo                                             | `0cb31ec`                                                                                                                                                                                                             |
| X-5                    | Código de cargo de una transferencia                                                                      | La carrera declarada define el formato (`20261218000100`); si el puesto ya tiene cargo se reutiliza (cargo ≠ puesto)                                                                                                  |

**También cambió:** se eliminó la API `/api/v1/incidencias` y las pantallas viejas (`2fb68da`, `effb671`); Importación usa el modal del sistema; Organigrama: reemplazo atómico de `dim_organigrama`, ocupación desde `dim_puestos` (vacantes en laboratorio 840 → 288). Inventario O-01 a O-27 en "Organigrama — inventario de hallazgos".

### 4. Lo que queda

| Tema                | Estado / qué se necesita                                                                                                                                                                                                                                                                                                                                                                              | Quién                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| B-14 / X-2          | Rotar la clave de Neon. **Pospuesto por Jorge** para desarrollo; obligatorio antes de producción                                                                                                                                                                                                                                                                                                      | Jorge                     |
| D2                  | Pasar POU a POF, Eliminar, Modificar cargo POU y Editar Estructura: **reglas aprobadas por Jorge (`.agents/tasks/d2-operaciones-cargo/reglas.md`) e implementadas** (rama `d2-operaciones-cargo`). Aprobar actúa sobre el cargo original en `dim_cargos` y ya no crea un cargo de más. Decisión de Jorge: no se bloquean, se hacen funcionar. Falta aplicar las migraciones y probar con datos reales | Jorge + Agustín + Negocio |
| D6                  | `dim_actividad_hechos.codigo_cargo`: medido el 2/12, **49.019 filas tienen código de cargo real, 16.233 tienen el código de carrera** ("24", "37", "23"… sobre todo residentes/suplentes) y 56 nulas. Decidir si se completa con el código real                                                                                                                                                       | Jorge                     |
| X-6 / D8            | ✅ Decidido (Jorge, 3/12): los nodos creados/editados a mano se conservan hasta que aparezcan en el Árbol oficial. Se marcan con `dim_organigrama.origen = 'manual'` (migración `20261220000000_dim_organigrama_origen`, escrita y **sin aplicar**)                                                                                                                                                   | Jorge                     |
| X-7 / D9            | ✅ Decidido (Jorge, 3/12): se saca la validación POU de la confirmación de transferencias. La validación POU queda solo en las operaciones de la POU (D2)                                                                                                                                                                                                                                             | Jorge                     |
| D11                 | ✅ Decidido (Jorge, 3/12): los datos ya están normalizados a `activo` / `retencion de cargo` / `comision` y los procesadores de carga guardan siempre esos valores                                                                                                                                                                                                                                    | Jorge                     |
| D10                 | Quién usa el laboratorio y cuándo                                                                                                                                                                                                                                                                                                                                                                     | Jorge + Agustín           |
| Transferencias      | Probar declarar → carga con el CUIL → "apareció en padrón" → confirmar                                                                                                                                                                                                                                                                                                                                | Jorge + Agustín           |
| Árbol y POU         | Probar su carga (reemplazan tablas completas: coordinar antes)                                                                                                                                                                                                                                                                                                                                        | Jorge + Agustín           |
| Organigrama         | O-12, O-17, O-18, O-23, O-24, O-25                                                                                                                                                                                                                                                                                                                                                                    | Jorge                     |
| Retenciones         | ✅ Re-verificado en pantalla en solo lectura (2/12) y D5 resuelto (3/12). Falta la prueba con escritura                                                                                                                                                                                                                                                                                               | Agustín                   |
| Actualizadores      | Confirmar la carga de concursos y decidir las 19.420 diferencias de códigos MSGC                                                                                                                                                                                                                                                                                                                      | Jorge                     |
| Herramientas viejas | `scripts/sync-cargos-msgc` (5 tests en rojo; no conoce `dim_*` y borra datos: no ejecutar) y `padron.service.ts:4621` (`prisma.solicitudAlta`, modelo inexistente): archivar con la limpieza de legacy                                                                                                                                                                                                | Jorge                     |

### 5. Estado de las pruebas (2/12 noche, `316a342`)

- Áreas tocadas (transferencias, bajas, retenciones, alta por baja, POU, organigrama, carga semanal, dim-incidencias, fechas): 20 archivos, 212 tests en verde.
- `tsc`: API 98 errores preexistentes (antes 128), ninguno en archivos del merge; web 0.
- Sin probar con escritura: "Descartar" e "Iniciar concurso" desde Incidencias, y rechazar una carga.

### 6. Preguntas de Agustín — respuestas

| #   | Pregunta                                                                  | Respuesta                                                                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | ¿En qué bugs trabaja Jorge? ¿Algo sin subir?                              | B-12..B-19, X-5 y B-16/B-17 reconciliados con lo de `main` y subidos (`316a342`). Nada sin subir                                                                                                                                                                   |
| 2   | ¿Se cargaron archivos en producción?                                      | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |
| 3   | Fechas: ¿recargar o reparar?                                              | Reparar: script B-19 aplicado en laboratorio. Producción pendiente (dry-run primero)                                                                                                                                                                               |
| 4   | Concursos el 18/12: ¿a, b o c?                                            | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |
| 5   | ¿Bloqueamos las cuatro operaciones de D2?                                 | No. Jorge quiere que funcionen: las cuatro operaciones actúan sobre `dim_cargos` en la rama `d2-operaciones-cargo` (pendiente de integrar)                                                                                                                         |
| 6   | ¿Se rotó la clave de Neon?                                                | No. Pospuesto para desarrollo; se rota antes de producción                                                                                                                                                                                                         |
| 7   | ¿Se borran las copias de B-22?                                            | Sí: 2.099 borradas el 2/12 con respaldo                                                                                                                                                                                                                            |
| 8   | ¿Cuándo usa el laboratorio? ¿Pruebas con escritura y revertir?            | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |
| 9   | Diferencias entre el traspaso y el código                                 | (a) `dim_actividad_hechos.codigo_cargo` no tiene la carrera en casi todas las filas: solo en 16.233 de 65.308 (ver D6). (b) Retenciones ya no usa id legacy para las acciones (B-16 completo en `dim_*`). (c) Las fechas se leen con una sola función (`fecha.ts`) |
| 10  | ¿El Árbol más reciente incluye las 17 reparticiones de O-12?              | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |
| 11  | ¿De dónde sale el vínculo cargo ↔ CeSAC / unidad fija (O-17)?             | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |
| 12  | ¿Está bien que la carga del Árbol pise el nombre de los efectores (O-23)? | ⏳ Pendiente de Jorge                                                                                                                                                                                                                                              |

---

## Calendario

```
         LUN        MAR        MIÉ        JUE        VIE
────────────────────────────────────────────────────────────
Sem 1    1 dic      2 dic      3 dic      4 dic      5 dic
         [──────── SEMANA 1: PROCESAMIENTO Y CARGA SEMANAL ────────]
         Jorge: procesadores          Agustín: UI carga semanal
                                                    REVIEW ✓ 30min

Sem 2    8 dic      9 dic      10 dic     11 dic     12 dic
         [──────────── SEMANA 2: MÓDULO DE INCIDENCIAS ────────────]
         Jorge: endpoints incidencias  Agustín: páginas incidencias
                                                    REVIEW ✓ 30min

Sem 3    15 dic     16 dic     17 dic     18 dic
         [────── SEMANA 3: GESTIÓN DE CARGOS ──────]  CIERRE
         Jorge: backend cargos         Agustín: frontend cargos
                                       REVIEW ✓ 30min  DEPLOY+DEMO
```

---

## Semana 1 — Procesamiento y Carga Semanal (1–5 dic)

**Objetivo:** Los 5 procesadores funcionan con archivos reales. La UI permite revisar y aprobar por sesión.

### Jorge — Backend

| #    | Tarea                                                                    | Días | Estado |
| ---- | ------------------------------------------------------------------------ | ---- | ------ |
| P-J1 | Auditar y corregir `cargos-salud.ts` — validaciones, errores, edge cases | 1    | ✅     |
| P-J2 | Auditar y corregir `bajas-salud.ts`                                      | 0.5  | ✅     |
| P-J3 | Auditar y corregir `ocupacion-pou.ts`                                    | 0.5  | ✅     |
| P-J4 | Auditar y corregir `pou-decreto.ts`                                      | 0.5  | ✅     |
| P-J5 | Auditar y corregir `arbol.ts`                                            | 0.5  | ✅     |
| P-J6 | Verificación end-to-end con archivos reales de los 5 tipos               | 1    | ✅     |

**Archivos:** `apps/api/src/modules/carga-semanal/procesadores/` (todos) · `carga-semanal.service.ts` · `carga-semanal.routes.ts`

### Agustín — Frontend

| #    | Tarea                                                                                      | Días | Estado |
| ---- | ------------------------------------------------------------------------------------------ | ---- | ------ |
| P-A1 | `CargaSemanalPage` — estados de error por tipo, loading, feedback claro al usuario         | 1    | ✅     |
| P-A2 | `CargaSesionRevisionPage` — tabla de diferencias por procesador, acciones aprobar/rechazar | 2    | ✅     |
| P-A3 | Smoke test visual con sesión real (subir archivo → ver diff → aprobar)                     | 1    | ✅     |

**Archivos:** `apps/web/src/modules/carga-semanal/pages/CargaSemanalPage.tsx` · `CargaSesionRevisionPage.tsx` · `hooks/useCargaSemanal.ts`

### Bugs encontrados y corregidos en Semana 1

| Commit    | Archivo                       | Bug                                                                                                       | Fix                                                                                          |
| --------- | ----------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `a5907b7` | `CargaSesionRevisionPage.tsx` | `extraerResumen` leía `informe.nuevos` en lugar de `informe.organigramas.nuevos` / `informe.pou.nuevos`   | Corregidas las rutas de lectura del informe                                                  |
| `efd09b4` | `ocupacion-pou.ts`            | No calculaba totales de dotación/activos/vacantes                                                         | Agregado `totales` al resumen sumando todas las filas                                        |
| `d73b74d` | `CargaSemanalPage.tsx`        | Columnas `Filas` y `Usuario` sobraban en historial                                                        | Eliminadas                                                                                   |
| `d9f225e` | `bajas-salud.ts`              | `dim_personas.activo = false` en bulk sin verificar otros puestos activos                                 | Cruzar contra `dim_actividad_hechos.fechaHasta = null` excluyendo puestos del archivo actual |
| `51a459d` | `pou-decreto.ts`              | Clave compuesta `sigla\|perfil\|especialidad` superaba `VarChar(50)` de `dim_carga_diffs`                 | `.slice(0, 50)` al construir la clave del diff                                               |
| `bfea144` | `procesadores/index.ts`       | Al confirmar, `marcarSesionCompletada` sobreescribía el informe del preview perdiendo el resumen por tipo | Merge del informe previo antes de marcar completado                                          |

### Entregado por Agustín en semana 1 (frontend)

- **P-A1** `CargaSemanalPage`: validación de archivos antes de subir (no Excel, sin tipo, repetidos), errores con reintento, confirmación al aprobar/descartar. Historial con todos los archivos y el tipo de cada uno (B-5).
- **P-A2** `CargaSesionRevisionPage`: aprobar/rechazar con resumen, paneles de error/completado, selectores de resolución solo en Cargos (B-6), tarjeta de modificados por puestos únicos (B-2b), `dim_personas` colapsado como "datos de contacto actualizados" (B-3), cada pestaña filtra por su archivo (B-1).
- **P-A3** Smoke test con `Cargos_salud_20260913.xlsx` + `Bajas Salud.xlsx` (9.002 diffs) en Neon laboratorio: subir → ver diff → descartar. Además, **"Aprobar y aplicar" probado de punta a punta** con `Bajas Salud.xlsx` (sesión completada): cambió 14 puestos de fondo y `bajas_exist` en 15.019, 20 personas, 1 actividad y 1 cargo, y generó 1.963 incidencias duplicadas (ver B-12). Se hizo respaldo previo de las columnas tocadas y se **revirtió laboratorio al estado exacto anterior** (0 diferencias, mismos conteos).
- **Bugs propios corregidos en el smoke test:** `useCargaDiffs` pedía `limit=2000` (el backend acepta 500 → 400), ahora pagina; pedía los diffs mientras la sesión estaba `procesando` y quedaban incompletos; los `select` de `archivos` de las sesiones no devolvían `id`.

### Bugs encontrados por Agustín (smoke test semana 1) — pendientes backend

| #    | Caso                                | Archivo                          | Descripción                                                                                                       | Decisión                                                                                                                                                                           |
| ---- | ----------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-1  | Diffs sin origen                    | `schema.prisma` + procesadores   | `dim_carga_diffs` no tiene columna de origen → pestaña Bajas y Cargos muestran los mismos contadores              | Agregar `archivo_carga_id` (FK a `dim_carga_archivos`, nullable) en `dim_carga_diffs`. Migración + pasar `archivoId` al crear diffs en cada procesador. Agustín filtra por esa FK. |
| B-2  | Tarjeta aCerrar inflada             | `bajas-salud.ts`                 | `aCerrar` cuenta todas las filas con `cargoHasta`, no solo las que tienen actividad abierta → 2.598 vs 1.387 real | Cambiar a `aCerrar = idsConActividadAbierta.size` en el resumen                                                                                                                    |
| B-2b | Tarjeta modificados inflada         | `cargos-salud.ts`                | El informe cuenta filas de diff (N por campo), el front cuenta claves únicas → 688 vs 626                         | El informe ya usa `.length` sobre diffs individuales; Agustín debe contar claves únicas en el front                                                                                |
| B-3  | 3.380 diffs dim_personas            | `cargos-salud.ts`                | Son ruido (teléfono/mail/nombre con formato variable). No deben mostrarse en revisión                             | No mostrar `dim_personas` en el panel de revisión. Agustín los oculta o colapsa como "datos de contacto: N actualizados"                                                           |
| B-4  | Orden paginación no único           | `carga-semanal.service.ts`       | `orderBy` sin `id` como último criterio → filas pueden saltearse en bordes de página                              | Agregar `{ id: 'asc' }` al `orderBy` de `listDiffsService`                                                                                                                         |
| B-5  | Historial tipo/archivo no coinciden | `carga-semanal.service.ts`       | `sesion.tipo` = primer tipo con preview; `archivos[0]` puede ser otro archivo                                     | Documentado. Agustín muestra todos los archivos de la sesión, no solo `archivos[0]`                                                                                                |
| B-6  | bajas ignora resoluciones           | `bajas-salud.ts`                 | Intencional: bajas solo escriben `puesto_hasta`/`motivo_baja`, no hay conflicto nuevo/actual                      | Confirmar a Agustín: dejar selectores desactivados en pestaña Bajas                                                                                                                |
| B-7  | Preview falla → sesión procesando   | `procesadores/index.ts`          | `despacharPreview` ya llama `marcarSesionError` antes de relanzar → **no es bug real**                            | Sin acción                                                                                                                                                                         |
| B-8  | Buffer solo en memoria              | `carga-semanal.routes.ts`        | Ya resuelto: persiste en `tmpdir()`. 410 con mensaje claro si no está                                             | Sin acción                                                                                                                                                                         |
| B-9  | Endpoints rotos                     | `autorizaciones`, `auth`         | `/mis-pendientes` 500 · `/refresh` 404                                                                            | Deuda técnica, fuera del sprint                                                                                                                                                    |
| B-10 | Clave Neon en git                   | `docker-compose.laboratorio.yml` | La clave de Neon está commiteada                                                                                  | Rotar clave Neon + agregar archivo a `.gitignore`                                                                                                                                  |

### Tareas backend pendientes de semana 1 (surgidas del smoke test)

| #     | Tarea                                                                                          | Archivo                        | Días | Estado |
| ----- | ---------------------------------------------------------------------------------------------- | ------------------------------ | ---- | ------ |
| P-J7  | Agregar `archivo_carga_id` a `dim_carga_diffs` — migración + schema + pasar id en procesadores | `schema.prisma` + procesadores | 1    | ✅     |
| P-J8  | Fix `aCerrar` en `bajas-salud.ts` — usar `idsConActividadAbierta.size`                         | `bajas-salud.ts`               | 0.25 | ✅     |
| P-J9  | Fix orden paginación diffs — agregar `{ id: 'asc' }`                                           | `carga-semanal.service.ts`     | 0.1  | ✅     |
| P-J10 | Rotar clave Neon + sacar `docker-compose.laboratorio.yml` de git                               | `.gitignore` + Neon console    | 0.25 | ✅     |

### Criterio de éxito semana 1

- [x] Los 5 tipos de archivo se procesan sin errores con datos reales
- [x] La UI muestra diferencias y permite aprobar/rechazar por sesión (rechazar y aprobar probados con sesiones reales en laboratorio)
- [x] Los errores de procesamiento muestran mensaje claro (no 500 genérico)
- [x] Diffs tienen origen de procesador (P-J7)
- [x] Tarjetas del informe coinciden con diffs reales (P-J8)

---

## Semana 2 — Módulo de Incidencias (8–12 dic)

**Objetivo:** Las 5 vistas de incidencias muestran datos reales y son accionables.

> **Nota:** Las incidencias 1 y 2 (SIAL sin cargo, baja sin concurso) ya tienen lógica parcial en `dim-incidencias.service.ts`. Jorge las completa/corrige; las 3 nuevas (3, 4, 5) las construye desde cero.

### Jorge — Backend

| #                                                                                                                                           | Tarea                                                                                                                    | Días | Estado |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---- | ------ |
| I-J1                                                                                                                                        | Completar/corregir endpoint "nuevos puestos sin cargo" (idsialrol sin match en dim_cargos)                               | 0.5  | ✅     |
| I-J2                                                                                                                                        | Completar/corregir endpoint "nuevas bajas sin concurso"                                                                  | 0.5  | ✅     |
| I-J3                                                                                                                                        | Nuevo endpoint "desaparición del padrón sin baja SIAL" — cruce padrón anterior vs actual usando `padron_historico` denso | 1    | ✅     |
| I-J4                                                                                                                                        | Nuevo endpoint "cambios en campos del padrón" — diff de situación de revista, hospital, puesto entre snapshots           | 1    | ✅     |
| I-J5                                                                                                                                        | Nuevo endpoint "listado de bloqueados" — `estado_persona = 'Bloqueado'` con motivo                                       | 0.5  | ✅     |
| I-J6                                                                                                                                        | Verificación con padrón real — confirmar que los cruces son correctos                                                    | 0.5  | ✅     |
| **Archivos:** `apps/api/src/modules/dim-incidencias/dim-incidencias.service.ts` · `dim-incidencias.routes.ts` · `dim-incidencias.schema.ts` |

### Agustín — Frontend

| #    | Tarea                                                                                                | Días | Estado |
| ---- | ---------------------------------------------------------------------------------------------------- | ---- | ------ |
| I-A1 | `DimIncidenciasPage` — 5 pestañas (una por tipo), filtros por hospital/carrera, tabla con acciones   | 2    | ✅     |
| I-A2 | `AnalisisCargaPage` — diff visual de campos (columna anterior / columna nueva, resaltado de cambios) | 1    | ✅     |
| I-A3 | Pestaña bloqueados — tabla con motivo, acción de gestión                                             | 0.5  | ✅     |
| I-A4 | Smoke test visual con datos reales                                                                   | 0.5  | ✅     |

**Archivos:** `apps/web/src/modules/dim-incidencias/pages/DimIncidenciasPage.tsx` · `AnalisisCargaPage.tsx` · `hooks/useDimIncidencias.ts`

### Notas Semana 2

- I-J1 e I-J2 ya estaban funcionales: los procesadores `cargos-salud.ts` y `bajas-salud.ts` generan las incidencias `puesto_nuevo_gestionable` y `baja_gestionable` en `dim_incidencias`. El endpoint `GET /` las expone con filtro por `tipo`.
- I-J3, I-J4, I-J5 construidos desde cero en `dim-incidencias.service.ts` + rutas en `dim-incidencias.routes.ts`.
- Endpoints nuevos: `GET /analisis/desaparicion-sin-baja` · `GET /analisis/campos-cambiados` · `GET /analisis/bloqueados`. Todos paginados con filtros `efector` y `codigoRegistro`.
- Verificación con datos reales (sesión `2519e9fb`): 141 desapariciones sin baja · 47 cambios de campos · 129 bloqueados.
- Commit: `d7e740e`

### Entregado por Agustín en semana 2 (frontend)

- **I-A1** `DimIncidenciasPage`: 5 pestañas por tipo — Puestos nuevos sin cargo · Bajas sin concurso (listas con panel de contexto y acciones iniciar concurso / descartar, como antes) · Desaparición sin baja SIAL · Cambios de campos · Bloqueados (tablas de solo lectura sobre los endpoints `/analisis/*`). Filtros de efector y carrera comunes, paginación, estados de carga/error/vacío y mensaje claro cuando hay menos de 2 cargas completadas para comparar. Las tarjetas de arriba usan los conteos reales por tipo.
- **I-A2** Diff visual de campos en la pestaña Cambios de campos: valor anterior tachado en rojo → valor nuevo en verde, con la carga actual y la anterior comparadas a la vista. `AnalisisCargaPage` no se modificó.
- **I-A3** Pestaña Bloqueados: tabla con carrera, efector, fecha y motivo del bloqueo; al tocar una fila se abre el **detalle del puesto** (datos completos, repartición, doc. de alta) con _Copiar id_. Sin endpoint nuevo: usa los campos que ya devuelve `/analisis/bloqueados`. Si más adelante se define una acción de negocio (desbloquear, iniciar trámite) requerirá backend.
- **I-A4** Smoke test en Neon laboratorio con datos reales: Bajas sin concurso (2.099 pendientes), Puestos nuevos (0), Bloqueados (50 por página + detalle). Con una segunda carga completada (Bajas, luego revertida): Cambios de campos compara 01/12 contra 26/11 y no hay diferencias (correcto); Desaparición falla con 500 por un bug del backend (B-13). El diff rojo/verde con filas reales quedó verificado solo con respuestas simuladas porque no hay cambios de campos en los datos disponibles.
- **Limpieza:** `tsc` del frontend en 0 errores; "EE Baja"/"EE Concurso" se leían de `cph`/`ceetps` y no del concurso (se veían siempre vacíos).

### Bug de esquema encontrado en semana 2

| #    | Archivo                                                        | Descripción                                                                                                                                                                                                                                                                                                                                                           | Resolución                                                                                                                                                   |
| ---- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B-11 | `schema.prisma` + migraciones                                  | El modelo `DimIncidencia` declara `puesto VARCHAR(200)` pero ninguna migración creó la columna: `GET /dim-incidencias` daba 500 (`The column dim_incidencias.puesto does not exist`). Habría pasado igual en producción.                                                                                                                                              | Migración `20261215000000_dim_incidencias_puesto` (`ADD COLUMN IF NOT EXISTS`, nullable). Aplicada en Neon laboratorio. **Pendiente en Neon producción.**    |
| B-12 | `procesadores/bajas-salud.ts` + `schema.prisma`                | `dim_incidencias` no tiene restricción única por puesto/tipo, así que el `skipDuplicates` del `createMany` no evita nada: **cada vez que se aprueba una carga de Bajas se crean de nuevo todas las incidencias `baja_gestionable`** (laboratorio pasó de 2.099 a 4.062 con una sola aprobación). En producción se duplicarían semana a semana.                        | **Pendiente (Jorge).** Opciones: índice único parcial `(tipo, id_sial_rol)` donde `estado = 'pendiente'`, o filtrar contra las existentes antes de insertar. |
| B-13 | `dim-incidencias.service.ts` (`getDesaparicionSinBajaService`) | Con muchos puestos desaparecidos (>~32.000) `dimPuestos.findMany({ idSialRol: { in: ids }, puestoHasta: { not: null } })` falla con Prisma `P2029` y el endpoint da 500. Además compara las **dos últimas sesiones completadas sin mirar el tipo**: una carga solo de Bajas (15 mil filas) contra el padrón completo (65 mil) genera ~50 mil "desapariciones" falsas. | **Pendiente (Jorge).** Comparar solo sesiones que incluyan Cargos, y partir la consulta en lotes.                                                            |
| B-14 | Neon / `docker-compose.laboratorio.yml`                        | P-J10 figura como ✅ (rotar clave), pero al 2026-12-01 la clave anterior seguía funcionando (la API conectó con ella y se aplicaron migraciones).                                                                                                                                                                                                                     | **Confirmar con Jorge** que la clave se rotó de verdad.                                                                                                      |

### Criterio de éxito semana 2

- [x] Las 5 incidencias muestran datos reales del último padrón procesado
- [x] El diff de campos es legible (campo, valor anterior, valor nuevo)
- [x] Los bloqueados tienen acciones disponibles (detalle del puesto y copiar id)
- [x] Los cruces padrón anterior vs actual son correctos

### Notas backend semana 2

- Todos los endpoints I-J1 a I-J5 ya estaban implementados antes del inicio formal de semana 2.
- `GET /analisis/desaparicion-sin-baja`: cruza snapshots de las últimas 2 sesiones completadas, filtra los que tienen `puestoHasta != null` (baja formal registrada).
- `GET /analisis/campos-cambiados`: compara `situacionRevista`, `codigoRegistro`, `litCodReg`, `codRep` entre snapshots consecutivos.
- `GET /analisis/bloqueados`: `bloqDesde != null AND puestoHasta = null` en `dim_puestos`, paginado con filtros `efector`/`codigoRegistro`.
- Bug menor en `getDesaparicionSinBajaService`: `codigoRegistro` duplicado en el `select` del snapshot anterior — inofensivo (Prisma deduplica), pero se puede limpiar.

---

## Semana 3 — Gestión de Cargos (15–17 dic)

**Objetivo:** Creación/modificación de cargos y los 3 flujos de gestión funcionan sin bugs.

> Sprints 3 y 4 fusionados — son paralelos y el volumen de cada uno no justifica semanas separadas. Jorge hace backend de ambos bloques simultáneamente; Agustín divide el frontend.

### Jorge — Backend

| #    | Tarea                                                                                | Días | Estado |
| ---- | ------------------------------------------------------------------------------------ | ---- | ------ |
| G-J1 | Endpoint transferencia de cargo — cambio de efector/hospital con acto administrativo | 1    | ⚠️     |
| G-J2 | Validaciones POU — verificar que cargo existe en POU vigente antes de alta           | 0.5  | ⚠️     |
| G-J3 | Endpoint creación/modificación de estructura                                         | 0.5  | ✅     |
| G-J4 | Auditar flujo Alta por Baja — estados consistentes, cargo vinculado correctamente    | 0.5  | ✅     |
| G-J5 | Auditar flujo Retención de Cargo — cadena, vencimientos                              | 0.5  | ✅     |
| G-J6 | Auditar flujo Cobertura de Dotación — carreras 37/23, validaciones                   | 0.5  | ✅     |

### Notas backend semana 3

- G-J1 ⚠️: `GET/POST /api/v1/transferencias`, `POST /:id/confirmar`, `DELETE /:id` sobre la tabla nueva `dim_transferencias_declaradas` (estados declarada → en_padron → confirmada). La carga semanal `cargos-salud` marca `en_padron` cuando el CUIL aparece en la sigla destino; confirmar crea/vincula el cargo en `dim_cargos` (código = `id_sial_rol`). Migración aplicada en `ep-crimson-band`. No cambia el efector de un cargo existente en origen.
- G-J2 ⚠️: `GET /api/v1/pou/validar-cargo` y `asegurarCargoEnPou` (422) contra `dim_pou_ocupacion`. Solo se aplica al confirmar transferencias; el alta legacy (`solicitudes-alta`) no lo usa (decisión de producto pendiente).
- G-J3 ✅: `POST /api/v1/organigrama/nodos` y `PATCH /nodos/:codigoReparticion` (recalcula `lvl`, `path` y subárbol, rechaza ciclos). Un nodo editado se pierde si el próximo Árbol Salud no lo incluye (la carga hace TRUNCATE).
- G-J4 ✅: validación baja ↔ cargo (hospital, concurso duplicado, anulada) y `sub_estado` recalculado tras crear el concurso desde una baja.
- G-J5 ✅: situación de revista sin depender de casing/tildes, vencimientos de remplazantes `R` y días restantes por día calendario.
- G-J6 ✅: Cobertura de Dotación solo admite carreras 37/23 (22 tolerado), cargo vigente y vacante.
- Tests: 49 nuevos en 5 archivos, todos OK; `tsc` API sin errores nuevos (130 preexistentes). Auditoría: `.agents/tasks/sprint31-s3-jorge/final-audit.md`.

**Archivos:** `apps/api/src/modules/cargos/cargos.service.ts` · `cargos.routes.ts` · `retenciones/retenciones.service.ts` · `pou/pou.service.ts`
**Archivos nuevos/tocados por Jorge en semana 3:** `transferencias/` (módulo nuevo) · `pou/pou.service.ts` · `organigrama/estructura.service.ts` · `carga-semanal/procesadores/cargos-salud.ts` · `bajas/` · `retenciones/` · `app.ts` · `prisma/schema.prisma` + migración `20261216000000_dim_transferencias_declaradas` · `apps/web/.../AltaCargosPage.tsx` (pestaña Transferencias) · `apps/web/.../hooks/useTransferencias.ts`

### Agustín — Frontend

| #    | Tarea                                                                                          | Días | Estado                                                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| G-A1 | `AltaCargosPage` — completar flujo ejecución POF/POU con validaciones reales (POU, estructura) | 1    | ✅ (POF, 4 operaciones de POU, Estructura y Editar Estructura probados; ver B-20)                                                        |
| G-A2 | Formulario de transferencia de cargo                                                           | 0.5  | ✅ declarar → detección real en padrón (carga del 01/12) → crear cargo → revertido                                                       |
| G-A3 | `AltaPorBajaPage` — correcciones UX, estados, mensajes de error                                | 0.5  | ✅                                                                                                                                       |
| G-A4 | `RetencionesPage` — verificar flujo completo, renovación, vencimientos                         | 0.5  | ✅ Confirmar retención (conducción) → remplazante `CPH-J-POF-R-000001` → aparece en Vencimientos (365 d) → Renovar (+4 años) → revertido |
| G-A5 | Cobertura de Dotación — verificar filtros y flujo de asignación                                | 0.5  | ✅ Cobertura de Dotación (carrera 23) y Retención de Cargo (carrera 37) probadas de punta a punta y revertidas                           |

**Archivos:** `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx` · `AltaPorBajaPage.tsx` · `retenciones/pages/RetencionesPage.tsx`

### Revisión inicial de semana 3 (Agustín, 2026-12-01, Neon laboratorio)

Se adelantó la semana 3 porque 1 y 2 quedaron cerradas. Se recorrieron las páginas con datos reales (sin escribir nada):

| Tarea                                              | Estado hoy                                                                                                                                                                                                                                                                                                                             | Hallazgos                                                                                                                                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G-A1** `AltaCargosPage` (3.172 líneas)           | Alta de Ejecución POF verificada de punta a punta (ver abajo). Carga sin errores de API. Los 4 formularios abren (Ejecución POF, Modificación POU, Estructura, Editar Estructura) con expediente/decreto, repartición, carrera, desde, cantidad y etiqueta. Muchas reglas de carrera ya implementadas (enfermería 87, especialidades). | "Validaciones reales de POU y estructura" depende de **G-J2/G-J3** (backend). No se probó el envío (escribe en `solicitudes_alta`).                                                                                                                   |
| **G-A2** Transferencia                             | Ya existe `FormTransferencia`/`TabTransferencias` dentro de `AltaCargosPage`, pero **las transferencias declaradas se guardan solo en el navegador** (localStorage) y se consulta el padrón por CUIL cada minuto.                                                                                                                      | Persistir y registrar el acto administrativo requiere el endpoint **G-J1** (no existe). Sin él, G-A2 no se puede cerrar.                                                                                                                              |
| **G-A3** `AltaPorBajaPage` (Cobertura de vacantes) | Lista las 2.099 bajas reales. **Corregido:** el buscador solo filtraba las 50 filas de la página; ahora hay filtros de servidor por efector y carrera, y se muestra el total.                                                                                                                                                          | **Código Cargo** y **Especialidad** salen en "—" en todas las filas: el procesador de Bajas crea las incidencias sin `codigo_cargo` ni `especialidad` (aunque ya resuelve `codigoCargo` por actividad). Ver B-15.                                     |
| **G-A4** Retenciones                               | Validación (30 filas) y Retenciones (30 filas) con datos; Vencimientos vacío. **Corregido:** las pestañas ahora cambian la URL (`/retenciones/validacion\|retenidos\|vencimientos`) como Cargos y Bajas; se agregó la ruta `retenciones/retenidos` en `router.tsx`.                                                                    | Todo el servicio de retenciones sigue leyendo la tabla **vieja `cargos`** (61.675 filas; 0 de origen "R"), no `dim_cargos` (53.572). Vencimientos vacío es coherente con los datos, pero la cadena de retención no está migrada al modelo dim (B-16). |
| **G-A5** Cobertura de Dotación                     | Se abre desde "Gestión de Cargos" en Cobertura de vacantes (elige origen Alta por Baja / Retención / Cobertura Dotación y va a `NuevaBajaPage`).                                                                                                                                                                                       | Carreras 37/23: el filtro por carrera funciona (probado con CR 85). Falta recorrer `NuevaBajaPage` de punta a punta (escribe datos).                                                                                                                  |

**Pruebas con escritura en laboratorio (con foto previa de las 101 tablas y reversión; el detector final dio 0 diferencias):**

- **G-A1 alta de Ejecución POF** (HGACA, carrera 37, Antropólogo): `POST /solicitudes-alta/batch` → 201. Tocó solo `dim_solicitudes_alta` (+1), `dim_autorizaciones` (+1, pendiente del director) y `notificaciones` (+1). Aparece como _Pendiente_ en Cargos Históricos y el modal de confirmación permite descargar el PDF. Validaciones del formulario correctas (especialidad obligatoria, expediente primero).
- **G-A5/G-A3 baja "Alta por Baja" con concurso** (cargo `CPH-P-000346`): asistente de 3 pasos, avisa los datos pendientes (doc respaldatoria / pase). Tocó `bajas` (+1), `concursos` (+1) y 1 fila de `cargos`; ver B-17.
- **Bug corregido (frontend):** la pestaña **Concurso** estaba entera en error ("No se pudo cargar el listado"): `puestoReal()` llamaba `.toLowerCase()` sobre `literalPuesto`, que el listado dim ya no envía. Ahora carga (2.046 concursos); "Puesto" queda vacío hasta resolver B-18.

Bugs nuevos para Jorge:

| #    | Archivo                                                  | Descripción                                                                                                                                                                                                                                                                                                                                                                          |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B-15 | `bajas-salud.ts`                                         | Las `dim_incidencias` `baja_gestionable` se crean sin `codigo_cargo` ni `especialidad`: la pantalla de Cobertura de vacantes muestra "—" en ambas columnas. Además `dim_cargos.estado` se escribe como `'validacion_vacante'` (+ `sub_estado 'vacante'`), pero la tabla usa los valores "Vigente" / "En validación": el estado nuevo no coincide con el vocabulario de `dim_cargos`. |
| B-16 | `retenciones.service.ts`                                 | El servicio entero lee `prisma.cargo` (modelo legacy) y no `dim_cargos`/`dim_actividad_hechos`. Decidir si G-J5 migra Retenciones al modelo dim o se mantiene el legacy para el MVP.                                                                                                                                                                                                 |
| B-17 | `bajas.service.ts` + `NuevaBajaPage`                     | La baja "Alta por Baja" (con concurso) escribe en las tablas **legacy** `bajas`, `concursos` y `cargos` (`estado_desde`), no en `dim_*`. El concurso creado **no aparece** en la pestaña Concurso, que lee `dim_concurso` por `/dim-incidencias/concursos`. Hay dos modelos de concurso en paralelo.                                                                                 |
| B-18 | `dim-incidencias.service.ts` (`listDimConcursosService`) | El listado de concursos dim no trae el nombre del puesto ni la especialidad (guarda `tipo_cargo_id`/`especialidad_id`, pero el `include` no los resuelve): la columna "Puesto" de la bandeja sale en "—".                                                                                                                                                                            |

### Pendiente de cierre de semana 3 (2026-12-01)

Estado (2026-12-01, tarde): Jorge ya hizo el merge (`dbf8952`); `origin/main`, `origin/jorge` y `origin/agustin` están alineados. Producción (`jorge-loyo/main`) sigue sin tocarse. G-A2 quedó verificada y se avanzó en G-A1 (ver abajo).

**De Agustín, sin depender de Jorge** (cada uno escribe datos en laboratorio: se hacen con OK previo, foto de tablas y reversión):

- G-A1: ✅ **cerrado** (2026-12-01). Probados con envío real y revertidos (laboratorio idéntico): _Ejecución POF_, _Modificación de la POU_ (Agregar, Pasar POU a POF, Eliminar y Modificar cargo), _Estructura_ y _Editar Estructura_. Todos hacen `POST /solicitudes-alta/batch` y tocan solo `dim_solicitudes_alta`, `dim_autorizaciones` y `notificaciones`.
- **Bug corregido (B-20):** _Pasar POU a POF_, _Editar Estructura_ y _Modificar_ daban **404** ("Puesto no encontrado en el catálogo para ese escalafón") porque en 22.358 de 61.675 cargos legacy el `puesto_cargo_id` apunta a un puesto de **otra carrera**. `createSolicitudesAltaBatchService` ahora busca en la carrera del cargo el puesto de igual nombre. Es un parche del síntoma: el dato legacy sigue desalineado (ver B-19).
- **Hallazgo G-A1/G-J3 (resuelto en parte, ver "G-J3 — qué se hizo"):** al aprobar una solicitud de Estructura el cargo se creaba sin el vínculo al nodo elegido, y las operaciones sobre cargos existentes no se ejecutan al aprobar.
- G-A5: 🔄 **Cobertura de Dotación con carrera 23 probada** (2026-12-01): cargo SG-000727 de HGACG, asistente de 3 pasos, `POST /bajas` → 201, redirige a la pestaña Concurso. Escribió solo en `bajas` (+1), `concursos` (+1) y 1 fila de `cargos` (`estado_desde`); revertido. **Confirma B-17**: el concurso creado no aparece en la pestaña Concurso (modelo dim). Falta el origen _Retención de Cargo_.
- **Aviso (laboratorio compartido):** durante la prueba alguien aprobó una carga `cargos_salud` (sesión `5f9c811a…`, 18:19–18:32, usuario admin) en la misma base. No se tocó. Conviene coordinar con Jorge quién usa el laboratorio y cuándo, para que las pruebas con reversión no se mezclen.
- G-A4: probar _Confirmar retención_ y la renovación de período (depende de B-16).

**Bloqueado por Jorge:** G-A2 (transferencia, necesita G-J1) · G-J2/G-J3 (validaciones POU y estructura) · G-J4/G-J5/G-J6 (auditorías de los flujos) · verificación de migraciones 20261201–20261216 en Neon producción · confirmar rotación de la clave de Neon (B-14).

### Resolución de bugs B-12 a B-18 (2026-12-01, Agustín — acordado con Jorge)

Commit `1b09d7e`. Después de leer `ESTRUCTURA_BD.md`, `Contrato_Datos.md`, `Contrato_Padron.md` y `Contrato_Logica_Cargo.md`:

| Bug          | Estado                                                                                | Qué se hizo / qué falta                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B-12         | ✅ corregido y probado                                                                | `bajas-salud.ts` saltea los puestos que ya tienen incidencia `baja_gestionable`. Prueba en laboratorio (borrando 50 incidencias y aprobando `Bajas Salud.xlsx`): total 2.049 → 2.102 (50 recreadas + 3 nuevas), antes duplicaba todo. Revertido, detector `[]`.                                                                                                                                                                                                                                                                                                                                              |
| B-13         | ✅ corregido y probado con dos padrones reales (2026-12-01)                           | Desaparición y Cambios de campos comparan solo cargas con Cargos_salud y consultan por lotes de 10.000 (límite P2029). Prueba de solo lectura con las dos sesiones que hoy tienen Cargos_salud (26/11 y 01/12): Desaparición → 200, 0 filas, 5,6 s; Cambios de campos → 200, 13 puestos con cambio de `situacionRevista`, 12,9 s. **Rendimiento:** Cambios de campos tarda ~13 s con 65 mil puestos; aceptable para el MVP, mejorable comparando en SQL.                                                                                                                                                     |
| B-15         | 🔄 parcial                                                                            | Especialidad se completa desde `dim_puestos`. `codigo_cargo` solo se copia si existe en `dim_cargos`. **Ver B-19**: el puente no existe en los datos. El vocabulario de estado **no es un bug del código**: el contrato documenta `validacion_vacante`; lo que está mal son los datos (ver B-19).                                                                                                                                                                                                                                                                                                            |
| B-16         | 🔄 listados migrados a `dim_*` (2026-12-01); acciones y Vencimientos siguen en legacy | Ver "B-16 — qué se hizo" abajo. Falta decidir el modelo de retenciones en `dim_*` para las acciones que escriben.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| B-17         | ✅ corregido y probado (2026-12-01)                                                   | `createBajaService` ahora crea también el `dim_concurso` (+ hijo CPH/CEETPS según `dim_gestionables`) en la misma transacción, con el puesto y la especialidad resueltos por id. Prueba por la UI (Cobertura de Dotación, cargo SG-000727, carrera 23): el concurso aparece primero en la pestaña Concurso. Revertido por id. **Nota:** el contrato (`Contrato_Datos.md`) todavía describe los campos de puente `concursoLegacyId`/`concursoCphLegacyId`, que **ya no existen en el esquema**: no hay vínculo entre el concurso legacy y el dim; el legacy sigue creándose por los tabs viejos de Concursos. |
| B-21 (nuevo) | ✅ corregido y probado                                                                | `iniciarConcursoService` (Iniciar concurso desde una incidencia) escribía `literalPuesto`/`puesto`/`especialidad` como texto, campos que `dim_concurso` ya no tiene: el endpoint fallaba. Ahora resuelve `tipoCargoid`/`especialidadId`. Probado por la API (201) y revertido.                                                                                                                                                                                                                                                                                                                               |
| B-22 (nuevo) | ⚠️ visto en vivo                                                                      | Una carga con Bajas Salud hecha con una API **sin** el arreglo de B-12 duplicó 2.099 incidencias (sesión `5f9c811a…`): hay 4.198 filas para 2.099 puestos. Hace falta que Jorge actualice su API y limpiar los duplicados (borrar los de la sesión más nueva que ya existían).                                                                                                                                                                                                                                                                                                                               |
| B-18         | ✅ corregido                                                                          | El listado y el detalle de concursos dim resuelven `tipoCargo` y `especialidad`. Además se corrigieron los filtros `search`, `especialidad` y `puesto`, que usaban campos que ya no existen en `DimConcurso`.                                                                                                                                                                                                                                                                                                                                                                                                |
| B-14         | ⏸ no es código                                                                        | Hay que rotar la clave en la consola de Neon.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

**B-19 (nuevo, datos):** en laboratorio `dim_actividad_hechos.codigo_cargo` contiene el código de **carrera** ("24", "37", "23"…) en 65.252 de 65.253 filas, no un código de cargo. El puente `id_sial_rol → codigo_cargo` que usa Bajas Salud para marcar `dim_cargos` como `validacion_vacante` nunca encuentra nada. Además `dim_cargos.estado`/`sub_estado` tiene etiquetas ("Vigente", "En validación", "Ocupado", "Vacante") y el código escribe `vigente`/`validacion_vacante`/`ocupado`/`vacante`. Hace falta una corrección de datos, y antes hay que **ver qué hay en producción**.

### G-J3 — qué se hizo y qué queda (2026-12-01)

**El diagnóstico cambió.** Una solicitud de _Estructura_ **no crea un nodo** del organigrama: ubica un **cargo** en un nodo existente (el contrato lo define así: el árbol es estático y se le cruza quién ocupa cada nodo por `cargos.codigo_repa` = `dim_organigrama.codigo_reparticion`). Los endpoints `POST/PATCH /organigrama/nodos` de Jorge sirven para otra cosa y no hay que llamarlos al aprobar.

**Corregido y probado:** al aprobar un alta cuya `observaciones` trae `nodo:<sigla>|<codigoReparticion>|…`, el cargo creado ahora guarda `codigo_repa` con ese código. Prueba real (HGACA, nodo "div recupero de gastos", carrera 87): cargo `ENF-011538` con `codigo_repa = 40220872`, el código exacto del nodo. De paso se confirmó que B-23 (creación del `dim_concurso`) funciona también para CEETPS. Revertido, detector `[]`.

**Hallazgo grande, sin resolver:** la aprobación **nunca lee las `observaciones`** de la solicitud, así que las operaciones que apuntan a un cargo **existente** no se ejecutan; solo se crean cargos nuevos:

| Operación del formulario                        | Qué debería pasar                                                              | Qué pasa hoy al aprobar                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Pasar POU a POF (`pou_a_pof:<cargoId>`)         | El cargo POU pasa a POF (ocupado conserva a la persona; vacante va a concurso) | Se crea un cargo **nuevo**; el POU queda igual                               |
| Eliminar cargo POU (`pou_eliminar:<cargoId>`)   | Se da de baja el cargo POU vacante                                             | Se crea un cargo **nuevo**                                                   |
| Modificar cargo POU (`pou_modificar:<cargoId>`) | Cambia puesto/especialidad del cargo vacante                                   | Se crea un cargo **nuevo**; el original no cambia                            |
| Editar Estructura (`…                           | origen:<cargoId>`)                                                             | Baja del cargo de origen y alta en el nodo destino; la persona pasa al nuevo | Solo se crea el cargo nuevo en el nodo (ya con `codigo_repa`); el origen sigue vigente |

> **Actualizado 2026-12-03: resuelto en D2** (`ba5a17b`). La tabla de arriba describe el estado del 1/12. Hoy las cuatro operaciones actúan sobre el cargo original en `dim_cargos` y ninguna crea un cargo de más; el alta nueva también pasó a `dim_*`. Reglas en "Estado al 3/12" y en "Para Agustín → D2". No se bloquean ni se ocultan el 18/12: se demuestran.

### B-23 (nuevo): el alta aprobada tampoco creaba el concurso en `dim_concurso` — ✅ corregido y probado

Mismo hueco que B-17, en el flujo de alta: `aprobarAutorizacion` (alta_cargo) creaba el cargo y el concurso en las tablas **legacy**, pero nada en `dim_concurso`, así que el concurso no aparecía en la pestaña Concurso. Ahora crea también el `dim_concurso` (+ hijo CPH/CEETPS, `motivo_origen = 'nuevo_cargo'`) con puesto y especialidad por id. Probado aprobando un alta real de prueba (HGACA, carrera 37): cargo `CPH-POF-000001` + `dim_concurso` CPH con `tipo_cargo_id`/`especialidad_id` resueltos. Revertido.

### B-24 (nuevo): el `dim_concurso` de una retención quedaba con el código viejo — ✅ corregido y probado

Al registrar una baja con origen _Retención de Cargo_, `createConcursoTx` recodifica el cargo en el legacy (`CPH-G-004614` → `CPH-G-R-000002`), pero el `dim_concurso` se creaba con el código anterior y con motivo `baja`. Ahora `createBajaService` lee el código **después** de crear el concurso y usa el motivo `retencion_de_cargo`. Probado dos veces (antes y después del arreglo) y revertido.

### Decisión pendiente: duplicados de incidencias de baja (B-22), anotado 2026-12-01

**Qué hay:** en Neon laboratorio, `dim_incidencias` tiene 4.198 filas de tipo `baja_gestionable` para 2.099 puestos. 2.099 son las originales (sesión `fa3e1a5d…`, 26/11) y 2.099 son copias de la sesión `5f9c811a…` (01/12, creada con el usuario admin a las 18:19, aprobada a las 18:32). Esa sesión creó 2.104 en total: 2.099 repetidas más 5 genuinas. La pestaña "Bajas sin concurso" muestra 4.203.

**Causa:** la carga se hizo con una API sin el arreglo de B-12 (`1b09d7e`). Con la API actual no se repite.

**No se limpió** porque son datos de otra persona en un laboratorio compartido. Opciones para decidir:

1. Que Jorge actualice su API y se borren solo las copias (las de la sesión `5f9c811a…` cuyo `id_sial_rol` ya tenía incidencia en la sesión anterior). Conserva las originales y las 5 nuevas.
2. Borrar la sesión `5f9c811a…` completa (la cascada elimina sus incidencias, diffs y snapshot). Deshace también su carga de Cargos_salud: solo si él lo acepta.
3. Dejarlas: en producción no pasa mientras el arreglo esté desplegado.

**Cómo identificar las copias (solo lectura):**

```sql
SELECT count(*) FROM dim_incidencias n
WHERE n.tipo = 'baja_gestionable' AND n.sesion_id = '5f9c811a-5841-45b6-ae19-bc39132d7a42'
  AND EXISTS (SELECT 1 FROM dim_incidencias o
              WHERE o.tipo = 'baja_gestionable' AND o.id_sial_rol = n.id_sial_rol AND o.sesion_id <> n.sesion_id);
```

Debe dar 2.099. **Antes de borrar:** hacer respaldo de esas filas y confirmar que ninguna tenga `concurso_id` ni estado distinto de `pendiente`.

### B-16 — qué se hizo (2026-12-01)

**Validación** y **Retenidos** ahora se calculan desde `dim_actividad_hechos` + `dim_puestos` + `dim_personas` (mismas reglas: excluir docentes/residentes/suplentes de guardia, deduplicar jefatura, excluir retención/comisión ya formalizada). Cada cargo trae su id legacy (cruce `id_sial` = `id_sial_rol`, 80 % de cobertura) para que "Confirmar retención" siga funcionando; si el cargo no existe en legacy la fila se muestra con el botón deshabilitado (`accionable: false`). **Vencimientos y las acciones (confirmar, renovar) no cambian**: los períodos de conducción solo existen en `cargos`. `?fuente=legacy` devuelve la versión vieja para comparar.

**Lo que mostró la comparación** (laboratorio, carga del 01/12):

| Pantalla                          | Antes (legacy) | Ahora (`dim_*`)                     | Por qué                                                                                                                                                                                                                                                                                           |
| --------------------------------- | -------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validación (personas por validar) | 1.490          | **71** (143 cargos; 132 con acción) | 1.233 de las filas viejas eran personas **ya retenidas**: legacy guarda `retencion_de_cargo` (guion bajo) en 1.391 ocupaciones y el helper `esSituacionRetencion` solo reconoce `retencion de cargo`. Otras 198 estaban desactualizadas (ya retenidas en el padrón nuevo, legacy decía `activo`). |
| Retenidos                         | 256 personas   | **1.756** (1.770 cargos)            | Mismo problema: ignoraba los 1.391 con guion bajo. Los 256 de antes están todos incluidos.                                                                                                                                                                                                        |

**Para Jorge:** el helper `normalizarSituacionRevista` debería convertir `_` en espacio; mientras Retenciones lea legacy, ese bug sigue ahí. Los datos de `dim_*` ya traen el formato con espacios.

**Verificado con una acción real (2026-12-01):** "Confirmar retención" sobre la jefatura `ENF-J-000164` de BARRIENTOS, OSCAR creó el remplazante `ENF-J-R-000001`. Como la acción escribe en legacy y la lista lee el padrón, **al principio la persona seguía en Validación**; se corrigió tratando como retenido a todo cargo que ya tiene un remplazante vigente en el sistema. Resultado: Validación 71 → 70 y Retenidos 1.756 → 1.757 al instante. Revertido. Otro intento (AGUIRRE, LAURA) dio **409** por la regla R-01 ("no puede retener ejecución con ejecución, corresponde una baja"): la regla ya existía, la pantalla muestra el mensaje y no escribió nada. La lista de Validación puede ofrecer pares que R-01 rechaza.

**Limitaciones:** (1) 8 % de los cargos de Validación y 3 % de los de Retenidos no existen en `cargos` (puestos nuevos desde el 19/11) y no se pueden accionar; (2) "Confirmar retención" sobre un cargo cuya ocupación legacy esté desactualizada puede responder 409 ("no tiene una ocupación activa"); (3) hay que revisar las cifras con quien opera Retenciones, porque el cambio es grande (de 1.490 a 71 en Validación).

### Dato para decidir B-16 (Retenciones sobre tablas legacy), medido 2026-12-01

Retenciones lee `cargos`/`ocupaciones` legacy. Esas tablas **ya no se actualizan**: la Carga Semanal es la única vía de carga y solo escribe en `dim_*`.

| Medición (Neon laboratorio)                     | Legacy                                                                             | `dim_*`                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Última actualización de ocupaciones / actividad | 19/11/2026                                                                         | 01/12/2026 (última carga)                                                         |
| Retenidos vigentes                              | 1.647                                                                              | 1.770 (**+123**)                                                                  |
| Ocupaciones abiertas                            | 49.357                                                                             | ~48.600                                                                           |
| Casing de `situacion_revista`                   | mezcla: `activo`, `Activo`, `retencion_de_cargo`, `Retencion de Cargo`, `Comisión` | mezcla parecida: `activo`, `Activo`, `retencion de cargo`, `comision`, `Comisión` |

**Consecuencia:** hoy la pantalla Retenciones (Validación, Retenidos y Vencimientos) muestra una foto del 19/11 y cada semana se aleja más del padrón real. Los listados de solo lectura se podrían servir desde `dim_actividad_hechos` + `dim_puestos` sin tocar el modelo; las acciones que escriben (confirmar retención, renovar período) necesitan una tabla propia en `dim_*` que hoy no existe.

**Opciones:**

1. **Migrar solo los listados a `dim_*`** y dejar las acciones de escritura sobre legacy hasta diseñar el modelo. Menor esfuerzo; las acciones operarían sobre datos viejos.
2. **Sincronizar legacy desde la Carga Semanal** (un paso que actualice `ocupaciones`/`cargos`). Mantiene Retenciones como está, duplica lógica y contradice el contrato (la carga dim "no modifica cargos, ocupaciones ni personas").
3. **Diseñar el modelo de retenciones en `dim_*`** (tabla de retenciones con titular, reemplazante, período y vencimiento) y migrar todo. Es lo correcto a mediano plazo y lo más grande.

### Temas para hablar con Jorge (con contexto de cada caso)

**Decisión de fondo (B-16 y B-17): ¿qué modelo manda para Baja, Concurso y Retenciones: el legacy o `dim_*`?** Hoy conviven los dos y no se hablan. La carga semanal, las incidencias y la pestaña Concurso usan `dim_*`; la baja del asistente (`NuevaBajaPage` → `POST /bajas`) y todo el servicio de Retenciones usan las tablas viejas `bajas`, `concursos` y `cargos` (61.675 filas, ninguna de origen "R"). Consecuencia comprobada en laboratorio: la baja "Alta por Baja" con concurso se registra bien, pero el concurso **no aparece** en la pestaña Concurso (lee `dim_concurso`). Para el MVP hay que elegir: migrar esos flujos a `dim_*` o mantener el legacy y que la pestaña Concurso lea de ambos.

| #    | Qué pasa                                                                                                                                | Cómo se reproduce                                                                                                                              | Dónde mirar                                                                                  | Pregunta / propuesta                                                                                                                                                                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-12 | Aprobar una carga de Bajas **duplica** las incidencias `baja_gestionable`.                                                              | Aprobar `Bajas Salud.xlsx` dos veces: laboratorio pasó de 2.099 a 4.062. `skipDuplicates` no actúa porque no hay restricción única por puesto. | `procesadores/bajas-salud.ts` (`createMany` de incidencias), `schema.prisma` `DimIncidencia` | Índice único parcial `(tipo, id_sial_rol)` donde `estado = 'pendiente'`, o filtrar contra las existentes antes de insertar. **Es el más importante:** en producción se duplicaría cada semana. |
| B-13 | Desaparición sin baja SIAL da 500 y compara sesiones de distinto tipo.                                                                  | Con una segunda carga solo de Bajas (15 mil filas) contra el padrón (65 mil): ~50 mil "desaparecidos" y Prisma `P2029` (límite de parámetros). | `dim-incidencias.service.ts` `getDesaparicionSinBajaService`                                 | Comparar solo sesiones que incluyan Cargos y partir las consultas en lotes.                                                                                                                    |
| B-14 | La clave de Neon vieja seguía funcionando aunque P-J10 figura ✅.                                                                       | Se levantó la API con el `docker-compose.laboratorio.yml` anterior al commit de P-J10 y conectó.                                               | Neon console                                                                                 | Confirmar que se rotó y que producción ya usa la nueva.                                                                                                                                        |
| B-15 | Las incidencias de baja se crean sin `codigo_cargo` ni `especialidad`; además `dim_cargos.estado` se escribe como `validacion_vacante`. | Cobertura de vacantes muestra "—" en esas dos columnas en las 2.099 filas. `dim_cargos` usa "Vigente" / "En validación".                       | `bajas-salud.ts` (`incidenciasNuevas` y `dimCargos.updateMany`)                              | Pasar `codigoCargo` (ya se resuelve por actividad) y unificar el vocabulario de `estado`.                                                                                                      |
| B-17 | La baja escribe en tablas legacy y su concurso no se ve en la pestaña Concurso.                                                         | Registrar una baja "Alta por Baja" con concurso: tocó `bajas`, `concursos` y `cargos.estado_desde`.                                            | `bajas.service.ts` `createBajaService`                                                       | Ver la decisión de fondo de arriba.                                                                                                                                                            |
| B-18 | El listado de concursos dim no trae el nombre del puesto.                                                                               | La columna "Puesto" de la bandeja de Concurso sale en "—" (2.046 concursos).                                                                   | `listDimConcursosService` (el `include` no resuelve `tipoCargo`/`especialidad`)              | Incluir ambas relaciones en el `include`.                                                                                                                                                      |

**B-17 (Jorge, rama `jorge-bugs-x5`):** "Alta por Baja" y "Cobertura Dotación" con concurso ahora buscan el cargo en `dim_cargos` (`GET /dim-incidencias/cargos`) y crean el concurso en `dim_concurso` + `dim_concurso_cph`/`ceetps` (`POST /dim-incidencias/alta-por-baja`). En ese flujo no hay "No, solo registrar la baja" ni "Guardar borrador". **Deuda:** "Baja de Cargos" (`?sinConcurso=1`), la edición de borradores y el origen "Retención de Cargo" siguen con el buscador y `/bajas` legacy hasta decidir el destino de la tabla `bajas` y cerrar B-16. Migración `20261218000200_dim_concurso_baja_campos` escrita, sin aplicar.

**Para avisar (archivos compartidos):** se agregó la ruta `retenciones/retenidos` en `router.tsx`; la migración `20261215000000_dim_incidencias_puesto` (columna que el modelo declaraba y la tabla no tenía: sin ella `GET /dim-incidencias` da 500) ya está aplicada en laboratorio y **falta en producción**.

### Criterio de éxito semana 3

- [x] Alta de cargo POF/POU genera código correcto y persiste en BD — **verificado (2026-12-01)**: se envió el alta, se aprobó desde Autorizaciones y se creó el cargo `CPH-POF-000001` (vigente/vacante) con su concurso. Revertido.
- [x] Transferencia de cargo cambia efector y queda registrada — **verificado (2026-12-01)** de punta a punta con detección real contra la carga del 01/12 (G-J1 + G-A2).
- [x] Alta por Baja vincula el cargo correctamente — **verificado**: la baja crea el concurso legacy y ahora también el `dim_concurso` (B-17), visible en la pestaña Concurso.
- [x] Retención de Cargo crea la cadena y registra vencimientos — **verificado**: remplazante con período, aparece en Vencimientos y se renueva. **Salvedad:** sigue leyendo tablas legacy desactualizadas (B-16, decisión pendiente).
- [x] Cobertura de Dotación acepta carreras 37 y 23 sin errores — **verificado** (23 por el asistente completo; 37 con el origen Retención).

---

## Cambios fuera de plan (1 y 2 dic, Jorge)

| Cambio                                    | Detalle                                                                                                                                                                                                                                                               | Commit                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Credenciales fuera del repo               | 38 scripts y `crear-tablas-msgc-dev.ts` leen `DATABASE_URL` del entorno. Se eliminó `docker-compose.neonbd.yml`. **La clave de Neon sigue en el historial de git: hay que rotarla**                                                                                   | `90e294a`                       |
| Base única de desarrollo                  | Todo apunta a Neon `ep-crimson-band`. `ep-damp-river`, `ep-little-river` y `ep-rough-pond` ya no se usan                                                                                                                                                              | `90e294a`                       |
| Importación = solo Carga Semanal          | Se quitaron las pestañas Padrón Semanal, Bajas Consolidadas, Árbol Organigrama y Carga POU (y sus páginas). Las rutas viejas redirigen a `/carga-semanal`. Solo `admin` tiene `carga_semanal:ver`                                                                     | `68f97aa`                       |
| Export Excel del padrón                   | `GET /api/v1/carga-semanal/sesiones/:id/exportar` + botón "↓ Excel" en el historial (cargas confirmadas con Cargos o Bajas)                                                                                                                                           | `68f97aa`                       |
| Badge del header                          | "Carga semanal pendiente de revisión" → `/carga-semanal` (antes miraba el padrón legacy)                                                                                                                                                                              | `68f97aa`                       |
| Docker de desarrollo                      | `docker-compose.yml` levanta solo la API. Se retiraron el Dotaneitor (deprecado) y los Postgres locales; se borró `docker-compose.localdb.yml`                                                                                                                        | `0f03d5d`                       |
| Regla de datos                            | **No se usa más nada legacy.** Código nuevo o corregido lee/escribe solo `dim_*`. `padron_historico` y `padron_diff` quedan como históricos (se renombran después). Diseño: `SPRINT_32_DISENO_cierre_dim.md`                                                          | —                               |
| Actualizadores (2/12)                     | Nueva pestaña en Importación (solo admin): actualizador de concursos CPH/CEETPS desde los Excel de seguimiento, con vista de diferencias, validación de la baja SIAL y pantalla de no actualizados; mapeo MSGC como tabla de referencia `dim_mapeo_cargo`             | `dd3dcb8`, `2525b7b`            |
| Reparación de datos en laboratorio (2/12) | B-12 (2.099 incidencias duplicadas), B-15 (30 cargos con vocabulario distinto), B-19 (15.832 fechas de baja); respaldos en `.agents/backups/`                                                                                                                         | `a9933c2`                       |
| Limpieza del repo (1–2/12)                | Borrados 120 scripts de diagnóstico y de arreglos ya ejecutados, `backups/` (1,2 GB) y los `inspect_*.py` de `Doc/Referencias`                                                                                                                                        | `402b829`, `2e3b339`, `8aca4bb` |
| Encabezado (2/12)                         | "Dirección General de Administración y Desarrollo de Recursos Humanos" y sigla DGAYDRH en el menú y el login                                                                                                                                                          | `cf6dfe4`                       |
| Personas sobre `dim_*` (2/12)             | `/personas` (lista, detalle, roles SIAL, bajas SIAL) lee solo `dim_personas`, `dim_puestos`, `dim_cargos` y `dim_actividad_hechos`; el id de la persona pasa a ser el **CUIL**. Mismo aspecto. Detalle y mapeo campo por campo: `.agents/tasks/personas-dim/notes.md` | —                               |

| Comisiones y cadena de mando (3/12) | Se quita la gestión de comisiones (API `/api/v1/comisiones`, `ComisionModal`, `useComisiones`, botones en Personas): las comisiones se conocen por el padrón semanal. "Comisión" se sigue mostrando como situación de revista. La cadena de mando lee solo `dim_*` (`dim_organigrama` + conducción de `conduccion.dim.ts`). | rama `feat/quitar-comisiones-cadena-mando-dim` |
---

## Para Agustín

> Rama `jorge` a partir de `e9086e6`. Leer esto antes de mergear o de tocar los archivos de abajo.

### Documentos de inicio de concursos (rama `feat/documentos-inicio-concursos`)

Detalle de producto en "Estado al 3/12 (tarde)". Archivos web:

- **Creados:** `apps/web/src/modules/cargos/lib/gestionesConcurso.ts` y `gestionesConcurso.test.ts` (tipos, etiquetas, adaptador dim → `getCasoCph`/`getCasoCeetps`, disponibilidad de descargas) y `apps/web/src/modules/cargos/hooks/useGestionesConcurso.ts`.
- **Tocados:** `pages/AltaPorBajaPage.tsx` (reescrita), `components/CargosLayout.tsx` (nombre de la pestaña), `pages/NuevaBajaPage.tsx` (se quitó la precarga `?codigoCargo=`), `apps/web/src/shared/lib/exportConcursoDocs.ts` (se agregó `exportGestionDocumento`; `getCasoCph` y `getCasoCeetps` no cambian).
- **Borrados:** `hooks/useBajas.ts` y `hooks/useBandejaConcursos.ts` (sin importadores). `useDimIncidencias.ts` conserva sus exports.
- **Migración sin aplicar:** `20261222000000_dim_gestiones_concurso`. Hay que aplicarla antes de desplegar este código.
- **Cambia para el usuario:** la pestaña muestra gestiones y no bajas SIAL; se pierde el botón "Gestión de cargo" por fila y la precarga del cargo en el wizard.

### Wizard de concursos sobre dim_*, etapa 1 (rama `feat/dim-wizard-etapa1-carga-semanal`)

Diseño aprobado: `.agents/tasks/dim-wizard-etapa1/diseno_etapa1.md`. "Ver" abre `ConcursoDimWizard` (CPH y CEETPS) leyendo `dim_*`; la etapa 1 se completa y guarda en `dim_*`; etapas 2 a 5 en solo lectura.

- **Web, creados:** `apps/web/src/modules/concursos-dim/` (`pages/ConcursoDimWizard.tsx`, `components/{Etapa1Form,ConfirmarCambiosModal,AutorizacionBanner,DocumentosPanel,EtapasSoloLectura}.tsx`, `hooks/useConcursoDim.ts`, `lib/etapa1.ts` y `etapa1.test.ts`).
- **Web, tocado:** `apps/web/src/app/router.tsx` (`concursos/cph/:id/wizard`, `concursos/ceetps/:id/wizard` y `/etapas` renderizan el wizard dim; se quitó el import de `ConcursoCeetpsWizard`). `ConcursoCphWizard`, `ConcursoCeetpsWizard` y `ConcursoCeetpsDetail` no se tocaron. Desde `CargoDetailPanel` y `nuevosCargos.ts` los CEETPS siguen yendo a `/concursos/ceetps/:id` (Detail legacy).
- **API:** módulo nuevo `dim-concursos-comun/` (`etapa1.core|schema|service|autorizacion|routes`), `shared/{concursoAbierto,transformacionCargo,transformacionCargo.pure}.ts`; tocados `dim-concursos-{cph,ceetps}` (rutas GET `/catalogos`, `/:id`, `/:id/documentos`, POST `/:id/etapa1/evaluar`, PUT `/:id/etapa1`; el PATCH rechaza campos de etapa 1; desierto = `no_iniciado`; suspender pasa el cargo vacante a No vigente), `autorizaciones.service.ts` (rama `referenciaTipo='dim_concurso'`), `operaciones-cargo.ts` y `dim-incidencias.service.ts` (concurso abierto sin `suspendido`), `dim-gestiones-concurso.service.ts` (`armarDocumentosDeConcurso`), `dim-concursosCph.calc.ts` (`a-autzn` en etapa 2, `q-desierto` fuera de la 5).
- **Migraciones sin aplicar:** `20261223000000_dim_autorizaciones_payload` (**obligatoria**: sin la columna `payload` el GET `/:id` falla) y `20261223000200_dim_concurso_principal` (vínculo de la división ENF → 2 ENF-ATP). Los 37 pares CEETPS ENF se dividieron el 2026-12-04 (74 cargos ENF-ATP-00789..00862, hermanos vinculados) y el índice único quedó como migración `20261223000300_dim_concurso_cargo_abierto_uk`.
- **Reglas implementadas:** todo concurso pide al menos SGRASV; cambio de efector o carrera suma al Director después; cambio de efector/carrera o de prefijo transforma el cargo (el viejo queda No vigente y se crea uno nuevo, p. ej. `ENF-` a `ENF-ATP-` con `transformar.prefijo`); un solo concurso abierto por cargo; cargo solo Vigente / En validación; jefaturas ENF-J, TEC-J, SGAII-J, EG-J y EG no se concursan.
- **División 1 a 2 (implementada):** casilla "Dividir en 2 cargos ENF-ATP" en la caratulación (solo carrera 87, puesto de enfermería, origen 87 u 85), con 2 expedientes (`division.expedientes`, el primero es `eeConcurso`). Al aprobar la cadena: origen No vigente, 2 cargos `ENF-ATP-` (`dividirCargoDeConcursoTx` en `shared/transformacionCargo.ts`), el concurso original queda principal con el cargo 1 y se crea el hermano (cargo 2, expediente 2, etiquetas y gestión copiadas, `concurso_principal_id`). 409 si ya fue dividido, es hermano, un expediente lo usa otro concurso, no hay cargo en `dim_cargos`, el cargo tiene ocupante o no es etapa 1. Migración sin aplicar **`20261223000200_dim_concurso_principal`** (M3, obligatoria para dividir). Web tocado: `lib/etapa1.ts`, `components/Etapa1Form.tsx`, `components/ConfirmarCambiosModal.tsx`, `lib/etapa1.test.ts`. Falta para etapas 2 a 5: que jurado, inscriptos y orden de mérito resuelvan `concursoIdEfectivo` (`etapa1.core.ts`; el detalle ya devuelve `division`); no se copia nada al hermano. Carga horaria ATP sin dato: no se escribe.
- **Falta (etapas 2 a 5 y pendientes de etapa 1):** ver sección 12 del diseño. Resumen: sorteo de jurado, inscriptos, designación y desierto todavía usan `prisma.persona/cargo/ocupacion` (legacy); hay que reescribirlos contra `dim_personas` y `dim_actividad_hechos`. **Pendiente de etapa 1:** script de los 37 pares (`aplicarDivisionExistenteTx`, dry-run, sin OK de Jorge no se ejecuta), mostrar `payload.cambios` en `AutorizacionesPage`, tests de integración contra la base de laboratorio. Dato a revisar: en Neon dev hay concursos cuya carrera (87) no coincide con la de su cargo (83).

### Gestión de Concursos `/cargos/concurso` (rama `feat/concursos-gestion`)

Pedido de Jorge: botones CPH/CEETPS, etiquetas de `dim_etiquetas_concurso`, buscador por expedientes y personas, filtros Carrera/Puesto/Especialidad, paso y sub-estado correctos, columna "Expediente de concurso", orden y siglas desde `dim_efectores`.

- **Web tocados:** `modules/concursos-cph/components/ConcursosListaTab.tsx` (prop nueva `fuente="dim"`; sin el campo Especialidad de la barra; stepper recibe `{paso, minimo}`), `modules/concursos-cph/lib/etapas.ts` (se agrega `pasoConcurso`, `etapaActual` no cambia) y `etapas.test.ts`, `lib/labels.ts` (`formatearSubEstado`, `p-suspendido` y `c2-inscripcion ex` en `SUB_ESTADO_OPTIONS`), `modules/cargos/hooks/useBandejaGestionDim.ts` (etiquetas, etapa, sub-estado CEETPS, siglas, filtros nuevos, hook `useConcursosDimCatalogos`), `modules/cargos/pages/BandejaConcursosPage.tsx`, `modules/dim-incidencias/hooks/useDimIncidencias.ts` (tipos), `shared/hooks/useEtiquetas.ts` (invalida `bandeja-gestion-dim`).
- **Cambia para las otras pantallas:** el encabezado "Respaldatoria" pasa a "Expediente de concurso" donde `columnaRespaldatoria="concurso"`; el campo "Especialidad..." de la barra superior se quitó en todas las pantallas que usan `ConcursosListaTab`; `subEstadoLabel` da formato único también a valores no catalogados.
- **Paso (1 a 5):** CPH por sub-estado a…q; CEETPS por el número ("2 - autorizado" = 2, "3 - dispo llamado" = 2, "4 - ifacs" y "5 - insal" = 4, "6 - tad", "7 - dispo designación" y "8 - finalizado" = 5). `q-desierto` = paso 1.
- **Falta en la base:** `p-suspendido` no dice en qué paso estaba; el Excel lo dice en ETAPA TABLERO, pero `dim_concurso` solo guarda `etapa` 1 o 2. Con etapa 1 se muestra paso 1; con etapa 2 no se resalta ningún paso (solo se marca el 1 como hecho). Propuesta: columna `etapa_tablero` en `dim_concurso` que cargue el Actualizador, y mapear sorteo = 2, inscrip/examen/para dispo/o.m. = 3, tad/adj./firma/apto médico/informe final/notif. agente/alta en sial = 5.
- **Fecha de expediente:** `dim_concurso` no tiene fecha de expediente; el orden usa la clave AAAA-número de `ee_concurso` (año y número como enteros, sin expediente al final).

### D2: operaciones sobre cargos existentes (rama `d2-operaciones-cargo`, 2026-12-03)

Decisión de Jorge: las cuatro operaciones no se bloquean, se hacen funcionar. Reglas aprobadas en `.agents/tasks/d2-operaciones-cargo/reglas.md` (v3, puntos 1-4 de la sección 8 aprobados).

- **Estado real:** Eliminar deja el origen `No vigente` sin crear cargo. Pasar a POF y Modificar cargo POU dan de baja el origen y crean un solo cargo en `dim_cargos` (con ocupante, Pasar a POF mueve las filas abiertas de `dim_actividad_hechos`). Editar Estructura hace upsert en `dim_cargos_reparticion` sin crear cargo ni cambiar estado. El alta nueva ya no escribe en `cargos`: crea en `dim_cargos` y `dim_concurso`. Rechazar no escribe.
- **Autorización:** cadena director (solo si el origen tiene concurso abierto; en el alta nueva, siempre) → SGRASV. El cargo se crea o modifica al aprobar SGRASV.
- **Resultado visible:** `dim_solicitudes_alta.cargos_creados_codigos` guarda los códigos dim y `adjuntarCargosCreados` los resuelve contra `dim_cargos`.
- **Archivos web tocados (2):** `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx` (D2) y `apps/web/index.html` (título de la pestaña DGAYDRH, commit `19add2a`, ajeno a D2). Los marcadores `pou_*:` y `nodo:…|origen:` llevan el código de cargo (`cargoOrigenCodigo ?? cargoOrigenId`). No se tocó el wizard de concursos.
- **Selector del wizard (cambia lo que ve el usuario):** el buscador de cargos de las cuatro operaciones ahora lista `dim_cargos` (`GET /api/v1/dim-incidencias/cargos?universo=pou|estructura`, solo Vigente) y no la tabla legacy `cargos`. Los códigos que se ven pasan de 6 dígitos legacy a los de `dim_cargos` (ej. `CPH-P-00042`). Ocupado/vacante sale de la actividad abierta en `dim_actividad_hechos` y, sin ella, de `dim_cargos.sub_estado`. El código dim es la única clave de origen (se eliminó el respaldo por UUID). Requiere permiso `dim_incidencias:ver`.
- **Migraciones escritas, SIN aplicar (en orden):** `20261219000000_dim_solicitud_alta_cargos_codigos` y `20261219000100_dim_cargos_reparticion`. Hay que aplicarlas antes de desplegar este código.
- **Cambios de comportamiento del alta nueva:** una carrera sin código de regla de carrera da 409 al aprobar; el código dim lleva 5 dígitos (`CPH-P-00042`); las etiquetas de la solicitud ya no se propagan a los cargos.
- **Pendientes:** leer `dim_cargos_reparticion` en el organigrama (`conduccion.dim.ts` no se tocó); probar con datos reales (los tests usan mocks); `scripts/sync-cargos-msgc/limpieza.test.ts` falla de antes (exige clasificar tablas `dim_*`).

### Cambio de contrato de Retenciones (B-16, rama `jorge-bugs-x5-reconcile`)

Decisión de Jorge (2026-12-01): Retenciones pasa entero a `dim_*` y reemplaza la opción 1 ("ajustemo para que no use legacy. quedarnos con la version nuestra.").

- **Rutas por `codigoCargo`** en lugar de `:cargoId`: `GET /retenciones/cadena/:codigoCargo`, `GET /retenciones/cargo/:codigoCargo`, `POST /retenciones/:codigoCargo/renovar`. Registrar, titular cesa y vencimientos también usan `dim_cargos` y `dim_actividad_hechos`.
- **Eliminado:** `listValidacionRetencionesDimService`, `listRetenidosDimService`, el parámetro `?fuente=legacy` y el campo `accionable`.
- **`packages/types/src/index.ts`:** los tipos de Retenciones se identifican por `codigoCargo`; se quitó `accionable`.
- **Archivos web tocados (10):** `retenciones/components/CadenaRetencionPanel.tsx`, `CadenaRetencionTree.tsx`, `RenovarPeriodoModal.tsx`; `retenciones/hooks/useCadenaRetencion.ts`, `useVencimientos.ts`; `retenciones/pages/RetencionesListaPage.tsx`, `ValidacionRetencionesPage.tsx`, `VencimientosPage.tsx`; `cargos/pages/CargoDetailPanel.tsx`; `organigrama/components/PersonaModal.tsx`.
- **Migración `20261218000300_dim_retencion_cadena`** (columnas de cadena en `dim_cargos` y `dim_actividad_hechos`): escrita, **sin aplicar**. Hay que aplicarla antes de desplegar este código; sin ella las rutas de Retenciones fallan.

### Archivos compartidos o tuyos que tocó Jorge

| Archivo                                                                                      | Qué cambió                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                                       | Modelo nuevo `DimTransferenciaDeclarada` (`dim_transferencias_declaradas`). Migración `prisma/migrations/20261216000000_dim_transferencias_declaradas` **aplicada en `ep-crimson-band`** (se renombró desde `20261215000000_…` para no chocar con `20261215000000_dim_incidencias_puesto`, que vino de `main`) |
| `apps/api/src/app.ts`                                                                        | Registro de `/api/v1/transferencias`                                                                                                                                                                                                                                                                           |
| `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx`                                       | Pestaña **Transferencias**: deja `localStorage` y usa los endpoints nuevos. Se quitó el bloque "Cargo destino" (hospital/carrera/puesto): el cargo sale del puesto del padrón. Los 5 campos del formulario no cambiaron                                                                                        |
| `apps/web/src/modules/cargos/hooks/useTransferencias.ts`                                     | Hook nuevo                                                                                                                                                                                                                                                                                                     |
| `apps/web/src/app/router.tsx`                                                                | Fuera las rutas de las 4 pestañas viejas; ahora redirigen a `/carga-semanal`                                                                                                                                                                                                                                   |
| `apps/web/src/shared/components/layout/AppShell.tsx`                                         | Menú Importación solo con Carga Semanal; badge del header sobre sesiones `pendiente_confirmacion`                                                                                                                                                                                                              |
| `apps/web/src/modules/importacion/components/ImportacionLayout.tsx`                          | Una sola pestaña                                                                                                                                                                                                                                                                                               |
| `apps/web/src/modules/carga-semanal/pages/CargaSemanalPage.tsx` · `hooks/useCargaSemanal.ts` | Botón "↓ Excel"; `useCargaSesiones` acepta `{ enabled }`                                                                                                                                                                                                                                                       |
| Borrados                                                                                     | `PadronPage.tsx`, `BajasConsolidasPage.tsx`, `OrganigramaArbolPage.tsx`, `PouCargaPage.tsx`                                                                                                                                                                                                                    |

### Endpoints nuevos

| Endpoint                                                                                | Uso                                                                                                                                          |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/transferencias?estado&siglaDestino`                                        | Lista. Estados: `declarada` → `en_padron` → `confirmada`                                                                                     |
| `POST /api/v1/transferencias`                                                           | Declarar (apellido, nombre, CUIL, sigla origen, sigla destino)                                                                               |
| `POST /api/v1/transferencias/:id/confirmar`                                             | Crea/vincula el cargo en `dim_cargos` (`codigo_cargo = id_sial_rol`). 409 si el cargo está en otro efector, 422 si no pasa la validación POU |
| `DELETE /api/v1/transferencias/:id`                                                     | Borra una no confirmada                                                                                                                      |
| `GET /api/v1/pou/validar-cargo?sigla&literalPuesto&especialidad`                        | Validación POU (solo guardia y jefes de unidad/sección; para el resto `aplica:false`)                                                        |
| `POST /api/v1/organigrama/nodos` · `PATCH /api/v1/organigrama/nodos/:codigoReparticion` | Alta/edición de nodos de `dim_organigrama`                                                                                                   |
| `GET /api/v1/carga-semanal/sesiones/:id/exportar`                                       | Excel del padrón procesado                                                                                                                   |

La transferencia pasa a `en_padron` sola cuando se confirma una Carga Semanal con Cargos_salud y el CUIL aparece en la sigla destino.

### Personas sobre `dim_*` (2/12, rama `personas-dim`)

- **Contrato:** `GET /api/v1/personas`, `/:id`, `/:id/sial-roles` y `/:id/bajas-sial` usan el **CUIL** como `id` (un id que no sea de 11 dígitos o que no exista devuelve 404). Los filtros de catálogo mandan ids dim: `hospitalId` = sigla del efector, `escalafonId` = nombre del escalafón, `codigoRegistroId` = código de registro, `puestoCargoId` = `dim_tipos_cargos.id`, `especialidadPuestoId` = `dim_especialidades.id`. Endpoint nuevo `GET /api/v1/personas/catalogos` con esos catálogos.
- **Archivos web tocados (10 + tipos):** `personas/pages/PersonasPage.tsx`, `personas/pages/PersonaDetailPanel.tsx`, `personas/hooks/usePersonas.ts`; `shared/components/filtros/FiltrosCatalogo.tsx` (se separó `FiltrosCatalogoView`, sin hooks; el resto de los módulos sigue igual) y `FiltrosCatalogoUniones.tsx` (prop opcional `catalogo`); `cargos/pages/CargoDetailPanel.tsx` y `organigrama/components/PersonaModal.tsx` (links a `/personas/:cuil`); `concursos-ceetps/components/JuradoAsignacionPanel.tsx`, `concursos-ceetps/pages/ConcursoCeetpsWizard.tsx` y `concursos-cph/pages/ConcursoCphWizard.tsx` (tipos y filtros); `packages/types/src/index.ts` (`concursosCeetpsDesignado`).
- **Qué se nota:** los botones de comisión del detalle se ocultan y el panel de cadena de mando no trae datos para el CUIL. Los wizards CPH/CEETPS y la asignación de jurado CEETPS siguen sin poder designar (esperan el uuid legacy de la persona).

### Qué te queda / qué conviene revisar

- **G-A2 Transferencias:** la pantalla ya está conectada. **Verificado en laboratorio (2026-12-01):** declarar una transferencia (CUIL ficticio), verla en la tabla con "Sin padrón — esperando" y eliminarla con ×; laboratorio quedó idéntico (detector de tablas `[]`). Falta probar declarar → carga semanal con el CUIL → "apareció en padrón" → confirmar (crea cargo): necesita subir un archivo cargos-salud con una persona real y revertir la sesión. Las transferencias guardadas en `localStorage` (`srrhh_transferencias`) no se migran.
- **G-A1, G-A3, G-A4, G-A5:** sin cambios de contrato por parte del backend. Los fixes de G-J4/G-J5/G-J6 cambian mensajes de error y validaciones (Alta por Baja valida hospital, concurso duplicado y baja anulada; Cobertura solo 37/23 y 22 tolerado).
- **Bugs que reportaste (B-12 a B-18):** siguen abiertos del lado de Jorge; se ven después del merge.
- Si un usuario no admin necesita Carga Semanal, hay que darle `carga_semanal:ver` (hoy solo admin, por decisión).
- **Actualizadores (CONCURSOS):** pestaña nueva `/actualizadores` en Importación, visible con `actualizadores:ver` (admin pasa siempre). Se suben el Excel CPH y el CEETPS, se revisan las diferencias (nuevos, modificados, sin cambios, ambiguos, no actualizados, solo en sistema) y al confirmar se cargan altas y modificaciones, una transacción por archivo. Solo `dim_*`. **Cargos** queda deshabilitado ("próximamente").
- **Migraciones pendientes de aplicar, en orden:** `20261217000000_actualizadores_concursos` y `20261217000100_permisos_actualizadores`. Todavía no se aplicaron en ninguna base.
- **Archivos compartidos tocados por Actualizadores:** `apps/api/src/app.ts` (registro `/api/v1/actualizadores`), `apps/web/src/app/router.tsx`, `prisma/schema.prisma`, `ImportacionLayout.tsx` y `AppShell.tsx` (pestaña, submenú y resaltado de Importación).
- **Endpoints nuevos** (`/api/v1/actualizadores`): `POST /concursos/upload`, `GET /sesiones`, `GET /sesiones/:id`, `GET /sesiones/:id/items`, `POST /sesiones/:id/confirmar`, `DELETE /sesiones/:id`, `POST /mapeo-cargo`, `GET /mapeo-cargo/discrepancias`.

### Comisiones y cadena de mando (rama `feat/quitar-comisiones-cadena-mando-dim`)

Archivos web tocados: `personas/pages/PersonaDetailPanel.tsx` (sin botones ni modal de comisión); borrados `comisiones/components/ComisionModal.tsx` y `comisiones/hooks/useComisiones.ts`. `CadenaMandoPanel.tsx` no cambió: `personaId` es el CUIL.

---

## Decisiones de Jorge del 3/12: Códigos MSGC, Árbol, transferencias y revista

Fuente: mapeo MSGC oficial cargado en `dim_mapeo_cargo` (52.555 filas; hoja NOMINAL = id_sial_rol → código de cargo). Hay 15.466 casos con el mismo prefijo y otro número; en 14.359 el código del mapeo ya lo tiene otra persona en el sistema (observación O-29 de Agustín). Por eso la renumeración se hace toda junta, incluidos concursos y retenciones. La renumeración masiva de datos es un paso aparte; este bloque cubre el código.

| #   | Tema                                | Decisión                                                                                                                                            |
| --- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Códigos distintos al mapeo          | Manda el mapeo. Se renumera de forma consistente (cargos, actividades, concursos y retenciones) para que no queden dos personas con el mismo cargo. |
| M2  | Mismo prefijo, otro número          | Manda el prefijo del mapeo.                                                                                                                         |
| M3  | Resto de las diferencias            | Manda el mapeo, con renumeración consistente.                                                                                                       |
| M4  | Códigos que no aparecen en el mapeo | Se busca el código en el mapeo. Lo que quede se evalúa con un informe Excel de vigentes / no vigentes.                                              |
| C1  | Subestados                          | Para el MVP solo los subestados de la etapa 1. El resto queda con la etapa declarada, sin indagar. Se revisa flujo por flujo después del MVP.       |
| D1  | Titular cesa (R)                    | Fuera del MVP. Regla en `SPRINT_32_DISENO_cierre_dim.md`.                                                                                           |
| X-6 | Nodos manuales del Árbol            | Se conservan (ver abajo).                                                                                                                           |
| X-7 | Validación POU en transferencias    | Se saca.                                                                                                                                            |
| D11 | Situación de revista                | Normalizada; los procesadores guardan el valor normalizado.                                                                                         |

**Qué hace el código (rama `msgc-renumeracion`):**

- **Cargas futuras (M2/M3).** `procesadores/mapeo-msgc.ts` busca el código en `dim_mapeo_cargo` (fuente `nominal`) por `id_sial_rol`. `cargos-salud.ts` lo usa en `dim_actividad_hechos.codigo_cargo` y en el `codigo_cargo` del cargo nuevo. Si el id_sial_rol no figura en el mapeo o tiene dos códigos distintos, se mantiene el comportamiento anterior (actividad sin código, cargo con el id_sial_rol). Si el código del mapeo ya existe en `dim_cargos`, o ya lo tomó otro puesto del mismo lote, el puesto usa su id_sial_rol tanto en el cargo como en la actividad (mismo valor en los dos lados) y se registra un aviso, para que `skipDuplicates` no lo descarte en silencio; la renumeración masiva lo resuelve.
- **Situación de revista (D11).** `cargos-salud.ts` y `bajas-salud.ts` guardan siempre `activo`, `retencion de cargo` o `comision`: minúsculas, sin acento, sin guion bajo ni guion.
- **Transferencias (X-7).** `confirmarTransferenciaService` ya no llama a `asegurarCargoEnPou`. La transferencia solo ve un CUIL cargado en el padrón y crea el cargo cuando el puesto aparece en `dim_puestos` según lo declarado. `asegurarCargoEnPou` sigue en las operaciones de la POU (D2).
- **Árbol (X-6).** Se distinguen con la columna `dim_organigrama.origen` (`arbol` por defecto, `manual` para lo creado o editado con `POST/PATCH /organigrama/nodos`). Elegí una columna y no una lista de códigos aparte porque viaja con el nodo y no se desincroniza. La carga del Árbol ya no hace TRUNCATE: borra todo salvo los nodos `manual` cuyo código no viene en el archivo. Cuando el Árbol oficial trae el código, manda el archivo y el nodo pasa a `arbol`. Un nodo manual que falta en el archivo no cuenta como "eliminado" en el diff. Migración `prisma/migrations/20261220000000_dim_organigrama_origen/migration.sql`: **escrita y sin aplicar**. Hasta aplicarla, la carga del Árbol y el alta/edición de nodos fallan en una base sin la columna. La ruta vieja `POST /organigrama/upload` (sin pantalla, O-25) aplica el mismo criterio. Los nodos manuales que ya existen quedan como `arbol` por el default de la migración: hay que marcarlos con el `UPDATE` comentado al final de la migración antes de la primera carga del Árbol. Se acepta que un nodo oficial editado quede `manual` y se conserve aunque el Árbol lo elimine después, hasta que RRHH lo borre.

---

## Decisiones a tomar (consolidado, 2026-12-01)

Cada una tiene su detalle más arriba. Ninguna se ejecutó sin decidirse.

| #   | Decisión                                                                                                                                                                                                                                                                                                                   | Quién                          | Opciones / recomendación                                                                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Duplicados de incidencias de baja (B-22)**: 2.099 filas repetidas en laboratorio                                                                                                                                                                                                                                         | Agustín + Jorge                | (a) Jorge actualiza su API y se borran solo las copias; (b) borrar la sesión `5f9c811a…` completa; (c) dejarlas. Recomendado (a). Consulta de verificación en "Decisión pendiente: duplicados…" |
| D2  | **Operaciones sobre cargos existentes**: reglas aprobadas por Jorge e implementadas en la rama `d2-operaciones-cargo` (Eliminar → origen No vigente; Pasar a POF y Modificar → baja del origen y un solo cargo nuevo; Editar Estructura → `dim_cargos_reparticion`; alta nueva → `dim_cargos` en cadena director → SGRASV) | Jorge (+ Negocio para ajustes) | **Resuelto en código, no se bloquean.** Pendiente: aplicar las 2 migraciones, probar con datos reales, leer la repartición en el organigrama                                                    |
| D3  | **Retenciones (B-16)**: modelo para las acciones que escriben (confirmar, renovar) y Vencimientos                                                                                                                                                                                                                          | Agustín + Jorge                | Hoy: listados en `dim_*`, acciones y Vencimientos en legacy. Opciones 1/2/3 en "Dato para decidir B-16". Recomendado: dejar así para el MVP y diseñar el modelo `dim_*` después                 |
| D4  | **Cifras de Validación**: pasó de 1.490 a 71 personas                                                                                                                                                                                                                                                                      | Quien opera Retenciones        | Confirmar que 71 es lo esperado antes de desplegar                                                                                                                                              |
| D5  | **Regla R-01** en Validación: se ofrecen pares que la regla rechaza con 409                                                                                                                                                                                                                                                | Agustín                        | ✅ Resuelto (3/12): botón deshabilitado con el motivo. Confirmar con Negocio los 21 casos sin ningún botón habilitado                                                                           |
| D6  | **Datos de `dim_*` (B-19)**: `dim_actividad_hechos.codigo_cargo` guarda la carrera y `dim_cargos.estado` mezcla etiquetas con códigos                                                                                                                                                                                      | Jorge                          | Corrección de datos, **después de ver Neon producción** (no tocar sin tu OK)                                                                                                                    |
| D7  | **X-5**: formato del código de cargo en transferencias (`id_sial_rol` hoy)                                                                                                                                                                                                                                                 | Jorge                          | —                                                                                                                                                                                               |
| D8  | **X-6**: nodos creados a mano vs. TRUNCATE de `dim_organigrama` en la carga del Árbol                                                                                                                                                                                                                                      | Jorge                          | ✅ Se conservan hasta que aparezcan en el Árbol oficial (ver "Decisiones de Jorge del 3/12")                                                                                                    |
| D9  | **X-7**: la validación POU (G-J2) solo aplica a transferencias; el alta legacy no la usa                                                                                                                                                                                                                                   | Jorge                          | ✅ Se saca de transferencias; queda solo en las operaciones de la POU (D2)                                                                                                                      |
| D10 | **Laboratorio compartido**: dos personas escribiendo en la misma Neon                                                                                                                                                                                                                                                      | Agustín + Jorge                | Acordar quién la usa y cuándo; usar `dim_carga_sesiones` para ver actividad ajena                                                                                                               |
| D11 | **Helper `normalizarSituacionRevista`**: no convertía `_` en espacio (1.391 `retencion_de_cargo`)                                                                                                                                                                                                                          | Jorge                          | ✅ Normalizado en datos; los procesadores guardan el valor normalizado (3/12)                                                                                                                   |
| D12 | **Pantallas que leen datos legacy sin actualizar** (ver abajo)                                                                                                                                                                                                                                                             | Agustín                        | Auditado (3/12), ver "Pendientes sin dependencias". **Falta decidir** (hay propuesta)                                                                                                           |
| D13 | **API vieja** (`/incidencias`, `/padron`, `/bajas-sial`) sin pantalla que la use                                                                                                                                                                                                                                           | Agustín + Jorge                | Eliminar en un cambio aparte, con revisión                                                                                                                                                      |

### Limpieza de pantallas (2026-12-01)

Eliminadas por no tener uso: **Incidencias** (`/incidencias`, módulo `modules/incidencias`: la reemplaza Incidencias MSGC; `/incidencias` redirige a `/dim-incidencias`), **PadronDiffPage** (`/padron/:id`) y **BajasSialDiffPage** (`/bajas-consolidadas/:id`): ninguna pantalla viva enlazaba a las dos últimas desde que Jorge dejó la Carga Semanal como única vía. Se conservaron los hooks que otras pantallas siguen usando (`usePadron` → Presentación; `useBajasSial` → Bajas). Typecheck limpio y 215 pruebas pasan.

**A revisar (D12):** _Bajas → Vinculaciones_ lee `baja_sial_*` (última carga 17/11); _Presentación_ usa los snapshots del padrón legacy (`padron_snapshots`, último 15/11); _Dotación_, _Reportes_, _KPIs_ y _Personas_ no se auditaron todavía: hay que confirmar de qué tablas leen.

## Qué queda por hacer (aparte de las decisiones), 2026-12-01

**Estado:** tareas de las semanas 1 a 3 cerradas (G-A1 a G-A5, criterios de semana 3 verificados). Lo que sigue no es del plan original sino de verificación y cierre.

### 1. Verificación de Importación (Carga Semanal) e Incidencias MSGC — PENDIENTE (en curso)

Ya probado: subir Bajas Salud → revisar → aprobar → revertir; historial; pestañas Desaparición y Cambios de campos (en pantalla); Iniciar concurso (solo por API); conteos con duplicados.

**Checklist de Incidencias MSGC** (`/dim-incidencias`):

- [x] Las 5 pestañas cargan sin error y los conteos coinciden con la base (2026-12-02: Bajas 4.203 = 2.104 puestos distintos, duplicados B-22; Puestos nuevos 54; Desaparición 0; Cambios de campos 13; Bloqueados 145).
- [x] Filtros por efector y carrera en las 5 pestañas (2026-12-02).
- [x] Paginación en Bajas (1/43 → 2/43). Cambios de campos tiene 13 filas, una sola página (2026-12-02).
- [ ] "Iniciar concurso" desde la pantalla (escribe: probar con reversión).
- [ ] "Descartar" desde la pantalla (escribe: probar con reversión).
- [x] Bloqueados: abre el detalle lateral y está el botón copiar id (2026-12-02; no se verificó el contenido del portapapeles). Ver sospecha de fechas abajo.
- [ ] Mensajes cuando hay menos de 2 cargas completadas.

**Checklist de Importación** (`/carga-semanal`):

- [ ] Subir un Árbol, un POU de ocupación y un POU decreto (**reemplazan tablas completas y no se revierten con los scripts de prueba: pedir OK explícito**).
- [x] Botón "↓ Excel" del historial (2026-12-02: descarga un .xlsx de 42,5 MB; tarda varios segundos).
- [ ] Rechazar una carga (la sesión queda descartada y no aplica nada).
- [x] Archivo mal nombrado o que no es Excel: mensaje claro y "Procesar" deshabilitado (2026-12-02). _Falta: Excel bien nombrado con contenido inválido (escribe)._
- [ ] Varios archivos juntos: la revisión muestra el origen por archivo y el orden de aplicación (Bajas → Cargos → POU → Árbol).
- [ ] Carga con 0 diferencias.

**Cambio (2026-12-02):** los tres `window.confirm` de Importación (confirmar sin revisar, aprobar y aplicar, rechazar) usan ahora el modal del sistema (`useConfirm`). `tsc` y 215 tests en verde; falta verlo en pantalla (requiere una carga pendiente). El botón de descartar del **listado** del historial no pide confirmación.

**Verificación en navegador (2026-12-02, solo lectura, API sobre `ep-crimson-band`):**

🔴 **BLOQUEANTE PARA LA DEMO — ningún concurso se puede abrir ni trabajar (confirmado).**

- `concursos` (legacy) tiene **0 filas**; `dim_concurso` tiene **2.046**.
- Concursos CPH y CEETPS (pestaña legacy) muestran "Sin resultados".
- La pestaña "Concursos dim" lista pero las filas no tienen ninguna acción.
- Concursos MSGC → Detalle muestra "Sin concurso legacy vinculado": solo lectura y etiquetas.
- Gestión de Concursos (`/cargos/concurso`) → "Ver" navega a `/concursos/ceetps/<id dim>/wizard` y la API legacy responde **404**: "No se encontró el concurso."
- Causa: el wizard usa `/api/v1/concursos-cph|ceetps` y los puentes `*LegacyId` ya no existen. Opciones: (a) adelantar parte de la FASE 6 del sprint 32 (reapuntar el wizard a `dim-concursos-*`, con la brecha de endpoints documentada allí); (b) para la demo, mostrar solo listados y detalle, sin wizard, y ocultar los botones "Ver" que fallan.

🔴 **CONFIRMADO — las fechas cargadas en `dim_*` están mal (código corregido, datos sin reparar).**

- Los Excel traen las fechas como texto `DD/MM/AAAA`; `parseFecha` (`cargos-salud.ts` y `bajas-salud.ts`) usaba `new Date(texto)`, que lee `MM/DD`: con día ≤ 12 **invertía** día y mes; con día > 12 **perdía** la fecha.
- Evidencia en laboratorio: día ≤ 12 en 89-100 % de `padron_exist`, `pou_desde`, `bajas_exist`, `puesto_hasta`, `fecha_nacimiento`; `fecha_nacimiento` solo con valor en 21.723 de 50.737 (en el Excel el 59 % tiene día > 12).
- **Impacto probable en bajas:** `bajas_salud` solo trata como baja las filas con `CARGO_HASTA` leído, así que las bajas con día > 12 no cerraban actividad ni generaban incidencia (no verificado con un archivo de bajas original).
- **Corregido (2026-12-02):** `procesadores/fecha.ts` compartido (DD/MM/AAAA, centinela 01/01/4000, rechaza fechas imposibles) con pruebas; verificado contra `Cargos_salud_20260913.xlsx` (49.106 filas, 0 fechas perdidas).
- **Pendiente (decidir con Jorge):** los datos ya cargados siguen mal en laboratorio y probablemente en producción. Opciones: volver a cargar los archivos originales desde cero, o un script de reparación (solo sirve para las invertidas; las perdidas requieren el Excel). La primera carga tras el cambio mostrará muchos "modificados" en fechas.

### 2. Auditar pantallas que leen datos legacy desactualizados

✅ Auditoría hecha el 3/12: tabla por pantalla en "Pendientes sin dependencias". Los slides de Presentación son cifras fijas de ejemplo. Falta decidir qué se oculta (D12).

### 3. Pruebas automáticas faltantes

Sin pruebas propias: B-12 (dedupe de incidencias), B-17/B-23/B-24 (`crearDimConcursoDesdeBaja`), `parsearNodoEstructura`, y las listas de Retenciones desde `dim_*`.

**Hecho (2026-12-01):** `dim-incidencias-concurso-desde-baja` (B-17/B-23/B-24 + `parsearNodoEstructura`), `retenciones-listados-dim` (B-16) y `bajas-salud-incidencias-dedupe` (B-12/B-15): 38 pruebas, todas pasan.

### 3b. Suite del API en rojo — EN CURSO (agregado 2026-12-01)

`vitest run` en `apps/api` daba 25 archivos / 167 tests fallando. **Queda 1 archivo / 5 tests** (`limpieza.test.ts`); el resto de la suite está en verde.

**Corregido (2026-12-01):**

- Mocks que usaban los modelos renombrados (`autorizacion` → `dimAutorizacion`, `solicitudAlta` → `dimSolicitudAlta`, `etiquetaSolicitudAlta`, `pouOcupacion` → `dimPouOcupacion`) en 10 archivos.
- Pruebas que exigían auditoría (`corregir-tipo-concurso`, `concursos-cph-om-salto`): `audit_logs` fue eliminada, la corrección de tipo y la designación desde OM **ya no dejan registro de auditoría** (decisión previa, ahora documentada en los tests).
- Capellán salió del Anexo II (decisión de Jorge, ya en `acronimoMsgc.ts` y `derivarRegimen.ts`): actualizados `derivarRegimen`, `crPorCarrera` y `padron.historico.helpers`.
- `solicitudes-alta-pdf`: el literal "guardia" activa el PDF de norma POU; el fixture usaba un puesto de guardia.
- `sync-cargos-msgc/sistemaReadonly` y `jsonLote`: revisaban todos los `.ts` del directorio, que acumula ~100 scripts de un solo uso que escriben a propósito. Ahora solo revisan los módulos del sync.
- **Regresión real corregida:** el alta aprobada (B-23) llamaba `crearDimConcursoDesdeBaja` una vez por cargo (~8 consultas por cargo dentro de la transacción: el N+1 que ya causó "Transaction not found" contra Neon). Nueva `crearDimConcursosParaCargosTx`: consultas constantes sin importar la cantidad de cargos (2 escrituras). Lo detectó la prueba de presupuesto de consultas de `alta-concursos-automaticos`.

**D13 ejecutada (2026-12-01, decisión de Agustín):** se eliminó la API vieja de incidencias: `incidencias.routes/service/schema/tipos/baja-sin-concurso/bloqueados/persistidas` con sus tests, y su registro en `app.ts` (`/api/v1/incidencias`). **Se conservan** `incidencias.gestionable.ts` (`tipoConcursoDeCargo`, regla viva CPH/CEETPS que importan 8 módulos), `incidencias.clasificacion.ts` y `incidencias.paso12.ts` (lo usa `padron.service`); sus tests se actualizaron a la regla vigente (Capellán fuera del Anexo II; `baja_sin_concurso` solo para vigentes en la baja SIAL). Quedan `/padron` y `/bajas-sial` de la D13.

**Pendiente (5 tests):**

- `scripts/sync-cargos-msgc/limpieza.test.ts`: la clasificación de tablas de la herramienta de limpieza (que BORRA) no conoce ~50 tablas `dim_*` y lista 16 que ya no existen. `limpieza.ts` lo importan `dry-run`, `repoPrisma`, `sistemaReadonly`, `sincronizar` y `reporteCsv`: retirarla implica retirar toda la herramienta `sync-cargos-msgc` (15 archivos de test, ~130 scripts). Decisión de Agustín: retirar; **falta confirmar el alcance** (mover todo el directorio a un archivo fuera de la suite).
- Hallazgo: `padron.service.ts:4621` (`marcarTransferenciaService`) llama `prisma.solicitudAlta.create`, un modelo que ya no existe; falla en ejecución si esa ruta del padrón legacy se usa (sin pantalla desde el 1/12; entra en D13 `/padron`).
- `tsc` tiene errores de tipos previos en `dim-concursos-*`, `dim-kanban`, `dim-incidencias.service` (línea ~419), `notificaciones.service` y `padron.service`; ninguno introducido por esta tanda.

### 4. Documentación

- ✅ `Doc/Contratos/Contrato_Datos.md` actualizado (2026-12-01): `dim_cargos` y `dim_transferencias_declaradas` documentadas, `dim_incidencias` y `dim_concurso` al día con el esquema, flujo incidencia → concurso reescrito sin los puentes `*LegacyId`.
- **Hallazgo al documentar (a verificar en el navegador):** el wizard sigue usando la API legacy de concursos (`concursos_cph`) y no hay puente con `dim_concurso`. El frontend lee `concursoCphLegacyId` / `concursoCeetpsLegacyId` (`DimConcursosPage.tsx:46`, `useBandejaGestionDim.ts:23`), que la API ya no devuelve: el link al wizard desde un concurso `dim_*` queda en `null` y la bandeja navega con el id de `dim_concurso`, que no existe en las tablas legacy. Decidir: (a) wizard sobre `dim_*` (el módulo `dim-concursos-cph` ya tiene jurado, inscriptos y orden de mérito), o (b) restituir un puente. Probar primero abriendo desde `/dim-incidencias` y desde la bandeja un concurso creado por baja.
- Eliminar los endpoints viejos `/incidencias`, `/padron`, `/bajas-sial` (D13) cuando se decida.

### 5. Despliegue y cierre del 18/12

- [ ] Verificar con `prisma migrate status` que Neon **producción** tenga las migraciones 20261201 → 20261216 (sin aplicar nada sin confirmación explícita).
- [ ] Que Jorge traiga mis arreglos a su API (B-12 en particular) y se limpien los duplicados (D1).
- [ ] Rotar la clave de Neon (B-14; Jorge).
- [ ] Revisar `jorge-loyo/main` (producción): hoy está unos 50 commits atrás de `origin/main`; no se empujó.
- [ ] Decidir qué operaciones se demuestran el 18/12 (ver D2).
- [ ] Demo interna.

### Estado del repositorio

`origin/main` y `origin/agustin` están alineados (último commit de código: `2fb68da`). Producción (`jorge-loyo/main`) sin tocar. Probar con reversión: foto de tablas antes y después (`touch_detector`), respaldo de filas legacy **fuera del contenedor** (se pierde al reconstruir la API), y mirar `dim_carga_sesiones` antes de revertir (el laboratorio es compartido).

## Merge del trabajo de Jorge (2026-12-02, `316a342`)

Fast-forward de 30 commits, sin conflictos. API local reconstruida (el cliente Prisma estaba viejo).

**Pruebas:** frontend 221 en verde y `tsc` limpio; API 1.770 en verde y las 5 de siempre (`sync-cargos-msgc`). Una prueba de Agustín (`dim-incidencias-concurso-desde-baja`) quedó con el simulador viejo tras unificar `crearConcursoDimTx`; se actualizó la prueba, no el servicio.

**Estado de `ep-crimson-band` (solo lectura)**

- Las migraciones `20261217*` y `20261218*` **ya están aplicadas** (la sección "Para Agustín" todavía dice que no). Producción sin verificar.
- B-22: duplicados de incidencias de baja limpios (2.104 filas = 2.104 puestos).
- B-19: `dim_actividad_hechos.codigo_cargo` ahora trae códigos de cargo (46.402 de 48.597 abiertas cruzan con `dim_cargos`).
- **Fechas: siguen sin reparar** (11 % de `puesto_desde` con día > 12; en el Excel ronda el 59 %).
- En pantalla cargan Validación (28), Retenidos (1.578), Vencimientos (0) y Actualizadores. No se probó ninguna acción que escriba.

**🔴 Hallazgo (O-28): la cadena de retención no funciona desde la ficha del organigrama**
`PersonaModal` pide `/retenciones/cadena/:codigoCargo` con el código **legacy** que muestra el organigrama, y el servicio busca en `dim_cargos`, que usa otra codificación: `404` (visto con `CPH-D-000007`). De 3.767 códigos legacy de jefaturas, ninguno existe en `dim_cargos`. Propuesta: que el organigrama tome el código de `dim_actividad_hechos.codigo_cargo` (posible ahora que B-19 está corregido); cambian los códigos visibles. Revisar también `CargoDetailPanel` (pantalla de cargo legacy), sin verificar.

## Retomar acá — pendientes de Agustín (2026-12-03)

**Sin depender de nadie (no escribe en la base)** — hecho el 3/12, ver "Pendientes sin dependencias" abajo

1. ✅ Retenciones/Validación (D5): botón deshabilitado con motivo.
2. ✅ Ficha de cargo (O-31): la cadena se pide con el código de `dim_cargos`.
3. 🟡 Pantallas con datos legacy (D12): auditadas; **falta decidir** qué se oculta o se mantiene.

**Con OK para escribir en laboratorio (foto de tablas y reversión)** 4. Retenciones: registrar → cadena y Vencimientos → renovar → revertir (plan en la sección de abajo). 5. Importación (X-4): rechazar una carga, varios archivos juntos, carga sin diferencias; ver los modales nuevos. Árbol/POU solo coordinando (reemplazan tablas). 6. Incidencias: "Iniciar concurso" y "Descartar" desde la pantalla. 7. Transferencias de punta a punta; origen "Retención de Cargo" del asistente (G-A5); aprobar una solicitud de alta.

**Esperan decisión de Jorge / Negocio** 8. Concursos del 18/12 (propuesta: ocultar "Ver") y bloqueo de las operaciones de D2: la parte de pantalla es nuestra. 9. O-29 (dos numeraciones de código), O-30 (fechas reparadas solo en bajas).

**Cierre** 10. Validar las cifras del organigrama con quien conozca los datos (462 vacantes), probar en producción lo que se despliegue y demo del 18.

## Pendientes sin dependencias (2026-12-03, Agustín)

**D5 ✅** `GET /retenciones/validacion` devuelve `motivoBloqueo` por cargo, con la misma función que usa R-01 al confirmar. En `ep-crimson-band`: 31 personas, 62 botones, 42 deshabilitados; **21 personas quedan con todos los botones deshabilitados** (según R-01 les corresponde una baja).

**O-31 ✅** La ficha no daba 404: el panel nunca aparecía, porque dependía de la cadena en tablas legacy y las retenciones se escriben en `dim_*`. Ahora `GET /cargos/:id` devuelve `codigoCargoDim` (por el `id_sial_rol` del ocupante; cruzan 46.360 de 49.283 cargos ocupados) y el panel aparece solo si la cadena tiene más de un cargo. En pantalla la consulta responde 200. ⏳ Falta ver el panel con una cadena real (no hay ninguna: depende de la prueba de escritura de Retenciones). Un cargo sin ocupante no tiene cómo cruzarse.

**Para Jorge:** se tocaron `retenciones.service.ts`, `cargos.service.ts` y `packages/types`.

**Pruebas:** frontend 226 en verde y `tsc` limpio; API 1.779 en verde y las 5 de siempre (`sync-cargos-msgc`).

**D12 — de dónde lee cada pantalla** (laboratorio; la última carga semanal es del 1/12)

| Pantalla                                             | Fuente                                                                                   | Estado de los datos                                                                 | Propuesta para el 18/12              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------ |
| Reportes → "Presentación — slides" y `/presentacion` | **Cifras fijas de ejemplo en el código** (`data/slide*.mock.ts`)                         | No son datos reales y la pantalla no lo avisa; las rotula con los períodos elegidos | 🔴 Ocultar                           |
| Dotación                                             | Pestaña Legacy (por defecto): `ocupaciones`, `cargos`, `padron_*`. Pestaña MSGC: `dim_*` | `padron_snapshots` al 15/11                                                         | Abrir en MSGC                        |
| Tablero KPIs                                         | `cargos`, `ocupaciones`, `padron_*`, `concursos_cph/ceetps`                              | `concursos_cph` y `concursos_ceetps` con 0 filas                                    | Ocultar                              |
| Reportes (indicadores y evolución)                   | `/kpis/*` sobre tablas legacy                                                            | `padron_snapshots` al 15/11                                                         | Mantener indicando la fecha de corte |
| Personas                                             | `personas`, `ocupaciones`, `baja_sial_*`                                                 | `personas` al 15/11, `ocupaciones` al 19/11                                         | Mantener indicando la fecha de corte |
| Bajas → Vinculaciones                                | `baja_sial_*` y tablas legacy                                                            | `baja_sial_snapshots` al 17/11                                                      | Ocultar                              |

**Otros hallazgos del día**

- `GET /api/v1/notificaciones` **escribe**: materializa alertas antes de listar. Las verificaciones "de solo lectura" que abran esa lista pueden insertar filas (para verificar, bloquear la ruta).
- Una vez, la API devolvió 500 en varios endpoints por pool de conexiones agotado (`P2024`, 13 conexiones, 10 s). Al reintentar anduvo; no se investigó la causa.

## Re-verificación de Retenciones con el contrato nuevo (2026-12-02, noche, solo lectura)

- ✅ Validación (28 personas, 56 botones), Retenidos (1.578) y Vencimientos (0) responden 200. El formulario de confirmar abre y no deja enviar sin documento de respaldo. No se envió nada.
- Retenidos muestra 1.578, pero hay 1.770 actividades abiertas en retención y solo 1.531 cruzan su código con `dim_cargos` (efecto de O-29, probable).
- Ningún botón de Validación está deshabilitado (D5 sigue: R-01 rechaza al confirmar).
- No hay ningún cargo remplazante en `dim_cargos`: Vencimientos, cadena y renovación no tienen datos con qué probarse sin escribir.
- ⏳ Pendiente con OK: registrar → ver cadena y Vencimientos → renovar → revertir. "Titular cesa" necesita un remplazante con ocupante, y la pantalla no tiene cómo asignarlo.

## O-28 resuelto y corrección de cifras (2026-12-02, noche, Agustín)

**O-28 ✅:** la ficha del organigrama pide la cadena de retención con el código de `dim_cargos` (`codigoCargoDim`, de la actividad abierta). En pantalla se sigue mostrando el código de siempre. Verificado: `200`.

**Corrección: las 288 vacantes informadas el 2/12 estaban mal.** Con las fechas de baja reparadas (B-19) son **462** (3.866 jefaturas activas, antes 4.331). La diferencia son bajas que no estaban registradas: de 838 jefaturas "activas" con fecha de baja pasada, 757 están en `Bajas Salud.xlsx` y 754 coinciden en la fecha exacta. Reemplaza las cifras de O-01 y O-11.

**Hallazgos para Jorge**

- **O-29 — dos numeraciones de código en `dim_*`.** `dim_actividad_hechos` usa p. ej. `CPH-J-P-0999` / `CPH-J-G-0012` y `dim_cargos` `CPH-J-POF-00999`. De las jefaturas activas, 1.550 tienen en la actividad un código que no existe en `dim_cargos`; solo 1.765 de 3.866 conductores cruzan. Retenciones une por ese código, así que para ellos no hay cargo. Relacionado con X-12.
- **O-30 — la reparación de fechas fue solo de `puesto_hasta` de las bajas.** El resto sigue mal: p. ej. `puesto_desde` tiene día > 12 en 11 % de las filas (en el archivo ronda el 59 %). La sección 2.1 lo da por resuelto.
- **O-31 ✅ (3/12)** — la ficha de cargo pedía la cadena de retención con el código legacy. Resuelto: ver "Pendientes sin dependencias".

## Organigrama — inventario de hallazgos (estado al 2026-12-02, cierre del día)

Empezar por acá. Las subsecciones de más abajo son el detalle en orden cronológico; la primera describe el estado **anterior** a los arreglos. Todo medido en laboratorio (`ep-crimson-band`); nada en producción.

### Resueltos

| #    | Hallazgo                                                                                           | Solución                                                                                    |
| ---- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| O-01 | Titulares, retenciones y vacantes salían de `cargos`/`ocupaciones` (sin actualizar desde el 19/11) | Salen de `dim_puestos` (`organigrama/conduccion.dim.ts`). Vacantes 840 → 288; HGACA 106 → 9 |
| O-02 | La carga del Árbol borraba y reinsertaba sin transacción                                           | Una sola transacción                                                                        |
| O-03 | La carga semanal no invalidaba el caché del organigrama                                            | Se invalida al confirmar, también si falla                                                  |
| O-04 | Texto crudo `retencion_de_cargo`                                                                   | "retención de cargo"                                                                        |
| O-05 | Lentitud (Nivel Central ~28 s)                                                                     | Caché compartido de 15 min, menos columnas, consultas en paralelo                           |
| O-06 | El jefe de CeSAC / unidad fija salía de las tablas legacy                                          | Mismo origen que el árbol                                                                   |
| O-07 | El buscador no encontraba por código, co-jefes ni jefes en retención                               | Corregido                                                                                   |
| O-08 | El Diagrama dibujaba las líneas en rulo                                                            | Las filas se ubican según la altura real                                                    |
| O-09 | Los modales de vacantes y persona no cerraban con Escape                                           | Corregido                                                                                   |
| O-10 | Nombres en minúscula en la lista de vacantes de la portada                                         | Capitalizados                                                                               |

### Abiertos — necesitan a quien conozca los datos

| #    | Hallazgo                                                           | Detalle                                                                                           |
| ---- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| O-11 | **Validar las cifras nuevas** antes del 18/12                      | El cambio es grande (840 → 288). Revisar 2 o 3 hospitales                                         |
| O-12 | 19 jefaturas activas no se ven: su repartición no está en el árbol | 17 reparticiones, tabla más abajo                                                                 |
| O-13 | 114 personas encabezan dos o más nodos                             | Ej.: HGACA, el director figura además con un segundo puesto de director en la Subdirección Médica |
| O-14 | 246 nodos con dos o más conductores activos                        | Máximos: Sardá 9, Fernández 6, SAME 6                                                             |
| O-15 | Jefaturas en retención colgando de la raíz del hospital            | Ej.: HGACA, cuatro jefes de unidad. Así vienen en `dim_puestos`                                   |
| O-16 | El CeSAC N° 9 (AP Argerich) quedó sin jefe con el origen nuevo     | Confirmar si es correcto                                                                          |

### Abiertos — datos o modelo

| #    | Hallazgo                                                                                 | Detalle                                                                                              |
| ---- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| O-17 | Áreas Programáticas muestra 0 cargos                                                     | Ningún cargo tiene `cesac_id` ni `unidad_fija_id`                                                    |
| O-18 | 257 de las 288 vacantes no tienen código de cargo                                        | La carga del Árbol por Carga Semanal no genera los cargos de jefatura (hacerlo escribiría en legacy) |
| O-19 | 72 jefaturas sin ficha de persona y 235 sin cargo en legacy                              | No tienen enlace; las fechas salen de `dim_*`, que están mal cargadas                                |
| O-20 | Las fechas se muestran desde legacy cuando existen                                       | Volver a `dim_*` cuando se recarguen o reparen                                                       |
| O-21 | Un nodo con padre inexistente; 15 siglas `DGAH*` fuera de `hospitales` y `dim_efectores` |                                                                                                      |
| O-22 | Código de cargo de vacantes, cargos huérfanos, fichas y enlaces siguen en legacy         | Sprint 32                                                                                            |

### Abiertos — técnicos (hablar con Jorge)

| #    | Hallazgo                                                                                                   | Detalle                                                                                                                                |
| ---- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| O-23 | La carga del Árbol pisa `dim_efectores.nombre` con la descripción normalizada del primer nodo de nivel ≤ 3 | Visto en el código; efecto en datos sin verificar                                                                                      |
| O-24 | Los nodos creados a mano se pierden con la siguiente carga del Árbol                                       | Es X-6 / D8 (resuelto: se conservan, ver "Decisiones de Jorge del 3/12")                                                               |
| O-25 | La ruta vieja `POST /organigrama/upload` sigue existiendo sin pantalla                                     |                                                                                                                                        |
| O-26 | La primera apertura sigue tardando (~12 s en local) y los árboles 4-10 s                                   | ~170 ms de ida y vuelta por consulta desde el equipo local. Sin medir en producción. Para la demo, abrir la portada unos minutos antes |
| O-27 | El caché no se entera de lo escrito por fuera de la API (scripts, otra instancia)                          | Vence a los 15 min                                                                                                                     |

### Sin probar

Carga real de un Árbol (reemplaza la tabla) · alta y edición de nodos (escriben) · detalle de CeSAC y de unidad fija · permisos con un usuario que no sea admin · producción.

## Revisión del módulo Organigrama (2026-12-02, solo lectura, `ep-crimson-band`)

**Conclusión:** funciona en pantalla, pero solo la **estructura** (nodos) sale de `dim_*`. Las personas, los cargos y las vacantes salen de las tablas legacy.

**Probado en navegador:** portada con KPI de vacantes (840), árbol de HGACA con búsqueda, descarga del Excel, Nivel Central, Atención Primaria y listado de Áreas Programáticas. Sin errores de consola en lo capturado. _No probado:_ carga de archivos, alta/edición de nodos, modales de persona y de vacantes, detalle de AP/CeSAC, vista Diagrama en detalle.

**Origen de los datos**

| Dato                                                               | Tabla                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Nodos y jerarquía, selector de siglas                              | `dim_organigrama` (4.309 nodos, 77 siglas, 1 padre inexistente)                 |
| Titulares, retenciones, vacantes del árbol y KPI, Excel, huérfanos | `cargos`, `ocupaciones`, `personas`, `codigos_registro`, `escalafones` (legacy) |
| Nombre de hospital en el KPI                                       | `hospitales` (legacy)                                                           |
| Áreas Programáticas                                                | `areas_programaticas`, `cesacs`, `unidades_fijas_apayc`                         |

`ocupaciones` se actualizó por última vez el 19/11; `dim_actividad_hechos` el 1/12.

**Diferencia medida** (comparación aproximada: mismos criterios de conducción, sin descontar cargos ocultos; fecha de fin futura = vigente)

- De 3.893 titulares de conducción según legacy, 619 (~16 %) no coinciden con `dim_puestos`: 583 figuran en otra repartición, 33 con otra situación de revista y 3 dados de baja.
- 649 jefaturas con JCAT en `dim_puestos` no tienen ocupación vigente en legacy.
- **Sin validar cuál repartición es la correcta:** `cargos.codigo_repa` se reparó a mano el 27/11 y puede diferir a propósito de `dim_puestos.cod_rep`. Ejemplo para revisar con quien conoce el dato: HGACA, Nuñez, Gabriela aparece en Dept. Urgencias (40220515) y `dim_puestos` dice 40220537.

**Otros hallazgos**

1. 🔴 `procesadores/arbol.ts` hace `TRUNCATE dim_organigrama` y reinserta por lotes **sin transacción**: si un lote falla, el organigrama queda vacío o a medias. La ruta vieja `/organigrama/upload` sí usa transacción.
2. La carga del Árbol por Carga Semanal no re-genera los cargos de conducción ni invalida el caché de vacantes (la ruta vieja sí).
3. La carga del Árbol pisa `dim_efectores.nombre` con la descripción normalizada del primer nodo de nivel ≤ 3 de la sigla (visto en código, sin verificar el efecto en datos).
4. Nivel Central tardó ~28 s en cargar; Atención Primaria ~11 s.
5. Áreas Programáticas muestra 0 cargos vinculados: ningún cargo tiene `cesac_id` ni `unidad_fija_id`.
6. 11.147 de 61.675 cargos legacy no tienen `codigo_repa` (no pueden aparecer en el árbol).
7. 15 siglas `DGAH*` de un nodo no están en `hospitales` ni en `dim_efectores`.
8. La pantalla muestra el valor crudo `retencion_de_cargo`.

### Organigrama: resuelto el 2026-12-02 (con permiso para tocar archivos de Jorge)

La tabla y los hallazgos de arriba son la foto **anterior** al arreglo.

- **La diferencia del 16 % era un error de legacy:** el archivo del padrón coincide con `dim_puestos` en los casos revisados (Nuñez, Gagliardi, Bertorello, Solares, Hernandez).
- **Ocupación desde `dim_*`** (`organigrama/conduccion.dim.ts`): nodo, situación, JCAT y vigencia salen de `dim_puestos`; las tablas legacy solo aportan por `id_sial_rol` los ids de los enlaces, código de cargo, escalafón, nombre y contacto. Árbol, Excel y KPI de vacantes usan el mismo criterio.
- **Fechas:** se muestran las legacy cuando existen, porque las de `dim_*` siguen mal cargadas. Volver a `dim_*` cuando se recarguen.
- **Carga del Árbol:** `TRUNCATE` + inserción en una sola transacción e invalidación del caché de vacantes.
- Etiqueta legible "retención de cargo"; "Ver persona" deshabilitado si la persona no tiene ficha.

**Efecto medido en laboratorio:** vacantes 840 → 288; HGACA 106 → 9. Tiempos: HGACA ~9 s, Nivel Central ~14 s (antes ~28), Atención Primaria ~8 s.

**Pendiente**

- Validar con quien opera el organigrama (los cambios son grandes).
- Sigue en legacy: código de cargo de los nodos vacantes, cargos huérfanos, Áreas Programáticas (0 cargos vinculados).
- La carga del Árbol por Carga Semanal sigue sin re-generar cargos de conducción (escribiría en legacy) y sigue pisando `dim_efectores.nombre`.
- Los tiempos de carga siguen altos para una demo.
- Sin probar: carga real de un Árbol (reemplaza la tabla), alta/edición de nodos.

#### Velocidad y verificación de lo que faltaba (2026-12-02, tarde)

**Causa de la lentitud:** consultas en serie (~170 ms de ida y vuelta cada una desde el equipo local), columnas de más en las consultas de personas y la lista de jefaturas recalculada en cada pantalla (5-6 s).

**Cambios:** la lista de jefaturas se calcula una vez y la comparten árboles, KPI, Excel y jefes de CeSAC (caché de 15 min, se descarta al confirmar una carga semanal); solo se piden las columnas usadas; consultas independientes en paralelo.

| Pantalla (navegador, local) | Antes de hoy | Ahora |
| --------------------------- | ------------ | ----- |
| Argerich                    | ~9 s         | ~6 s  |
| Nivel Central               | ~28 s        | ~10 s |
| Atención Primaria           | ~11 s        | ~7 s  |
| Portada, primera vez        | sin medir    | ~12 s |

En el servidor los árboles tardan 2-8 s. No se midió en producción.

**Además:** el jefe de cada CeSAC/unidad fija salía de las tablas legacy; ahora usa el mismo origen que el árbol.

**Probado en pantalla:** modal de vacantes, Excel (198 filas, 189 ocupados, 9 sin cargo = KPI), vista Diagrama (carga plegada en la raíz; no se probó desplegarla), detalle de AP.

**Visto y sin cambiar:** el modal de vacantes no se cierra con Escape; si la API se reinicia, la primera apertura vuelve a tardar.

#### Revisión de pantallas y datos (2026-12-02, tarde)

**Corregido:** el buscador del árbol encuentra por código de cargo, co-jefes y jefes en retención; Escape cierra los modales de vacantes y persona; nombres capitalizados en la lista de vacantes; en el Diagrama las líneas ya no se dibujan en rulo (las filas se ubican según la altura real).

**Datos para revisar (solo lectura, no se cambió nada)**

- 4.331 jefaturas activas. 114 personas encabezan dos o más nodos; 246 nodos tienen dos o más activos (3 con cinco o más: Sardá 9, Fernández 6, SAME 6).
- 72 jefaturas sin ficha de persona y 235 sin cargo en las tablas legacy (sin enlace).
- **Jefaturas que no se ven** porque su repartición no está en `dim_organigrama` (Árbol más viejo o incompleto respecto del padrón):

| Repartición | Efector     | Descripción en el padrón                                                                             | Personas | Puestos                         |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------------- | -------- | ------------------------------- |
| 20401112    | DGCOECSSP   | sgo gestion de registros del sistema de salud                                                        | 1        | subgerente operativo            |
| 20570052    | SSASS       | sgo mantenimiento y obras                                                                            | 1        | subgerente operativo            |
| 40010042    | UAIMS       | sgo soporte de auditoria                                                                             | 1        | subgerente operativo            |
| 40010047    | UAIMS       | sgo soporte de auditoria ii                                                                          | 1        | subgerente operativo            |
| 40010076    | DGACSA      | sgo gestion de inventario y distribucion                                                             | 1        | subgerente operativo            |
| 40010103    | UPECSJ      | upe competencias sanitarias jurisdiccionales                                                         | 1        | nivel equivalente subsecretario |
| 40010106    | DGCOECSSP   | sgo procesos de soporte del sistema de salud                                                         | 1        | subgerente operativo            |
| 40010181    | DGCTF       | sgo equipamiento medico de imagagenes, medico quirurgico y de los cuidados criticos                  | 1        | subgerente operativo            |
| 40010240    | DGATP       | sgo atencion integral de adicciones a drogas y alcohol                                               | 1        | subgerente operativo            |
| 40010350    | UPETDESRHCE | sgo implementacion y capacitacion en sistemas de informacion                                         | 1        | subgerente operativo            |
| 40015110    | DGSISAN     | sgo diseno de sistemas de informacion en salud                                                       | 1        | subgerente operativo            |
| 40040220    | URO         | sgo odontologica                                                                                     | 2        | subgerente operativo            |
| 40070210    | DGADCYP     | sgo planificacion y seguimiento de gestion                                                           | 1        | subgerente operativo            |
| 40100210    | DGAYDRH     | sgo administracion de concursos de las carreras de enfermeria, tecnicos de la salud y administrativa | 1        | subgerente operativo            |
| 40200000    | DGESAME     | dg sistema de atencion medica de emergencia (same)                                                   | 2        | director general, director (01) |
| 40293101    | HGNPE       | div area programatica                                                                                | 1        | jefe division (04)              |
| 40296806    | HNJTB       | UNID Guardería                                                                                       | 1        | jefe unidad (05)                |

## Migración total a `dim_*` → pasa al Sprint 32

El inventario, las fases y la brecha de los endpoints `dim-concursos-*` (decisión de Agustín, 2026-12-01) están en `SPRINT_32_BD_reestructuracion_dim.md`. **No es parte del cierre del sprint 31**: primero se cierra este sprint.

## Estado para retomar (2026-12-02, mañana — histórico)

> Superado por la sección "Traspaso Jorge ↔ Agustín (2 dic)" y por "Pendiente antes del cierre". Se conserva como registro.

**Prioridad acordada:** cerrar todo el sprint 31 antes de seguir; la migración a `dim_*` queda en el sprint 32.

**Retomado (2026-12-02):** `git fetch` de `origin` y `jorge-loyo`: no hay commits de Jorge que falten en `origin/main` (`89bf789`). `jorge-loyo/main` (producción) está 92 commits atrás. No se escribió en ninguna base.

- Importación: el "Descartar" del listado del historial ahora pide confirmación con el modal del sistema (`CargaSemanalPage.tsx`). `tsc` del frontend sin errores y 215 tests en verde; falta verlo en pantalla (requiere una carga pendiente).
- **En espera de Jorge** (decisión de Agustín): está trabajando en los bugs. Segundo `git fetch` del 2026-12-02: nada para mergear; su último push es `dbf8952` (1/12 14:23, rama `jorge`), ya incluido en `main`. Quedan sin decidir: qué mostrar de concursos, bloqueo de las operaciones sobre cargos (D2), Validación vs. regla R-01 (D5) y qué hacer con `sync-cargos-msgc`.

**Hecho el 2026-12-02**

- Subido lo del 1/12 (N+1 del alta B-23, borrado de la API vieja `/incidencias`, suite al día, contrato de datos).
- Checklists verificadas en navegador, solo lectura (ver marcas más arriba).
- Importación: los tres `window.confirm` son ahora el modal del sistema (sin ver en pantalla).
- 🔴 Corregida la lectura de fechas de Carga Semanal (`procesadores/fecha.ts`). **Los datos ya cargados siguen mal.**
- 🔴 Confirmado que ningún concurso se puede abrir en el wizard.

**Pendiente, en orden**

1. Pruebas con escritura en laboratorio (**pedir OK**, foto antes y revertir): (a) subir un Cargos_salud → ver el modal → Rechazar → borrar la sesión; (b) "Descartar" e "Iniciar concurso" sobre una incidencia. Árbol/POU no (reemplazan tablas).
2. Con Jorge: reparar o recargar las fechas (y revisar producción); qué se muestra de concursos el 18/12 (A: solo listados/detalle; B: wizard básico sobre `dim_*`; C: migración completa, no realista).
3. Decisiones D1-D13 (en particular D2, D4, D5, D12).
4. Menores: el descartar del listado del historial no pide confirmación; `padron.service.ts:4621` usa `prisma.solicitudAlta` (modelo inexistente); `scripts/sync-cargos-msgc/limpieza.test.ts` (5 fallas; retirar toda la herramienta, alcance sin confirmar).
5. Despliegue: migraciones en Neon producción, rotar clave (B-14), `jorge-loyo/main` sin tocar, demo interna.

**Mensaje para Jorge (sin enviar):**

> Las fechas de Carga Semanal se leían mal (DD/MM como MM/DD) en cargos y bajas. No cargues archivos hasta tomar el arreglo, y revisemos producción: hay que decidir si se recargan los originales o se reparan los datos. Además hoy ningún concurso se puede abrir en el wizard: `concursos` está vacía y los concursos están en `dim_concurso`. Borré la API vieja `/api/v1/incidencias`.

---

## Pendiente antes del cierre (18 dic)

Actualizado 2026-12-02 (noche).

| #    | Pendiente                                                                                                            | Estado                                                                                                         | Quién                       |
| ---- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------- |
| X-1  | Migración `20261216000000_dim_transferencias_declaradas` en `ep-crimson-band`                                        | ✅ aplicada (1/12); prueba de API OK                                                                           | Jorge                       |
| X-2  | Rotar la clave de Neon (historial de git y chat)                                                                     | ⏸ pospuesto para desarrollo; obligatorio antes de producción                                                   | Jorge                       |
| X-3  | Push de `jorge` y merge con `main`                                                                                   | ✅ `316a342` en las dos ramas (2/12)                                                                           | Jorge                       |
| X-4  | Probar en el navegador: Importación/Carga Semanal + Excel, pestaña Transferencias, Retenciones con el contrato nuevo | ⏳                                                                                                             | Jorge + Agustín             |
| X-5  | Formato del código de cargo en transferencias                                                                        | ✅ según la carrera declarada; reutiliza el cargo del puesto si existe                                         | Jorge                       |
| X-6  | Nodos del organigrama creados a mano se pierden con el TRUNCATE del Árbol                                            | ✅ nodos manuales conservados (`origen = manual`) hasta que el Árbol oficial los traiga; migración sin aplicar | Jorge                       |
| X-7  | La validación POU solo aplica a transferencias                                                                       | ✅ sacada de transferencias; queda en las operaciones de la POU                                                | Jorge                       |
| X-8  | Bugs B-12 a B-24                                                                                                     | ✅ ver "Traspaso — 3. Resuelto"                                                                                | Jorge + Agustín             |
| X-9  | Migraciones `20261217*` (Actualizadores) y `20261218*` (B-12, X-5, B-17, B-16) en laboratorio                        | ✅ aplicadas (2/12), 72 migraciones registradas                                                                | Jorge                       |
| X-10 | Datos de laboratorio: B-12 duplicadas, B-15 vocabulario, B-19 fechas                                                 | ✅ corregidos con respaldo en `.agents/backups/`                                                               | Jorge                       |
| X-11 | Actualizador de concursos: subir los dos Excel, revisar la vista previa y confirmar                                  | ✅ aplicado (11/12)                                                                                            | Jorge                       |
| X-12 | 19.420 diferencias de códigos entre el mapeo MSGC y `dim_actividad_hechos`                                           | ✅ normalizado con el Seguimiento 06-12 (11/12)                                                                | Jorge                       |
| X-13 | D2, D6, D10, D11, concursos en el wizard (2.2) y preguntas O-12/O-17/O-23                                            | ⏳ decisiones                                                                                                  | Jorge (+ Agustín / Negocio) |
| X-14 | API sin Docker o repo en el disco de Linux (lentitud de `/mnt/c`)                                                    | ⏳ decisión de entorno                                                                                         | Jorge                       |

**Post-MVP:** migración total a `dim_*` de los módulos que todavía leen legacy (`cargos`, `bajas`, `kpis`, `dotacion`, `personas`); ver fase 4 de `SPRINT_32_DISENO_cierre_dim.md`.
---

## Checklist de deploy a producción (verificar en Neon prod antes del 18)

`Jorge-Loyo/main` (producción) está atrasado respecto de `origin/main`. Nada de esto se aplica sin confirmación de Jorge.

1. **Clave de Neon rotada** (B-14 / X-2).
2. **Migraciones:** `prisma migrate status` contra producción. Tienen que estar **20261201 → 20261218000300**, en particular:
   - `20261215000000_dim_incidencias_puesto` (sin ella el listado de incidencias da 500)
   - `20261216000000_dim_transferencias_declaradas` y `20261218000100_dim_transferencias_codigo_registro` (Transferencias)
   - `20261217000000_actualizadores_concursos` y `20261217000100_permisos_actualizadores` (Actualizadores)
   - `20261218000000_dim_incidencias_unico_pendiente` (**borra incidencias pendientes duplicadas**: respaldar `dim_incidencias` antes)
   - `20261218000200_dim_concurso_baja_campos` (B-17) y `20261218000300_dim_retencion_cadena` (antes del código de Retenciones)
3. **Datos de producción**, en este orden y con respaldo:
   - `apps/api/scripts/normalizar_estados_dim_cargos.sql` (B-15)
   - `apps/api/scripts/corregir_fechas_bajas_salud.ts` con el archivo de bajas de producción: primero dry-run, revisar conteos, después `--apply` (B-19)
4. Decidido qué se muestra y qué se bloquea en la demo (2.2 y D2).
5. Probar "aprobar y aplicar" de una carga contra Neon desde el frontend nuevo.

---

## Día de cierre — 18 dic

| #   | Tarea                                                  | Dev             | Tiempo |
| --- | ------------------------------------------------------ | --------------- | ------ |
| C1  | Fix de bugs críticos encontrados en verificación final | Jorge + Agustín | 3h     |
| C2  | Deploy a producción / Neon laboratorio                 | Jorge           | 1h     |
| C3  | Demo interna                                           | Ambos           | 1h     |

---

## Reglas de coordinación

| Semana   | Jorge NO toca                                          | Agustín NO toca                                           |
| -------- | ------------------------------------------------------ | --------------------------------------------------------- |
| Semana 1 | `CargaSemanalPage`, `CargaSesionRevisionPage`          | `carga-semanal.service.ts`, procesadores                  |
| Semana 2 | `DimIncidenciasPage`, `AnalisisCargaPage`              | `dim-incidencias.service.ts`, `dim-incidencias.routes.ts` |
| Semana 3 | `AltaCargosPage`, `RetencionesPage`, `AltaPorBajaPage` | `cargos.service.ts`, `retenciones.service.ts`             |

**Archivos compartidos que requieren aviso previo:** `padron.service.ts` · `app.ts` · `router.tsx` · `prisma/schema.prisma`

---

## Leyenda

- 📋 Planificado · 🔄 En progreso · ✅ Completado · ⚠️ Bloqueado
