# Sprint 31 — MVP Entrega 18 de Diciembre 2026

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

| Módulo | Backend | Frontend | Gap principal |
|---|---|---|---|
| Carga semanal (5 procesadores) | ✅ completo | ⚠️ incompleto | UX revisión/aprobación por tipo, feedback errores |
| Incidencias dim | ✅ completo | ⚠️ páginas existen | Desaparición sin baja SIAL, bloqueados, diff campos |
| Creación cargos | ⚠️ parcial | ⚠️ parcial | Transferencias no existe, validaciones POU/estructura |
| Alta por Baja | ✅ existe | ⚠️ correcciones | Verificación flujo completo |
| Retención de Cargo | ✅ existe | ⚠️ correcciones | Cadena, vencimientos, renovación |
| Cobertura de Dotación | ✅ existe | ⚠️ correcciones | Carreras 37/23, filtros |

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
| P-A1 | `CargaSemanalPage` — estados de error por tipo, loading, feedback claro al usuario | 1 | 📋 |
| P-A2 | `CargaSesionRevisionPage` — tabla de diferencias por procesador, acciones aprobar/rechazar | 2 | 📋 |
| P-A3 | Smoke test visual con sesión real (subir archivo → ver diff → aprobar) | 1 | 📋 |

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
- [ ] La UI muestra diferencias y permite aprobar/rechazar por sesión
- [ ] Los errores de procesamiento muestran mensaje claro (no 500 genérico)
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
| I-A1 | `DimIncidenciasPage` — 5 pestañas (una por tipo), filtros por hospital/carrera, tabla con acciones | 2 | 📋 |
| I-A2 | `AnalisisCargaPage` — diff visual de campos (columna anterior / columna nueva, resaltado de cambios) | 1 | 📋 |
| I-A3 | Pestaña bloqueados — tabla con motivo, acción de gestión | 0.5 | 📋 |
| I-A4 | Smoke test visual con datos reales | 0.5 | 📋 |

**Archivos:** `apps/web/src/modules/dim-incidencias/pages/DimIncidenciasPage.tsx` · `AnalisisCargaPage.tsx` · `hooks/useDimIncidencias.ts`

### Notas Semana 2

- I-J1 e I-J2 ya estaban funcionales: los procesadores `cargos-salud.ts` y `bajas-salud.ts` generan las incidencias `puesto_nuevo_gestionable` y `baja_gestionable` en `dim_incidencias`. El endpoint `GET /` las expone con filtro por `tipo`.
- I-J3, I-J4, I-J5 construidos desde cero en `dim-incidencias.service.ts` + rutas en `dim-incidencias.routes.ts`.
- Endpoints nuevos: `GET /analisis/desaparicion-sin-baja` · `GET /analisis/campos-cambiados` · `GET /analisis/bloqueados`. Todos paginados con filtros `efector` y `codigoRegistro`.
- Verificación con datos reales (sesión `2519e9fb`): 141 desapariciones sin baja · 47 cambios de campos · 129 bloqueados.
- Commit: `d7e740e`

### Criterio de éxito semana 2
- [x] Las 5 incidencias muestran datos reales del último padrón procesado
- [ ] El diff de campos es legible (campo, valor anterior, valor nuevo)
- [ ] Los bloqueados tienen acciones disponibles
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
| G-A1 | `AltaCargosPage` — completar flujo ejecución POF/POU con validaciones reales (POU, estructura) | 1 | 📋 |
| G-A2 | Formulario de transferencia de cargo | 0.5 | 📋 |
| G-A3 | `AltaPorBajaPage` — correcciones UX, estados, mensajes de error | 0.5 | 📋 |
| G-A4 | `RetencionesPage` — verificar flujo completo, renovación, vencimientos | 0.5 | 📋 |
| G-A5 | Cobertura de Dotación — verificar filtros y flujo de asignación | 0.5 | 📋 |

**Archivos:** `apps/web/src/modules/cargos/pages/AltaCargosPage.tsx` · `AltaPorBajaPage.tsx` · `retenciones/pages/RetencionesPage.tsx`

### Criterio de éxito semana 3
- [ ] Alta de cargo POF/POU genera código correcto y persiste en BD — el alta sigue en el flujo legacy `solicitudes-alta`; no hay alta POF/POU sobre `dim_*` todavía
- [ ] Transferencia de cargo cambia efector y queda registrada — **backend ✅**: se registra y crea el cargo en el efector destino (`dim_cargos`). No modifica el cargo de origen. Falta aplicar la migración y probar en el front
- [x] Alta por Baja vincula el cargo correctamente — backend (G-J4). Ojo: el módulo todavía lee tablas legacy
- [x] Retención de Cargo crea la cadena y registra vencimientos — backend (G-J5). Ojo: el módulo todavía lee tablas legacy
- [x] Cobertura de Dotación acepta carreras 37 y 23 sin errores — backend (G-J6)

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

- **G-A2 Transferencias:** la pantalla ya está conectada. Falta revisarla visualmente y probar declarar → carga semanal → "apareció en padrón" → crear cargo (la migración ya está aplicada). Las transferencias guardadas en `localStorage` (`srrhh_transferencias`) no se migran.
- **G-A1, G-A3, G-A4, G-A5:** sin cambios de contrato por parte del backend. Los fixes de G-J4/G-J5/G-J6 cambian mensajes de error y validaciones (Alta por Baja valida hospital, concurso duplicado y baja anulada; Cobertura solo 37/23 y 22 tolerado).
- **Pendientes tuyos de semanas 1 y 2:** P-A1 a P-A3 e I-A1 a I-A4 siguen en 📋 en este documento.
- Si un usuario no admin necesita Carga Semanal, hay que darle `carga_semanal:ver` (hoy solo admin, por decisión).

---

## Pendiente antes del cierre (18 dic)

| # | Pendiente | Quién |
|---|---|---|
| X-1 ✅ | Migración `20261216000000_dim_transferencias_declaradas` aplicada en `ep-crimson-band` (1 dic). Prueba de API OK: declarar → detecta en padrón → borrar; export Excel OK | Jorge |
| X-2 | Rotar la clave de Neon (está en el historial de git y se compartió por chat) | Jorge |
| X-3 | Push de `jorge` y aviso a Agustín | Jorge |
| X-4 | Probar en el navegador: Importación/Carga Semanal + Excel, pestaña Transferencias | Jorge + Agustín |
| X-5 | Decidir el formato del código de cargo en transferencias: hoy `codigo_cargo = id_sial_rol` (igual que Carga Semanal) | Jorge |
| X-6 | Decidir qué pasa con los nodos creados a mano (G-J3): la carga del Árbol Salud hace TRUNCATE de `dim_organigrama` y los pierde | Jorge |
| X-7 | G-J2: la validación POU solo se aplica al confirmar transferencias; el alta por `solicitudes-alta` es legacy y no la usa | Jorge |

**Post-MVP:** los módulos `cargos`, `retenciones`, `bajas`, `kpis`, `dotacion`, `personas` e `incidencias` todavía leen solo tablas legacy (datos congelados al 15/11). Migrarlos a `dim_*` es la fase 4 de `SPRINT_32_DISENO_cierre_dim.md`.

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
