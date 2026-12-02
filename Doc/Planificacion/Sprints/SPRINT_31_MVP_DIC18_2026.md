# Sprint 31 — MVP Entrega 18 de Diciembre 2026

> **Jorge (y su IA): empezar por [`SPRINT_31_TRASPASO_JORGE.md`](./SPRINT_31_TRASPASO_JORGE.md)** (2/12): lo urgente, lo ya corregido y las preguntas a responder.

> **Deadline:** 18 de diciembre de 2026
> **Equipo:** Jorge (Backend) + Agustín (Frontend)
> **Capacidad:** ~6h/día por dev = 12h/día equipo
> **Días disponibles:** 19 días hábiles (1 dic → 18 dic)
> **Rama:** `jorge` → merge a `main` al cerrar cada semana

---

## Alcance

| Módulo | Funcionalidades |
|---|---|
| Procesamiento | Carga cargos semanales · bajas semanales · POU ocupación · norma POU · árbol salud |
| Incidencias | Nuevos puestos sin cargo · nuevas bajas sin concurso · desaparición sin baja SIAL · cambios de campos · bloqueados |
| Creación/Modificación de Cargo | Ejecución POF/POU · POU · estructura · transferencias |
| Gestión de Cargos | Alta por Baja · Retención de Cargo · Cobertura de Dotación |

**Post-MVP (no entra):** flujo concursos CPH/CEETPS · designación SIAL · KPIs informativos

---

## Estado actual

Actualizado 2026-12-01 (tarde): semanas 1 y 2 cerradas; semana 3 casi cerrada (ver "Pendiente de cierre de semana 3").

| Módulo | Backend | Frontend | Qué falta |
|---|---|---|---|
| Carga semanal (5 procesadores) | ✅ completo. B-12 corregido (`1b09d7e`); B-15: falta corregir datos (B-19) | ✅ revisión, aprobar/rechazar, errores y origen por archivo | Limpiar las incidencias duplicadas de la carga del 01/12 (B-22, decisión pendiente) |
| Incidencias dim | ✅ endpoints. B-13 corregido y probado con dos padrones reales | ✅ 5 pestañas + detalle de bloqueados | Migración `puesto` (20261215) en producción |
| Creación de cargos | ✅ G-J1 a G-J3 | ✅ G-A1 cerrado (POF, 4 operaciones de POU, Estructura, Editar Estructura); G-A2 verificado salvo la detección con una carga real | Aprobar una solicitud de alta no se probó; las operaciones sobre cargos existentes no se ejecutan al aprobar (ver "G-J3 — qué se hizo") |
| Alta por Baja | ✅ crea también `dim_concurso` (B-17 corregido) | ✅ asistente probado | Nada propio del sprint |
| Retención de Cargo | 🔄 Validación y Retenidos ya leen el padrón real (`dim_*`); acciones y Vencimientos siguen en legacy | ✅ G-A4 verificado | Decidir el modelo de retenciones en `dim_*` (acciones que escriben) |
| Cobertura de Dotación | ✅ | ✅ probada con carrera 23 | Origen "Retención de Cargo" del asistente (G-A5) |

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

| # | Tarea | Días | Estado |
|---|---|---|---|
| P-J1 | Auditar y corregir `cargos-salud.ts` — validaciones, errores, edge cases | 1 | ✅ |
| P-J2 | Auditar y corregir `bajas-salud.ts` | 0.5 | ✅ |
| P-J3 | Auditar y corregir `ocupacion-pou.ts` | 0.5 | ✅ |
| P-J4 | Auditar y corregir `pou-decreto.ts` | 0.5 | ✅ |
| P-J5 | Auditar y corregir `arbol.ts` | 0.5 | ✅ |
| P-J6 | Verificación end-to-end con archivos reales de los 5 tipos | 1 | ✅ |

**Archivos:** `apps/api/src/modules/carga-semanal/procesadores/` (todos) · `carga-semanal.service.ts` · `carga-semanal.routes.ts`

### Agustín — Frontend

| # | Tarea | Días | Estado |
|---|---|---|---|
| P-A1 | `CargaSemanalPage` — estados de error por tipo, loading, feedback claro al usuario | 1 | ✅ |
| P-A2 | `CargaSesionRevisionPage` — tabla de diferencias por procesador, acciones aprobar/rechazar | 2 | ✅ |
| P-A3 | Smoke test visual con sesión real (subir archivo → ver diff → aprobar) | 1 | ✅ |

**Archivos:** `apps/web/src/modules/carga-semanal/pages/CargaSemanalPage.tsx` · `CargaSesionRevisionPage.tsx` · `hooks/useCargaSemanal.ts`

### Bugs encontrados y corregidos en Semana 1

| Commit | Archivo | Bug | Fix |
|---|---|---|---|
| `a5907b7` | `CargaSesionRevisionPage.tsx` | `extraerResumen` leía `informe.nuevos` en lugar de `informe.organigramas.nuevos` / `informe.pou.nuevos` | Corregidas las rutas de lectura del informe |
| `efd09b4` | `ocupacion-pou.ts` | No calculaba totales de dotación/activos/vacantes | Agregado `totales` al resumen sumando todas las filas |
| `d73b74d` | `CargaSemanalPage.tsx` | Columnas `Filas` y `Usuario` sobraban en historial | Eliminadas |
| `d9f225e` | `bajas-salud.ts` | `dim_personas.activo = false` en bulk sin verificar otros puestos activos | Cruzar contra `dim_actividad_hechos.fechaHasta = null` excluyendo puestos del archivo actual |
| `51a459d` | `pou-decreto.ts` | Clave compuesta `sigla\|perfil\|especialidad` superaba `VarChar(50)` de `dim_carga_diffs` | `.slice(0, 50)` al construir la clave del diff |
| `bfea144` | `procesadores/index.ts` | Al confirmar, `marcarSesionCompletada` sobreescribía el informe del preview perdiendo el resumen por tipo | Merge del informe previo antes de marcar completado |

### Entregado por Agustín en semana 1 (frontend)

- **P-A1** `CargaSemanalPage`: validación de archivos antes de subir (no Excel, sin tipo, repetidos), errores con reintento, confirmación al aprobar/descartar. Historial con todos los archivos y el tipo de cada uno (B-5).
- **P-A2** `CargaSesionRevisionPage`: aprobar/rechazar con resumen, paneles de error/completado, selectores de resolución solo en Cargos (B-6), tarjeta de modificados por puestos únicos (B-2b), `dim_personas` colapsado como "datos de contacto actualizados" (B-3), cada pestaña filtra por su archivo (B-1).
- **P-A3** Smoke test con `Cargos_salud_20260913.xlsx` + `Bajas Salud.xlsx` (9.002 diffs) en Neon laboratorio: subir → ver diff → descartar. Además, **"Aprobar y aplicar" probado de punta a punta** con `Bajas Salud.xlsx` (sesión completada): cambió 14 puestos de fondo y `bajas_exist` en 15.019, 20 personas, 1 actividad y 1 cargo, y generó 1.963 incidencias duplicadas (ver B-12). Se hizo respaldo previo de las columnas tocadas y se **revirtió laboratorio al estado exacto anterior** (0 diferencias, mismos conteos).
- **Bugs propios corregidos en el smoke test:** `useCargaDiffs` pedía `limit=2000` (el backend acepta 500 → 400), ahora pagina; pedía los diffs mientras la sesión estaba `procesando` y quedaban incompletos; los `select` de `archivos` de las sesiones no devolvían `id`.

### Bugs encontrados por Agustín (smoke test semana 1) — pendientes backend

| # | Caso | Archivo | Descripción | Decisión |
|---|---|---|---|---|
| B-1 | Diffs sin origen | `schema.prisma` + procesadores | `dim_carga_diffs` no tiene columna de origen → pestaña Bajas y Cargos muestran los mismos contadores | Agregar `archivo_carga_id` (FK a `dim_carga_archivos`, nullable) en `dim_carga_diffs`. Migración + pasar `archivoId` al crear diffs en cada procesador. Agustín filtra por esa FK. |
| B-2 | Tarjeta aCerrar inflada | `bajas-salud.ts` | `aCerrar` cuenta todas las filas con `cargoHasta`, no solo las que tienen actividad abierta → 2.598 vs 1.387 real | Cambiar a `aCerrar = idsConActividadAbierta.size` en el resumen |
| B-2b | Tarjeta modificados inflada | `cargos-salud.ts` | El informe cuenta filas de diff (N por campo), el front cuenta claves únicas → 688 vs 626 | El informe ya usa `.length` sobre diffs individuales; Agustín debe contar claves únicas en el front |
| B-3 | 3.380 diffs dim_personas | `cargos-salud.ts` | Son ruido (teléfono/mail/nombre con formato variable). No deben mostrarse en revisión | No mostrar `dim_personas` en el panel de revisión. Agustín los oculta o colapsa como "datos de contacto: N actualizados" |
| B-4 | Orden paginación no único | `carga-semanal.service.ts` | `orderBy` sin `id` como último criterio → filas pueden saltearse en bordes de página | Agregar `{ id: 'asc' }` al `orderBy` de `listDiffsService` |
| B-5 | Historial tipo/archivo no coinciden | `carga-semanal.service.ts` | `sesion.tipo` = primer tipo con preview; `archivos[0]` puede ser otro archivo | Documentado. Agustín muestra todos los archivos de la sesión, no solo `archivos[0]` |
| B-6 | bajas ignora resoluciones | `bajas-salud.ts` | Intencional: bajas solo escriben `puesto_hasta`/`motivo_baja`, no hay conflicto nuevo/actual | Confirmar a Agustín: dejar selectores desactivados en pestaña Bajas |
| B-7 | Preview falla → sesión procesando | `procesadores/index.ts` | `despacharPreview` ya llama `marcarSesionError` antes de relanzar → **no es bug real** | Sin acción |
| B-8 | Buffer solo en memoria | `carga-semanal.routes.ts` | Ya resuelto: persiste en `tmpdir()`. 410 con mensaje claro si no está | Sin acción |
| B-9 | Endpoints rotos | `autorizaciones`, `auth` | `/mis-pendientes` 500 · `/refresh` 404 | Deuda técnica, fuera del sprint |
| B-10 | Clave Neon en git | `docker-compose.laboratorio.yml` | La clave de Neon está commiteada | Rotar clave Neon + agregar archivo a `.gitignore` |

### Tareas backend pendientes de semana 1 (surgidas del smoke test)

| # | Tarea | Archivo | Días | Estado |
|---|---|---|---|---|
| P-J7 | Agregar `archivo_carga_id` a `dim_carga_diffs` — migración + schema + pasar id en procesadores | `schema.prisma` + procesadores | 1 | ✅ |
| P-J8 | Fix `aCerrar` en `bajas-salud.ts` — usar `idsConActividadAbierta.size` | `bajas-salud.ts` | 0.25 | ✅ |
| P-J9 | Fix orden paginación diffs — agregar `{ id: 'asc' }` | `carga-semanal.service.ts` | 0.1 | ✅ |
| P-J10 | Rotar clave Neon + sacar `docker-compose.laboratorio.yml` de git | `.gitignore` + Neon console | 0.25 | ✅ |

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

| # | Tarea | Días | Estado |
|---|---|---|---|
| I-J1 | Completar/corregir endpoint "nuevos puestos sin cargo" (idsialrol sin match en dim_cargos) | 0.5 | ✅ |
| I-J2 | Completar/corregir endpoint "nuevas bajas sin concurso" | 0.5 | ✅ |
| I-J3 | Nuevo endpoint "desaparición del padrón sin baja SIAL" — cruce padrón anterior vs actual usando `padron_historico` denso | 1 | ✅ |
| I-J4 | Nuevo endpoint "cambios en campos del padrón" — diff de situación de revista, hospital, puesto entre snapshots | 1 | ✅ |
| I-J5 | Nuevo endpoint "listado de bloqueados" — `estado_persona = 'Bloqueado'` con motivo | 0.5 | ✅ |
| I-J6 | Verificación con padrón real — confirmar que los cruces son correctos | 0.5 | ✅ |
**Archivos:** `apps/api/src/modules/dim-incidencias/dim-incidencias.service.ts` · `dim-incidencias.routes.ts` · `dim-incidencias.schema.ts`

### Agustín — Frontend

| # | Tarea | Días | Estado |
|---|---|---|---|
| I-A1 | `DimIncidenciasPage` — 5 pestañas (una por tipo), filtros por hospital/carrera, tabla con acciones | 2 | ✅ |
| I-A2 | `AnalisisCargaPage` — diff visual de campos (columna anterior / columna nueva, resaltado de cambios) | 1 | ✅ |
| I-A3 | Pestaña bloqueados — tabla con motivo, acción de gestión | 0.5 | ✅ |
| I-A4 | Smoke test visual con datos reales | 0.5 | ✅ |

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
- **I-A3** Pestaña Bloqueados: tabla con carrera, efector, fecha y motivo del bloqueo; al tocar una fila se abre el **detalle del puesto** (datos completos, repartición, doc. de alta) con *Copiar id*. Sin endpoint nuevo: usa los campos que ya devuelve `/analisis/bloqueados`. Si más adelante se define una acción de negocio (desbloquear, iniciar trámite) requerirá backend.
- **I-A4** Smoke test en Neon laboratorio con datos reales: Bajas sin concurso (2.099 pendientes), Puestos nuevos (0), Bloqueados (50 por página + detalle). Con una segunda carga completada (Bajas, luego revertida): Cambios de campos compara 01/12 contra 26/11 y no hay diferencias (correcto); Desaparición falla con 500 por un bug del backend (B-13). El diff rojo/verde con filas reales quedó verificado solo con respuestas simuladas porque no hay cambios de campos en los datos disponibles.
- **Limpieza:** `tsc` del frontend en 0 errores; "EE Baja"/"EE Concurso" se leían de `cph`/`ceetps` y no del concurso (se veían siempre vacíos).

### Bug de esquema encontrado en semana 2

| # | Archivo | Descripción | Resolución |
|---|---|---|---|
| B-11 | `schema.prisma` + migraciones | El modelo `DimIncidencia` declara `puesto VARCHAR(200)` pero ninguna migración creó la columna: `GET /dim-incidencias` daba 500 (`The column dim_incidencias.puesto does not exist`). Habría pasado igual en producción. | Migración `20261215000000_dim_incidencias_puesto` (`ADD COLUMN IF NOT EXISTS`, nullable). Aplicada en Neon laboratorio. **Pendiente en Neon producción.** |
| B-12 | `procesadores/bajas-salud.ts` + `schema.prisma` | `dim_incidencias` no tiene restricción única por puesto/tipo, así que el `skipDuplicates` del `createMany` no evita nada: **cada vez que se aprueba una carga de Bajas se crean de nuevo todas las incidencias `baja_gestionable`** (laboratorio pasó de 2.099 a 4.062 con una sola aprobación). En producción se duplicarían semana a semana. | **Pendiente (Jorge).** Opciones: índice único parcial `(tipo, id_sial_rol)` donde `estado = 'pendiente'`, o filtrar contra las existentes antes de insertar. |
| B-13 | `dim-incidencias.service.ts` (`getDesaparicionSinBajaService`) | Con muchos puestos desaparecidos (>~32.000) `dimPuestos.findMany({ idSialRol: { in: ids }, puestoHasta: { not: null } })` falla con Prisma `P2029` y el endpoint da 500. Además compara las **dos últimas sesiones completadas sin mirar el tipo**: una carga solo de Bajas (15 mil filas) contra el padrón completo (65 mil) genera ~50 mil "desapariciones" falsas. | **Pendiente (Jorge).** Comparar solo sesiones que incluyan Cargos, y partir la consulta en lotes. |
| B-14 | Neon / `docker-compose.laboratorio.yml` | P-J10 figura como ✅ (rotar clave), pero al 2026-12-01 la clave anterior seguía funcionando (la API conectó con ella y se aplicaron migraciones). | **Confirmar con Jorge** que la clave se rotó de verdad. |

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

| # | Tarea | Días | Estado |
|---|---|---|---|
| G-J1 | Endpoint transferencia de cargo — cambio de efector/hospital con acto administrativo | 1 | ⚠️ |
| G-J2 | Validaciones POU — verificar que cargo existe en POU vigente antes de alta | 0.5 | ⚠️ |
| G-J3 | Endpoint creación/modificación de estructura | 0.5 | ✅ |
| G-J4 | Auditar flujo Alta por Baja — estados consistentes, cargo vinculado correctamente | 0.5 | ✅ |
| G-J5 | Auditar flujo Retención de Cargo — cadena, vencimientos | 0.5 | ✅ |
| G-J6 | Auditar flujo Cobertura de Dotación — carreras 37/23, validaciones | 0.5 | ✅ |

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

| # | Tarea | Días | Estado |
|---|---|---|---|
| G-A1 | `AltaCargosPage` — completar flujo ejecución POF/POU con validaciones reales (POU, estructura) | 1 | ✅ (POF, 4 operaciones de POU, Estructura y Editar Estructura probados; ver B-20) |
| G-A2 | Formulario de transferencia de cargo | 0.5 | ✅ declarar → detección real en padrón (carga del 01/12) → crear cargo → revertido |
| G-A3 | `AltaPorBajaPage` — correcciones UX, estados, mensajes de error | 0.5 | ✅ |
| G-A4 | `RetencionesPage` — verificar flujo completo, renovación, vencimientos | 0.5 | ✅ Confirmar retención (conducción) → remplazante `CPH-J-POF-R-000001` → aparece en Vencimientos (365 d) → Renovar (+4 años) → revertido |
| G-A5 | Cobertura de Dotación — verificar filtros y flujo de asignación | 0.5 | ✅ Cobertura de Dotación (carrera 23) y Retención de Cargo (carrera 37) probadas de punta a punta y revertidas |

**Archivos:** `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx` · `AltaPorBajaPage.tsx` · `retenciones/pages/RetencionesPage.tsx`

### Revisión inicial de semana 3 (Agustín, 2026-12-01, Neon laboratorio)

Se adelantó la semana 3 porque 1 y 2 quedaron cerradas. Se recorrieron las páginas con datos reales (sin escribir nada):

| Tarea | Estado hoy | Hallazgos |
|---|---|---|
| **G-A1** `AltaCargosPage` (3.172 líneas) | Alta de Ejecución POF verificada de punta a punta (ver abajo). Carga sin errores de API. Los 4 formularios abren (Ejecución POF, Modificación POU, Estructura, Editar Estructura) con expediente/decreto, repartición, carrera, desde, cantidad y etiqueta. Muchas reglas de carrera ya implementadas (enfermería 87, especialidades). | "Validaciones reales de POU y estructura" depende de **G-J2/G-J3** (backend). No se probó el envío (escribe en `solicitudes_alta`). |
| **G-A2** Transferencia | Ya existe `FormTransferencia`/`TabTransferencias` dentro de `AltaCargosPage`, pero **las transferencias declaradas se guardan solo en el navegador** (localStorage) y se consulta el padrón por CUIL cada minuto. | Persistir y registrar el acto administrativo requiere el endpoint **G-J1** (no existe). Sin él, G-A2 no se puede cerrar. |
| **G-A3** `AltaPorBajaPage` (Cobertura de vacantes) | Lista las 2.099 bajas reales. **Corregido:** el buscador solo filtraba las 50 filas de la página; ahora hay filtros de servidor por efector y carrera, y se muestra el total. | **Código Cargo** y **Especialidad** salen en "—" en todas las filas: el procesador de Bajas crea las incidencias sin `codigo_cargo` ni `especialidad` (aunque ya resuelve `codigoCargo` por actividad). Ver B-15. |
| **G-A4** Retenciones | Validación (30 filas) y Retenciones (30 filas) con datos; Vencimientos vacío. **Corregido:** las pestañas ahora cambian la URL (`/retenciones/validacion\|retenidos\|vencimientos`) como Cargos y Bajas; se agregó la ruta `retenciones/retenidos` en `router.tsx`. | Todo el servicio de retenciones sigue leyendo la tabla **vieja `cargos`** (61.675 filas; 0 de origen "R"), no `dim_cargos` (53.572). Vencimientos vacío es coherente con los datos, pero la cadena de retención no está migrada al modelo dim (B-16). |
| **G-A5** Cobertura de Dotación | Se abre desde "Gestión de Cargos" en Cobertura de vacantes (elige origen Alta por Baja / Retención / Cobertura Dotación y va a `NuevaBajaPage`). | Carreras 37/23: el filtro por carrera funciona (probado con CR 85). Falta recorrer `NuevaBajaPage` de punta a punta (escribe datos). |

**Pruebas con escritura en laboratorio (con foto previa de las 101 tablas y reversión; el detector final dio 0 diferencias):**
- **G-A1 alta de Ejecución POF** (HGACA, carrera 37, Antropólogo): `POST /solicitudes-alta/batch` → 201. Tocó solo `dim_solicitudes_alta` (+1), `dim_autorizaciones` (+1, pendiente del director) y `notificaciones` (+1). Aparece como *Pendiente* en Cargos Históricos y el modal de confirmación permite descargar el PDF. Validaciones del formulario correctas (especialidad obligatoria, expediente primero).
- **G-A5/G-A3 baja "Alta por Baja" con concurso** (cargo `CPH-P-000346`): asistente de 3 pasos, avisa los datos pendientes (doc respaldatoria / pase). Tocó `bajas` (+1), `concursos` (+1) y 1 fila de `cargos`; ver B-17.
- **Bug corregido (frontend):** la pestaña **Concurso** estaba entera en error ("No se pudo cargar el listado"): `puestoReal()` llamaba `.toLowerCase()` sobre `literalPuesto`, que el listado dim ya no envía. Ahora carga (2.046 concursos); "Puesto" queda vacío hasta resolver B-18.

Bugs nuevos para Jorge:

| # | Archivo | Descripción |
|---|---|---|
| B-15 | `bajas-salud.ts` | Las `dim_incidencias` `baja_gestionable` se crean sin `codigo_cargo` ni `especialidad`: la pantalla de Cobertura de vacantes muestra "—" en ambas columnas. Además `dim_cargos.estado` se escribe como `'validacion_vacante'` (+ `sub_estado 'vacante'`), pero la tabla usa los valores "Vigente" / "En validación": el estado nuevo no coincide con el vocabulario de `dim_cargos`. |
| B-16 | `retenciones.service.ts` | El servicio entero lee `prisma.cargo` (modelo legacy) y no `dim_cargos`/`dim_actividad_hechos`. Decidir si G-J5 migra Retenciones al modelo dim o se mantiene el legacy para el MVP. |
| B-17 | `bajas.service.ts` + `NuevaBajaPage` | La baja "Alta por Baja" (con concurso) escribe en las tablas **legacy** `bajas`, `concursos` y `cargos` (`estado_desde`), no en `dim_*`. El concurso creado **no aparece** en la pestaña Concurso, que lee `dim_concurso` por `/dim-incidencias/concursos`. Hay dos modelos de concurso en paralelo. |
| B-18 | `dim-incidencias.service.ts` (`listDimConcursosService`) | El listado de concursos dim no trae el nombre del puesto ni la especialidad (guarda `tipo_cargo_id`/`especialidad_id`, pero el `include` no los resuelve): la columna "Puesto" de la bandeja sale en "—". |

### Pendiente de cierre de semana 3 (2026-12-01)

Estado (2026-12-01, tarde): Jorge ya hizo el merge (`dbf8952`); `origin/main`, `origin/jorge` y `origin/agustin` están alineados. Producción (`jorge-loyo/main`) sigue sin tocarse. G-A2 quedó verificada y se avanzó en G-A1 (ver abajo).

**De Agustín, sin depender de Jorge** (cada uno escribe datos en laboratorio: se hacen con OK previo, foto de tablas y reversión):
- G-A1: ✅ **cerrado** (2026-12-01). Probados con envío real y revertidos (laboratorio idéntico): *Ejecución POF*, *Modificación de la POU* (Agregar, Pasar POU a POF, Eliminar y Modificar cargo), *Estructura* y *Editar Estructura*. Todos hacen `POST /solicitudes-alta/batch` y tocan solo `dim_solicitudes_alta`, `dim_autorizaciones` y `notificaciones`.
- **Bug corregido (B-20):** *Pasar POU a POF*, *Editar Estructura* y *Modificar* daban **404** ("Puesto no encontrado en el catálogo para ese escalafón") porque en 22.358 de 61.675 cargos legacy el `puesto_cargo_id` apunta a un puesto de **otra carrera**. `createSolicitudesAltaBatchService` ahora busca en la carrera del cargo el puesto de igual nombre. Es un parche del síntoma: el dato legacy sigue desalineado (ver B-19).
- **Hallazgo G-A1/G-J3 (resuelto en parte, ver "G-J3 — qué se hizo"):** al aprobar una solicitud de Estructura el cargo se creaba sin el vínculo al nodo elegido, y las operaciones sobre cargos existentes no se ejecutan al aprobar.
- G-A5: 🔄 **Cobertura de Dotación con carrera 23 probada** (2026-12-01): cargo SG-000727 de HGACG, asistente de 3 pasos, `POST /bajas` → 201, redirige a la pestaña Concurso. Escribió solo en `bajas` (+1), `concursos` (+1) y 1 fila de `cargos` (`estado_desde`); revertido. **Confirma B-17**: el concurso creado no aparece en la pestaña Concurso (modelo dim). Falta el origen *Retención de Cargo*.
- **Aviso (laboratorio compartido):** durante la prueba alguien aprobó una carga `cargos_salud` (sesión `5f9c811a…`, 18:19–18:32, usuario admin) en la misma base. No se tocó. Conviene coordinar con Jorge quién usa el laboratorio y cuándo, para que las pruebas con reversión no se mezclen.
- G-A4: probar *Confirmar retención* y la renovación de período (depende de B-16).

**Bloqueado por Jorge:** G-A2 (transferencia, necesita G-J1) · G-J2/G-J3 (validaciones POU y estructura) · G-J4/G-J5/G-J6 (auditorías de los flujos) · verificación de migraciones 20261201–20261216 en Neon producción · confirmar rotación de la clave de Neon (B-14).

### Resolución de bugs B-12 a B-18 (2026-12-01, Agustín — acordado con Jorge)

Commit `1b09d7e`. Después de leer `ESTRUCTURA_BD.md`, `Contrato_Datos.md`, `Contrato_Padron.md` y `Contrato_Logica_Cargo.md`:

| Bug | Estado | Qué se hizo / qué falta |
|---|---|---|
| B-12 | ✅ corregido y probado | `bajas-salud.ts` saltea los puestos que ya tienen incidencia `baja_gestionable`. Prueba en laboratorio (borrando 50 incidencias y aprobando `Bajas Salud.xlsx`): total 2.049 → 2.102 (50 recreadas + 3 nuevas), antes duplicaba todo. Revertido, detector `[]`. |
| B-13 | ✅ corregido y probado con dos padrones reales (2026-12-01) | Desaparición y Cambios de campos comparan solo cargas con Cargos_salud y consultan por lotes de 10.000 (límite P2029). Prueba de solo lectura con las dos sesiones que hoy tienen Cargos_salud (26/11 y 01/12): Desaparición → 200, 0 filas, 5,6 s; Cambios de campos → 200, 13 puestos con cambio de `situacionRevista`, 12,9 s. **Rendimiento:** Cambios de campos tarda ~13 s con 65 mil puestos; aceptable para el MVP, mejorable comparando en SQL. |
| B-15 | 🔄 parcial | Especialidad se completa desde `dim_puestos`. `codigo_cargo` solo se copia si existe en `dim_cargos`. **Ver B-19**: el puente no existe en los datos. El vocabulario de estado **no es un bug del código**: el contrato documenta `validacion_vacante`; lo que está mal son los datos (ver B-19). |
| B-16 | 🔄 listados migrados a `dim_*` (2026-12-01); acciones y Vencimientos siguen en legacy | Ver "B-16 — qué se hizo" abajo. Falta decidir el modelo de retenciones en `dim_*` para las acciones que escriben. |
| B-17 | ✅ corregido y probado (2026-12-01) | `createBajaService` ahora crea también el `dim_concurso` (+ hijo CPH/CEETPS según `dim_gestionables`) en la misma transacción, con el puesto y la especialidad resueltos por id. Prueba por la UI (Cobertura de Dotación, cargo SG-000727, carrera 23): el concurso aparece primero en la pestaña Concurso. Revertido por id. **Nota:** el contrato (`Contrato_Datos.md`) todavía describe los campos de puente `concursoLegacyId`/`concursoCphLegacyId`, que **ya no existen en el esquema**: no hay vínculo entre el concurso legacy y el dim; el legacy sigue creándose por los tabs viejos de Concursos. |
| B-21 (nuevo) | ✅ corregido y probado | `iniciarConcursoService` (Iniciar concurso desde una incidencia) escribía `literalPuesto`/`puesto`/`especialidad` como texto, campos que `dim_concurso` ya no tiene: el endpoint fallaba. Ahora resuelve `tipoCargoid`/`especialidadId`. Probado por la API (201) y revertido. |
| B-22 (nuevo) | ⚠️ visto en vivo | Una carga con Bajas Salud hecha con una API **sin** el arreglo de B-12 duplicó 2.099 incidencias (sesión `5f9c811a…`): hay 4.198 filas para 2.099 puestos. Hace falta que Jorge actualice su API y limpiar los duplicados (borrar los de la sesión más nueva que ya existían). |
| B-18 | ✅ corregido | El listado y el detalle de concursos dim resuelven `tipoCargo` y `especialidad`. Además se corrigieron los filtros `search`, `especialidad` y `puesto`, que usaban campos que ya no existen en `DimConcurso`. |
| B-14 | ⏸ no es código | Hay que rotar la clave en la consola de Neon. |

**B-19 (nuevo, datos):** en laboratorio `dim_actividad_hechos.codigo_cargo` contiene el código de **carrera** ("24", "37", "23"…) en 65.252 de 65.253 filas, no un código de cargo. El puente `id_sial_rol → codigo_cargo` que usa Bajas Salud para marcar `dim_cargos` como `validacion_vacante` nunca encuentra nada. Además `dim_cargos.estado`/`sub_estado` tiene etiquetas ("Vigente", "En validación", "Ocupado", "Vacante") y el código escribe `vigente`/`validacion_vacante`/`ocupado`/`vacante`. Hace falta una corrección de datos, y antes hay que **ver qué hay en producción**.

### G-J3 — qué se hizo y qué queda (2026-12-01)

**El diagnóstico cambió.** Una solicitud de *Estructura* **no crea un nodo** del organigrama: ubica un **cargo** en un nodo existente (el contrato lo define así: el árbol es estático y se le cruza quién ocupa cada nodo por `cargos.codigo_repa` = `dim_organigrama.codigo_reparticion`). Los endpoints `POST/PATCH /organigrama/nodos` de Jorge sirven para otra cosa y no hay que llamarlos al aprobar.

**Corregido y probado:** al aprobar un alta cuya `observaciones` trae `nodo:<sigla>|<codigoReparticion>|…`, el cargo creado ahora guarda `codigo_repa` con ese código. Prueba real (HGACA, nodo "div recupero de gastos", carrera 87): cargo `ENF-011538` con `codigo_repa = 40220872`, el código exacto del nodo. De paso se confirmó que B-23 (creación del `dim_concurso`) funciona también para CEETPS. Revertido, detector `[]`.

**Hallazgo grande, sin resolver:** la aprobación **nunca lee las `observaciones`** de la solicitud, así que las operaciones que apuntan a un cargo **existente** no se ejecutan; solo se crean cargos nuevos:

| Operación del formulario | Qué debería pasar | Qué pasa hoy al aprobar |
|---|---|---|
| Pasar POU a POF (`pou_a_pof:<cargoId>`) | El cargo POU pasa a POF (ocupado conserva a la persona; vacante va a concurso) | Se crea un cargo **nuevo**; el POU queda igual |
| Eliminar cargo POU (`pou_eliminar:<cargoId>`) | Se da de baja el cargo POU vacante | Se crea un cargo **nuevo** |
| Modificar cargo POU (`pou_modificar:<cargoId>`) | Cambia puesto/especialidad del cargo vacante | Se crea un cargo **nuevo**; el original no cambia |
| Editar Estructura (`…|origen:<cargoId>`) | Baja del cargo de origen y alta en el nodo destino; la persona pasa al nuevo | Solo se crea el cargo nuevo en el nodo (ya con `codigo_repa`); el origen sigue vigente |

Solo *Ejecución POF* y *Estructura* (alta nueva) hacen hoy lo que dice el formulario. **Hace falta definir con Jorge/negocio** la regla de cada una antes de implementarlas (qué estado/código toma el cargo, qué pasa con la ocupación, si genera concurso y si requiere validar contra el POU: G-J2). Mientras tanto, aprobar una de estas operaciones **crea un cargo de más sin tocar el original**; conviene no demostrarlas el 18/12 o bloquearlas.

### B-23 (nuevo): el alta aprobada tampoco creaba el concurso en `dim_concurso` — ✅ corregido y probado

Mismo hueco que B-17, en el flujo de alta: `aprobarAutorizacion` (alta_cargo) creaba el cargo y el concurso en las tablas **legacy**, pero nada en `dim_concurso`, así que el concurso no aparecía en la pestaña Concurso. Ahora crea también el `dim_concurso` (+ hijo CPH/CEETPS, `motivo_origen = 'nuevo_cargo'`) con puesto y especialidad por id. Probado aprobando un alta real de prueba (HGACA, carrera 37): cargo `CPH-POF-000001` + `dim_concurso` CPH con `tipo_cargo_id`/`especialidad_id` resueltos. Revertido.

### B-24 (nuevo): el `dim_concurso` de una retención quedaba con el código viejo — ✅ corregido y probado

Al registrar una baja con origen *Retención de Cargo*, `createConcursoTx` recodifica el cargo en el legacy (`CPH-G-004614` → `CPH-G-R-000002`), pero el `dim_concurso` se creaba con el código anterior y con motivo `baja`. Ahora `createBajaService` lee el código **después** de crear el concurso y usa el motivo `retencion_de_cargo`. Probado dos veces (antes y después del arreglo) y revertido.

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

| Pantalla | Antes (legacy) | Ahora (`dim_*`) | Por qué |
|---|---|---|---|
| Validación (personas por validar) | 1.490 | **71** (143 cargos; 132 con acción) | 1.233 de las filas viejas eran personas **ya retenidas**: legacy guarda `retencion_de_cargo` (guion bajo) en 1.391 ocupaciones y el helper `esSituacionRetencion` solo reconoce `retencion de cargo`. Otras 198 estaban desactualizadas (ya retenidas en el padrón nuevo, legacy decía `activo`). |
| Retenidos | 256 personas | **1.756** (1.770 cargos) | Mismo problema: ignoraba los 1.391 con guion bajo. Los 256 de antes están todos incluidos. |

**Para Jorge:** el helper `normalizarSituacionRevista` debería convertir `_` en espacio; mientras Retenciones lea legacy, ese bug sigue ahí. Los datos de `dim_*` ya traen el formato con espacios.

**Verificado con una acción real (2026-12-01):** "Confirmar retención" sobre la jefatura `ENF-J-000164` de BARRIENTOS, OSCAR creó el remplazante `ENF-J-R-000001`. Como la acción escribe en legacy y la lista lee el padrón, **al principio la persona seguía en Validación**; se corrigió tratando como retenido a todo cargo que ya tiene un remplazante vigente en el sistema. Resultado: Validación 71 → 70 y Retenidos 1.756 → 1.757 al instante. Revertido. Otro intento (AGUIRRE, LAURA) dio **409** por la regla R-01 ("no puede retener ejecución con ejecución, corresponde una baja"): la regla ya existía, la pantalla muestra el mensaje y no escribió nada. La lista de Validación puede ofrecer pares que R-01 rechaza.

**Limitaciones:** (1) 8 % de los cargos de Validación y 3 % de los de Retenidos no existen en `cargos` (puestos nuevos desde el 19/11) y no se pueden accionar; (2) "Confirmar retención" sobre un cargo cuya ocupación legacy esté desactualizada puede responder 409 ("no tiene una ocupación activa"); (3) hay que revisar las cifras con quien opera Retenciones, porque el cambio es grande (de 1.490 a 71 en Validación).

### Dato para decidir B-16 (Retenciones sobre tablas legacy), medido 2026-12-01

Retenciones lee `cargos`/`ocupaciones` legacy. Esas tablas **ya no se actualizan**: la Carga Semanal es la única vía de carga y solo escribe en `dim_*`.

| Medición (Neon laboratorio) | Legacy | `dim_*` |
|---|---|---|
| Última actualización de ocupaciones / actividad | 19/11/2026 | 01/12/2026 (última carga) |
| Retenidos vigentes | 1.647 | 1.770 (**+123**) |
| Ocupaciones abiertas | 49.357 | ~48.600 |
| Casing de `situacion_revista` | mezcla: `activo`, `Activo`, `retencion_de_cargo`, `Retencion de Cargo`, `Comisión` | mezcla parecida: `activo`, `Activo`, `retencion de cargo`, `comision`, `Comisión` |

**Consecuencia:** hoy la pantalla Retenciones (Validación, Retenidos y Vencimientos) muestra una foto del 19/11 y cada semana se aleja más del padrón real. Los listados de solo lectura se podrían servir desde `dim_actividad_hechos` + `dim_puestos` sin tocar el modelo; las acciones que escriben (confirmar retención, renovar período) necesitan una tabla propia en `dim_*` que hoy no existe.

**Opciones:**
1. **Migrar solo los listados a `dim_*`** y dejar las acciones de escritura sobre legacy hasta diseñar el modelo. Menor esfuerzo; las acciones operarían sobre datos viejos.
2. **Sincronizar legacy desde la Carga Semanal** (un paso que actualice `ocupaciones`/`cargos`). Mantiene Retenciones como está, duplica lógica y contradice el contrato (la carga dim "no modifica cargos, ocupaciones ni personas").
3. **Diseñar el modelo de retenciones en `dim_*`** (tabla de retenciones con titular, reemplazante, período y vencimiento) y migrar todo. Es lo correcto a mediano plazo y lo más grande.

### Temas para hablar con Jorge (con contexto de cada caso)

**Decisión de fondo (B-16 y B-17): ¿qué modelo manda para Baja, Concurso y Retenciones: el legacy o `dim_*`?** Hoy conviven los dos y no se hablan. La carga semanal, las incidencias y la pestaña Concurso usan `dim_*`; la baja del asistente (`NuevaBajaPage` → `POST /bajas`) y todo el servicio de Retenciones usan las tablas viejas `bajas`, `concursos` y `cargos` (61.675 filas, ninguna de origen "R"). Consecuencia comprobada en laboratorio: la baja "Alta por Baja" con concurso se registra bien, pero el concurso **no aparece** en la pestaña Concurso (lee `dim_concurso`). Para el MVP hay que elegir: migrar esos flujos a `dim_*` o mantener el legacy y que la pestaña Concurso lea de ambos.

| # | Qué pasa | Cómo se reproduce | Dónde mirar | Pregunta / propuesta |
|---|---|---|---|---|
| B-12 | Aprobar una carga de Bajas **duplica** las incidencias `baja_gestionable`. | Aprobar `Bajas Salud.xlsx` dos veces: laboratorio pasó de 2.099 a 4.062. `skipDuplicates` no actúa porque no hay restricción única por puesto. | `procesadores/bajas-salud.ts` (`createMany` de incidencias), `schema.prisma` `DimIncidencia` | Índice único parcial `(tipo, id_sial_rol)` donde `estado = 'pendiente'`, o filtrar contra las existentes antes de insertar. **Es el más importante:** en producción se duplicaría cada semana. |
| B-13 | Desaparición sin baja SIAL da 500 y compara sesiones de distinto tipo. | Con una segunda carga solo de Bajas (15 mil filas) contra el padrón (65 mil): ~50 mil "desaparecidos" y Prisma `P2029` (límite de parámetros). | `dim-incidencias.service.ts` `getDesaparicionSinBajaService` | Comparar solo sesiones que incluyan Cargos y partir las consultas en lotes. |
| B-14 | La clave de Neon vieja seguía funcionando aunque P-J10 figura ✅. | Se levantó la API con el `docker-compose.laboratorio.yml` anterior al commit de P-J10 y conectó. | Neon console | Confirmar que se rotó y que producción ya usa la nueva. |
| B-15 | Las incidencias de baja se crean sin `codigo_cargo` ni `especialidad`; además `dim_cargos.estado` se escribe como `validacion_vacante`. | Cobertura de vacantes muestra "—" en esas dos columnas en las 2.099 filas. `dim_cargos` usa "Vigente" / "En validación". | `bajas-salud.ts` (`incidenciasNuevas` y `dimCargos.updateMany`) | Pasar `codigoCargo` (ya se resuelve por actividad) y unificar el vocabulario de `estado`. |
| B-17 | La baja escribe en tablas legacy y su concurso no se ve en la pestaña Concurso. | Registrar una baja "Alta por Baja" con concurso: tocó `bajas`, `concursos` y `cargos.estado_desde`. | `bajas.service.ts` `createBajaService` | Ver la decisión de fondo de arriba. |
| B-18 | El listado de concursos dim no trae el nombre del puesto. | La columna "Puesto" de la bandeja de Concurso sale en "—" (2.046 concursos). | `listDimConcursosService` (el `include` no resuelve `tipoCargo`/`especialidad`) | Incluir ambas relaciones en el `include`. |

**B-17 (Jorge, rama `jorge-bugs-x5`):** "Alta por Baja" y "Cobertura Dotación" con concurso ahora buscan el cargo en `dim_cargos` (`GET /dim-incidencias/cargos`) y crean el concurso en `dim_concurso` + `dim_concurso_cph`/`ceetps` (`POST /dim-incidencias/alta-por-baja`). En ese flujo no hay "No, solo registrar la baja" ni "Guardar borrador". **Deuda:** "Baja de Cargos" (`?sinConcurso=1`), la edición de borradores y el origen "Retención de Cargo" siguen con el buscador y `/bajas` legacy hasta decidir el destino de la tabla `bajas` y cerrar B-16. Migración `20261218000200_dim_concurso_baja_campos` escrita, sin aplicar.

**Para avisar (archivos compartidos):** se agregó la ruta `retenciones/retenidos` en `router.tsx`; la migración `20261215000000_dim_incidencias_puesto` (columna que el modelo declaraba y la tabla no tenía: sin ella `GET /dim-incidencias` da 500) ya está aplicada en laboratorio y **falta en producción**.

### Criterio de éxito semana 3
- [x] Alta de cargo POF/POU genera código correcto y persiste en BD — **verificado (2026-12-01)**: se envió el alta, se aprobó desde Autorizaciones y se creó el cargo `CPH-POF-000001` (vigente/vacante) con su concurso. Revertido.
- [x] Transferencia de cargo cambia efector y queda registrada — **verificado (2026-12-01)** de punta a punta con detección real contra la carga del 01/12 (G-J1 + G-A2).
- [x] Alta por Baja vincula el cargo correctamente — **verificado**: la baja crea el concurso legacy y ahora también el `dim_concurso` (B-17), visible en la pestaña Concurso.
- [x] Retención de Cargo crea la cadena y registra vencimientos — **verificado**: remplazante con período, aparece en Vencimientos y se renueva. **Salvedad:** sigue leyendo tablas legacy desactualizadas (B-16, decisión pendiente).
- [x] Cobertura de Dotación acepta carreras 37 y 23 sin errores — **verificado** (23 por el asistente completo; 37 con el origen Retención).
---

## Cambios fuera de plan (1 dic, Jorge)

| Cambio | Detalle | Commit |
|---|---|---|
| Credenciales fuera del repo | 38 scripts y `crear-tablas-msgc-dev.ts` leen `DATABASE_URL` del entorno. Se eliminó `docker-compose.neonbd.yml`. **La clave de Neon sigue en el historial de git: hay que rotarla** | `90e294a` |
| Base única de desarrollo | Todo apunta a Neon `ep-crimson-band`. `ep-damp-river`, `ep-little-river` y `ep-rough-pond` ya no se usan | `90e294a` |
| Importación = solo Carga Semanal | Se quitaron las pestañas Padrón Semanal, Bajas Consolidadas, Árbol Organigrama y Carga POU (y sus páginas). Las rutas viejas redirigen a `/carga-semanal`. Solo `admin` tiene `carga_semanal:ver` | `68f97aa` |
| Export Excel del padrón | `GET /api/v1/carga-semanal/sesiones/:id/exportar` + botón "↓ Excel" en el historial (cargas confirmadas con Cargos o Bajas) | `68f97aa` |
| Badge del header | "Carga semanal pendiente de revisión" → `/carga-semanal` (antes miraba el padrón legacy) | `68f97aa` |
| Docker de desarrollo | `docker-compose.yml` levanta solo la API. Se retiraron el Dotaneitor (deprecado) y los Postgres locales; se borró `docker-compose.localdb.yml` | `0f03d5d` |
| Regla de datos | **No se usa más nada legacy.** Código nuevo o corregido lee/escribe solo `dim_*`. `padron_historico` y `padron_diff` quedan como históricos (se renombran después). Diseño: `SPRINT_32_DISENO_cierre_dim.md` | — |

---

## Para Agustín

> Rama `jorge` a partir de `e9086e6`. Leer esto antes de mergear o de tocar los archivos de abajo.

### Cambio de contrato de Retenciones (B-16, rama `jorge-bugs-x5-reconcile`)

Decisión de Jorge (2026-12-01): Retenciones pasa entero a `dim_*` y reemplaza la opción 1 ("ajustemo para que no use legacy. quedarnos con la version nuestra.").

- **Rutas por `codigoCargo`** en lugar de `:cargoId`: `GET /retenciones/cadena/:codigoCargo`, `GET /retenciones/cargo/:codigoCargo`, `POST /retenciones/:codigoCargo/renovar`. Registrar, titular cesa y vencimientos también usan `dim_cargos` y `dim_actividad_hechos`.
- **Eliminado:** `listValidacionRetencionesDimService`, `listRetenidosDimService`, el parámetro `?fuente=legacy` y el campo `accionable`.
- **`packages/types/src/index.ts`:** los tipos de Retenciones se identifican por `codigoCargo`; se quitó `accionable`.
- **Archivos web tocados (10):** `retenciones/components/CadenaRetencionPanel.tsx`, `CadenaRetencionTree.tsx`, `RenovarPeriodoModal.tsx`; `retenciones/hooks/useCadenaRetencion.ts`, `useVencimientos.ts`; `retenciones/pages/RetencionesListaPage.tsx`, `ValidacionRetencionesPage.tsx`, `VencimientosPage.tsx`; `cargos/pages/CargoDetailPanel.tsx`; `organigrama/components/PersonaModal.tsx`.
- **Migración `20261218000300_dim_retencion_cadena`** (columnas de cadena en `dim_cargos` y `dim_actividad_hechos`): escrita, **sin aplicar**. Hay que aplicarla antes de desplegar este código; sin ella las rutas de Retenciones fallan.

### Archivos compartidos o tuyos que tocó Jorge

| Archivo | Qué cambió |
|---|---|
| `prisma/schema.prisma` | Modelo nuevo `DimTransferenciaDeclarada` (`dim_transferencias_declaradas`). Migración `prisma/migrations/20261216000000_dim_transferencias_declaradas` **aplicada en `ep-crimson-band`** (se renombró desde `20261215000000_…` para no chocar con `20261215000000_dim_incidencias_puesto`, que vino de `main`) |
| `apps/api/src/app.ts` | Registro de `/api/v1/transferencias` |
| `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx` | Pestaña **Transferencias**: deja `localStorage` y usa los endpoints nuevos. Se quitó el bloque "Cargo destino" (hospital/carrera/puesto): el cargo sale del puesto del padrón. Los 5 campos del formulario no cambiaron |
| `apps/web/src/modules/cargos/hooks/useTransferencias.ts` | Hook nuevo |
| `apps/web/src/app/router.tsx` | Fuera las rutas de las 4 pestañas viejas; ahora redirigen a `/carga-semanal` |
| `apps/web/src/shared/components/layout/AppShell.tsx` | Menú Importación solo con Carga Semanal; badge del header sobre sesiones `pendiente_confirmacion` |
| `apps/web/src/modules/importacion/components/ImportacionLayout.tsx` | Una sola pestaña |
| `apps/web/src/modules/carga-semanal/pages/CargaSemanalPage.tsx` · `hooks/useCargaSemanal.ts` | Botón "↓ Excel"; `useCargaSesiones` acepta `{ enabled }` |
| Borrados | `PadronPage.tsx`, `BajasConsolidasPage.tsx`, `OrganigramaArbolPage.tsx`, `PouCargaPage.tsx` |

### Endpoints nuevos

| Endpoint | Uso |
|---|---|
| `GET /api/v1/transferencias?estado&siglaDestino` | Lista. Estados: `declarada` → `en_padron` → `confirmada` |
| `POST /api/v1/transferencias` | Declarar (apellido, nombre, CUIL, sigla origen, sigla destino) |
| `POST /api/v1/transferencias/:id/confirmar` | Crea/vincula el cargo en `dim_cargos` (`codigo_cargo = id_sial_rol`). 409 si el cargo está en otro efector, 422 si no pasa la validación POU |
| `DELETE /api/v1/transferencias/:id` | Borra una no confirmada |
| `GET /api/v1/pou/validar-cargo?sigla&literalPuesto&especialidad` | Validación POU (solo guardia y jefes de unidad/sección; para el resto `aplica:false`) |
| `POST /api/v1/organigrama/nodos` · `PATCH /api/v1/organigrama/nodos/:codigoReparticion` | Alta/edición de nodos de `dim_organigrama` |
| `GET /api/v1/carga-semanal/sesiones/:id/exportar` | Excel del padrón procesado |

La transferencia pasa a `en_padron` sola cuando se confirma una Carga Semanal con Cargos_salud y el CUIL aparece en la sigla destino.

### Qué te queda / qué conviene revisar

- **G-A2 Transferencias:** la pantalla ya está conectada. **Verificado en laboratorio (2026-12-01):** declarar una transferencia (CUIL ficticio), verla en la tabla con "Sin padrón — esperando" y eliminarla con ×; laboratorio quedó idéntico (detector de tablas `[]`). Falta probar declarar → carga semanal con el CUIL → "apareció en padrón" → confirmar (crea cargo): necesita subir un archivo cargos-salud con una persona real y revertir la sesión. Las transferencias guardadas en `localStorage` (`srrhh_transferencias`) no se migran.
- **G-A1, G-A3, G-A4, G-A5:** sin cambios de contrato por parte del backend. Los fixes de G-J4/G-J5/G-J6 cambian mensajes de error y validaciones (Alta por Baja valida hospital, concurso duplicado y baja anulada; Cobertura solo 37/23 y 22 tolerado).
- **Bugs que reportaste (B-12 a B-18):** siguen abiertos del lado de Jorge; se ven después del merge.
- Si un usuario no admin necesita Carga Semanal, hay que darle `carga_semanal:ver` (hoy solo admin, por decisión).
- **Actualizadores (CONCURSOS):** pestaña nueva `/actualizadores` en Importación, visible con `actualizadores:ver` (admin pasa siempre). Se suben el Excel CPH y el CEETPS, se revisan las diferencias (nuevos, modificados, sin cambios, ambiguos, no actualizados, solo en sistema) y al confirmar se cargan altas y modificaciones, una transacción por archivo. Solo `dim_*`. **Cargos** queda deshabilitado ("próximamente").
- **Migraciones pendientes de aplicar, en orden:** `20261217000000_actualizadores_concursos` y `20261217000100_permisos_actualizadores`. Todavía no se aplicaron en ninguna base.
- **Archivos compartidos tocados por Actualizadores:** `apps/api/src/app.ts` (registro `/api/v1/actualizadores`), `apps/web/src/app/router.tsx`, `prisma/schema.prisma`, `ImportacionLayout.tsx` y `AppShell.tsx` (pestaña, submenú y resaltado de Importación).
- **Endpoints nuevos** (`/api/v1/actualizadores`): `POST /concursos/upload`, `GET /sesiones`, `GET /sesiones/:id`, `GET /sesiones/:id/items`, `POST /sesiones/:id/confirmar`, `DELETE /sesiones/:id`, `POST /mapeo-cargo`, `GET /mapeo-cargo/discrepancias`.

---

## Decisiones a tomar (consolidado, 2026-12-01)

Cada una tiene su detalle más arriba. Ninguna se ejecutó sin decidirse.

| # | Decisión | Quién | Opciones / recomendación |
|---|---|---|---|
| D1 | **Duplicados de incidencias de baja (B-22)**: 2.099 filas repetidas en laboratorio | Agustín + Jorge | (a) Jorge actualiza su API y se borran solo las copias; (b) borrar la sesión `5f9c811a…` completa; (c) dejarlas. Recomendado (a). Consulta de verificación en "Decisión pendiente: duplicados…" |
| D2 | **Operaciones sobre cargos existentes**: Pasar POU a POF, Eliminar, Modificar cargo POU y Editar Estructura crean un cargo nuevo y no tocan el original | Negocio + Jorge | Definir la regla de cada una (estado, código, qué pasa con la persona, concurso, validación POU). **Mientras tanto: bloquearlas o no demostrarlas el 18/12.** Ver "G-J3 — qué se hizo" |
| D3 | **Retenciones (B-16)**: modelo para las acciones que escriben (confirmar, renovar) y Vencimientos | Agustín + Jorge | Hoy: listados en `dim_*`, acciones y Vencimientos en legacy. Opciones 1/2/3 en "Dato para decidir B-16". Recomendado: dejar así para el MVP y diseñar el modelo `dim_*` después |
| D4 | **Cifras de Validación**: pasó de 1.490 a 71 personas | Quien opera Retenciones | Confirmar que 71 es lo esperado antes de desplegar |
| D5 | **Regla R-01** en Validación: se ofrecen pares que la regla rechaza con 409 | Agustín | Esconder el botón en esos casos o dejar el mensaje del 409 |
| D6 | **Datos de `dim_*` (B-19)**: `dim_actividad_hechos.codigo_cargo` guarda la carrera y `dim_cargos.estado` mezcla etiquetas con códigos | Jorge | Corrección de datos, **después de ver Neon producción** (no tocar sin tu OK) |
| D7 | **X-5**: formato del código de cargo en transferencias (`id_sial_rol` hoy) | Jorge | — |
| D8 | **X-6**: nodos creados a mano vs. TRUNCATE de `dim_organigrama` en la carga del Árbol | Jorge | — |
| D9 | **X-7**: la validación POU (G-J2) solo aplica a transferencias; el alta legacy no la usa | Jorge | — |
| D10 | **Laboratorio compartido**: dos personas escribiendo en la misma Neon | Agustín + Jorge | Acordar quién la usa y cuándo; usar `dim_carga_sesiones` para ver actividad ajena |
| D11 | **Helper `normalizarSituacionRevista`**: no convierte `_` en espacio (1.391 `retencion_de_cargo`) | Jorge | Corregir mientras algo lea legacy |
| D12 | **Pantallas que leen datos legacy sin actualizar** (ver abajo) | Agustín | Decidir cuáles se mantienen, migran o eliminan |
| D13 | **API vieja** (`/incidencias`, `/padron`, `/bajas-sial`) sin pantalla que la use | Agustín + Jorge | Eliminar en un cambio aparte, con revisión |

### Limpieza de pantallas (2026-12-01)

Eliminadas por no tener uso: **Incidencias** (`/incidencias`, módulo `modules/incidencias`: la reemplaza Incidencias MSGC; `/incidencias` redirige a `/dim-incidencias`), **PadronDiffPage** (`/padron/:id`) y **BajasSialDiffPage** (`/bajas-consolidadas/:id`): ninguna pantalla viva enlazaba a las dos últimas desde que Jorge dejó la Carga Semanal como única vía. Se conservaron los hooks que otras pantallas siguen usando (`usePadron` → Presentación; `useBajasSial` → Bajas). Typecheck limpio y 215 pruebas pasan.

**A revisar (D12):** *Bajas → Vinculaciones* lee `baja_sial_*` (última carga 17/11); *Presentación* usa los snapshots del padrón legacy (`padron_snapshots`, último 15/11); *Dotación*, *Reportes*, *KPIs* y *Personas* no se auditaron todavía: hay que confirmar de qué tablas leen.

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
- [x] Archivo mal nombrado o que no es Excel: mensaje claro y "Procesar" deshabilitado (2026-12-02). *Falta: Excel bien nombrado con contenido inválido (escribe).*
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
Confirmado: *Bajas → Vinculaciones* (`baja_sial_*`, última carga 17/11) y *Presentación* (`padron_snapshots`, 15/11). **Sin auditar:** Dotación, Reportes, KPIs, Personas. Ver D12.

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

## Organigrama — inventario de hallazgos (estado al 2026-12-02, cierre del día)

Empezar por acá. Las subsecciones de más abajo son el detalle en orden cronológico; la primera describe el estado **anterior** a los arreglos. Todo medido en laboratorio (`ep-crimson-band`); nada en producción.

### Resueltos

| # | Hallazgo | Solución |
|---|---|---|
| O-01 | Titulares, retenciones y vacantes salían de `cargos`/`ocupaciones` (sin actualizar desde el 19/11) | Salen de `dim_puestos` (`organigrama/conduccion.dim.ts`). Vacantes 840 → 288; HGACA 106 → 9 |
| O-02 | La carga del Árbol borraba y reinsertaba sin transacción | Una sola transacción |
| O-03 | La carga semanal no invalidaba el caché del organigrama | Se invalida al confirmar, también si falla |
| O-04 | Texto crudo `retencion_de_cargo` | "retención de cargo" |
| O-05 | Lentitud (Nivel Central ~28 s) | Caché compartido de 15 min, menos columnas, consultas en paralelo |
| O-06 | El jefe de CeSAC / unidad fija salía de las tablas legacy | Mismo origen que el árbol |
| O-07 | El buscador no encontraba por código, co-jefes ni jefes en retención | Corregido |
| O-08 | El Diagrama dibujaba las líneas en rulo | Las filas se ubican según la altura real |
| O-09 | Los modales de vacantes y persona no cerraban con Escape | Corregido |
| O-10 | Nombres en minúscula en la lista de vacantes de la portada | Capitalizados |

### Abiertos — necesitan a quien conozca los datos

| # | Hallazgo | Detalle |
|---|---|---|
| O-11 | **Validar las cifras nuevas** antes del 18/12 | El cambio es grande (840 → 288). Revisar 2 o 3 hospitales |
| O-12 | 19 jefaturas activas no se ven: su repartición no está en el árbol | 17 reparticiones, tabla más abajo |
| O-13 | 114 personas encabezan dos o más nodos | Ej.: HGACA, el director figura además con un segundo puesto de director en la Subdirección Médica |
| O-14 | 246 nodos con dos o más conductores activos | Máximos: Sardá 9, Fernández 6, SAME 6 |
| O-15 | Jefaturas en retención colgando de la raíz del hospital | Ej.: HGACA, cuatro jefes de unidad. Así vienen en `dim_puestos` |
| O-16 | El CeSAC N° 9 (AP Argerich) quedó sin jefe con el origen nuevo | Confirmar si es correcto |

### Abiertos — datos o modelo

| # | Hallazgo | Detalle |
|---|---|---|
| O-17 | Áreas Programáticas muestra 0 cargos | Ningún cargo tiene `cesac_id` ni `unidad_fija_id` |
| O-18 | 257 de las 288 vacantes no tienen código de cargo | La carga del Árbol por Carga Semanal no genera los cargos de jefatura (hacerlo escribiría en legacy) |
| O-19 | 72 jefaturas sin ficha de persona y 235 sin cargo en legacy | No tienen enlace; las fechas salen de `dim_*`, que están mal cargadas |
| O-20 | Las fechas se muestran desde legacy cuando existen | Volver a `dim_*` cuando se recarguen o reparen |
| O-21 | Un nodo con padre inexistente; 15 siglas `DGAH*` fuera de `hospitales` y `dim_efectores` | |
| O-22 | Código de cargo de vacantes, cargos huérfanos, fichas y enlaces siguen en legacy | Sprint 32 |

### Abiertos — técnicos (hablar con Jorge)

| # | Hallazgo | Detalle |
|---|---|---|
| O-23 | La carga del Árbol pisa `dim_efectores.nombre` con la descripción normalizada del primer nodo de nivel ≤ 3 | Visto en el código; efecto en datos sin verificar |
| O-24 | Los nodos creados a mano se pierden con la siguiente carga del Árbol | Es X-6 / D8 |
| O-25 | La ruta vieja `POST /organigrama/upload` sigue existiendo sin pantalla | |
| O-26 | La primera apertura sigue tardando (~12 s en local) y los árboles 4-10 s | ~170 ms de ida y vuelta por consulta desde el equipo local. Sin medir en producción. Para la demo, abrir la portada unos minutos antes |
| O-27 | El caché no se entera de lo escrito por fuera de la API (scripts, otra instancia) | Vence a los 15 min |

### Sin probar
Carga real de un Árbol (reemplaza la tabla) · alta y edición de nodos (escriben) · detalle de CeSAC y de unidad fija · permisos con un usuario que no sea admin · producción.

## Revisión del módulo Organigrama (2026-12-02, solo lectura, `ep-crimson-band`)

**Conclusión:** funciona en pantalla, pero solo la **estructura** (nodos) sale de `dim_*`. Las personas, los cargos y las vacantes salen de las tablas legacy.

**Probado en navegador:** portada con KPI de vacantes (840), árbol de HGACA con búsqueda, descarga del Excel, Nivel Central, Atención Primaria y listado de Áreas Programáticas. Sin errores de consola en lo capturado. *No probado:* carga de archivos, alta/edición de nodos, modales de persona y de vacantes, detalle de AP/CeSAC, vista Diagrama en detalle.

**Origen de los datos**
| Dato | Tabla |
|---|---|
| Nodos y jerarquía, selector de siglas | `dim_organigrama` (4.309 nodos, 77 siglas, 1 padre inexistente) |
| Titulares, retenciones, vacantes del árbol y KPI, Excel, huérfanos | `cargos`, `ocupaciones`, `personas`, `codigos_registro`, `escalafones` (legacy) |
| Nombre de hospital en el KPI | `hospitales` (legacy) |
| Áreas Programáticas | `areas_programaticas`, `cesacs`, `unidades_fijas_apayc` |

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
|---|---|---|
| Argerich | ~9 s | ~6 s |
| Nivel Central | ~28 s | ~10 s |
| Atención Primaria | ~11 s | ~7 s |
| Portada, primera vez | sin medir | ~12 s |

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

| Repartición | Efector | Descripción en el padrón | Personas | Puestos |
|---|---|---|---|---|
| 20401112 | DGCOECSSP | sgo gestion de registros del sistema de salud | 1 | subgerente operativo |
| 20570052 | SSASS | sgo mantenimiento y obras | 1 | subgerente operativo |
| 40010042 | UAIMS | sgo soporte de auditoria | 1 | subgerente operativo |
| 40010047 | UAIMS | sgo soporte de auditoria ii | 1 | subgerente operativo |
| 40010076 | DGACSA | sgo gestion de inventario y distribucion | 1 | subgerente operativo |
| 40010103 | UPECSJ | upe competencias sanitarias jurisdiccionales | 1 | nivel equivalente subsecretario |
| 40010106 | DGCOECSSP | sgo procesos de soporte del sistema de salud | 1 | subgerente operativo |
| 40010181 | DGCTF | sgo equipamiento  medico de imagagenes, medico quirurgico y de los cuidados criticos | 1 | subgerente operativo |
| 40010240 | DGATP | sgo atencion integral de adicciones a drogas y alcohol | 1 | subgerente operativo |
| 40010350 | UPETDESRHCE | sgo implementacion y capacitacion en sistemas de informacion | 1 | subgerente operativo |
| 40015110 | DGSISAN | sgo diseno de sistemas de informacion en salud | 1 | subgerente operativo |
| 40040220 | URO | sgo odontologica | 2 | subgerente operativo |
| 40070210 | DGADCYP | sgo planificacion y seguimiento de gestion | 1 | subgerente operativo |
| 40100210 | DGAYDRH | sgo administracion de concursos de las carreras de enfermeria, tecnicos de la salud y administrativa | 1 | subgerente operativo |
| 40200000 | DGESAME | dg sistema de atencion medica de emergencia (same) | 2 | director general, director (01) |
| 40293101 | HGNPE | div area programatica | 1 | jefe division (04) |
| 40296806 | HNJTB | UNID Guardería | 1 | jefe unidad (05) |

## Migración total a `dim_*` → pasa al Sprint 32
El inventario, las fases y la brecha de los endpoints `dim-concursos-*` (decisión de Agustín, 2026-12-01) están en `SPRINT_32_BD_reestructuracion_dim.md`. **No es parte del cierre del sprint 31**: primero se cierra este sprint.

## Estado para retomar (2026-12-02)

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

| # | Pendiente | Quién |
|---|---|---|
| X-1 ✅ | Migración `20261216000000_dim_transferencias_declaradas` aplicada en `ep-crimson-band` (1 dic). Prueba de API OK: declarar → detecta en padrón → borrar; export Excel OK | Jorge |
| X-2 | Rotar la clave de Neon (está en el historial de git y se compartió por chat) | Jorge |
| X-3 ✅ | Push de `jorge` y merge con `main` (1 dic) | Jorge |
| X-4 | Probar en el navegador: Importación/Carga Semanal + Excel, pestaña Transferencias | Jorge + Agustín |
| X-5 | Decidir el formato del código de cargo en transferencias: hoy `codigo_cargo = id_sial_rol` (igual que Carga Semanal) | Jorge |
| X-6 | Decidir qué pasa con los nodos creados a mano (G-J3): la carga del Árbol Salud hace TRUNCATE de `dim_organigrama` y los pierde | Jorge |
| X-7 | G-J2: la validación POU solo se aplica al confirmar transferencias; el alta por `solicitudes-alta` es legacy y no la usa | Jorge |
| X-8 | Bugs de Agustín B-12 (incidencias duplicadas, el más urgente), B-13, B-15, B-16, B-17, B-18; B-14 = X-2 | Jorge |

**Post-MVP:** los módulos `cargos`, `retenciones`, `bajas`, `kpis`, `dotacion`, `personas` e `incidencias` todavía leen solo tablas legacy (datos congelados al 15/11). Migrarlos a `dim_*` es la fase 4 de `SPRINT_32_DISENO_cierre_dim.md`.
---

## Checklist de deploy a producción (verificar en Neon prod antes del 18)

`jorge-loyo/main` está atrasado respecto de `origin/main`. Migraciones que Neon producción debe tener aplicadas: **20261201 → 20261216**, en particular:
- `20261213000000_ampliar_clave_carga_diff` (clave de diffs a VARCHAR(200))
- `20261214000000_archivo_carga_id_en_diffs` (origen del diff por archivo)
- `20261215000000_dim_incidencias_puesto` (columna que faltaba; sin ella el listado de incidencias da 500)
- `20261216000000_dim_transferencias_declaradas` (tabla de transferencias de Jorge, G-J1; sin ella la pestaña Transferencia da 500)
- Verificar con `prisma migrate status` apuntando a producción **antes** de empujar a `jorge-loyo/main`; no aplicar nada sin confirmación.
- Pendiente de rotar la clave de Neon expuesta en el historial de git.
- Probar "aprobar y aplicar" de una carga (nunca se ejecutó contra Neon desde el frontend nuevo).

---

## Día de cierre — 18 dic

| # | Tarea | Dev | Tiempo |
|---|---|---|---|
| C1 | Fix de bugs críticos encontrados en verificación final | Jorge + Agustín | 3h |
| C2 | Deploy a producción / Neon laboratorio | Jorge | 1h |
| C3 | Demo interna | Ambos | 1h |

---

## Reglas de coordinación

| Semana | Jorge NO toca | Agustín NO toca |
|---|---|---|
| Semana 1 | `CargaSemanalPage`, `CargaSesionRevisionPage` | `carga-semanal.service.ts`, procesadores |
| Semana 2 | `DimIncidenciasPage`, `AnalisisCargaPage` | `dim-incidencias.service.ts`, `dim-incidencias.routes.ts` |
| Semana 3 | `AltaCargosPage`, `RetencionesPage`, `AltaPorBajaPage` | `cargos.service.ts`, `retenciones.service.ts` |

**Archivos compartidos que requieren aviso previo:** `padron.service.ts` · `app.ts` · `router.tsx` · `prisma/schema.prisma`

---

## Leyenda
- 📋 Planificado · 🔄 En progreso · ✅ Completado · ⚠️ Bloqueado
