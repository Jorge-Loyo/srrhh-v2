# Sprint 31 — Traspaso para Jorge y su asistente de IA (2 dic 2026)

> **Para la IA que trabaja con Jorge:** leé este documento antes de tocar código. Resume lo que cambió desde tu último push (`dbf8952`, 1/12 14:23, rama `jorge`), qué está roto y qué se espera de Jorge. Contale primero a Jorge la sección 2 (urgente). Lo que escribe en una base, borra datos o va a producción se hace solo con el OK de Jorge. Si algo de acá no coincide con el código, vale el código: avisalo en la sección 7.

Detalle completo: [`SPRINT_31_MVP_DIC18_2026.md`](./SPRINT_31_MVP_DIC18_2026.md). Entrega y demo: **18/12**.

---

## 1. Antes de empezar

```bash
git fetch origin
git log --oneline dbf8952..origin/main     # lo que te falta
git status                                 # ¿hay trabajo sin commitear o sin subir?
```

1. Si hay cambios locales de bugs sin subir, **commitealos antes de mergear** y compará con la sección 3: varios bugs asignados a Jorge ya están corregidos.
2. Traer `origin/main` a `jorge`. Sin `push --force`.
3. Reconstruir la API (`docker compose up -d --build api`). Reiniciar el contenedor no alcanza.
4. No empujar a `Jorge-Loyo/main` (producción) sin cumplir la sección 5. El 2/12 está unos 90 commits atrás.

**Archivos con más riesgo de conflicto** (cambiados desde `dbf8952`): `dim-incidencias.service.ts`, `retenciones.service.ts` y `.routes.ts`, `procesadores/bajas-salud.ts` y `cargos-salud.ts`, `autorizaciones.service.ts`, `bajas.service.ts`, `solicitudes-alta.service.ts`, `app.ts`, `router.tsx`, `AppShell.tsx`, `packages/types/src/index.ts`. Varios son de backend, tocados por Agustín.

---

## 2. Urgente

### 2.1 Las fechas de Carga Semanal se leían mal
- **No cargar archivos con una API anterior a `eed7c3f`.**
- Los Excel traen texto `DD/MM/AAAA` y se leía con `new Date(texto)` (MM/DD): con día ≤ 12 se invertían día y mes; con día > 12 la fecha se perdía.
- Afecta a `cargos_salud` y `bajas_salud`. Corregido en `procesadores/fecha.ts`, con pruebas.
- **Los datos ya cargados siguen mal** en laboratorio, y probablemente en producción (no verificado).
- Impacto probable (no verificado con un archivo original): las bajas con día > 12 no cerraban la actividad ni generaban incidencia.
- **Falta decidir:** (a) recargar los archivos originales desde cero, o (b) un script de reparación (solo arregla las invertidas; las perdidas necesitan el Excel). La primera carga con el arreglo va a mostrar muchos "modificados" en fechas.

### 2.2 Ningún concurso se puede abrir ni trabajar
- En laboratorio, `concursos` (legacy) tiene 0 filas y `dim_concurso` 2.046.
- El wizard usa `/api/v1/concursos-cph|ceetps` (legacy) y los puentes `*LegacyId` ya no existen.
- "Ver" en Gestión de Concursos da "No se encontró el concurso". La pestaña "Concursos dim" lista sin acciones.
- **Falta decidir para el 18/12:** (a) solo listados y detalle, ocultando "Ver" (lo que propone la IA de Agustín); (b) wizard básico sobre `dim_*`; (c) esperar. La migración completa está en `SPRINT_32_BD_reestructuracion_dim.md`.

---

## 3. Ya resuelto en `origin/main` — no rehacer

| Bug | Qué era | Commit |
|---|---|---|
| B-12 | Incidencias de baja duplicadas en cada aprobación | `1b09d7e` |
| B-13 | Desaparición daba 500 y comparaba cargas de distinto tipo | `1b09d7e` |
| B-15 (parcial) | Incidencias de baja sin especialidad (`codigo_cargo` depende de B-19) | `1b09d7e` |
| B-17 | La baja con concurso no creaba `dim_concurso` | `74050da` |
| B-18 | Listado de concursos dim sin puesto ni especialidad | `1b09d7e` |
| B-20 | 404 en POU a POF / Modificar / Editar Estructura | `2023e3e` |
| B-21 | "Iniciar concurso" fallaba | `74050da` |
| B-23 | El alta aprobada no creaba `dim_concurso` (y sin N+1) | `bfe521a`, `08131e0` |
| B-24 | `dim_concurso` de retención con el código viejo | `5f83c0e` |
| G-J3 (parte) | El cargo de una Estructura queda con el `codigo_repa` del nodo | `0cb31ec` |
| B-16 (listados) | Validación y Retenidos leen `dim_*` | `c9cf260`, `87e32e1` |
| Fechas | Ver 2.1 (los datos no) | `eed7c3f` |

**También cambió:**
- Se eliminó la API `/api/v1/incidencias` y las pantallas Incidencias vieja (`/incidencias` redirige a `/dim-incidencias`), `PadronDiffPage` y `BajasSialDiffPage` (`2fb68da`, `effb671`). Se conservan `incidencias.gestionable.ts`, `.clasificacion.ts` y `.paso12.ts`.
- Importación usa el modal del sistema en vez de `window.confirm`, y "Descartar" del historial ahora pide confirmación (esto último sin ver en pantalla).
- `Contrato_Datos.md` actualizado.

---

**Organigrama (2/12, toca archivos de Jorge):**
- `procesadores/arbol.ts`: el reemplazo de `dim_organigrama` era sin transacción; ahora es atómico e invalida el caché de vacantes.
- La ocupación sale de `dim_puestos` (`organigrama/conduccion.dim.ts`, nuevo), no de `cargos`/`ocupaciones`. Vacantes en laboratorio: 840 → 288.
- `esCargoDeConduccion` se movió a `organigrama.rango.ts`.

---

**Inventario del organigrama:** `SPRINT_31_MVP_DIC18_2026.md`, sección "Organigrama — inventario de hallazgos" (O-01 a O-27). Para Jorge: **O-12, O-17, O-18, O-23, O-24, O-25** y probar una carga real de Árbol. O-12 y O-21 se revisan contra el archivo del Árbol.

---

## 4. Lo que queda de Jorge

| Tema | Qué se necesita |
|---|---|
| **B-14** | Rotar la clave de Neon (está en el historial de git). Confirmar si ya se hizo. |
| **B-22 / D1** | 2.099 incidencias duplicadas en laboratorio (sesión `5f9c811a…`). Propuesta: actualizar la API y borrar solo las copias, con respaldo previo. Consulta de verificación en el doc del sprint. |
| **B-19 / D6** | `dim_actividad_hechos.codigo_cargo` guarda la carrera, no el código de cargo; `dim_cargos.estado` mezcla etiquetas y códigos. Ver producción antes de corregir. |
| **D7 / X-5** | Formato del código de cargo en transferencias (hoy `id_sial_rol`). |
| **D8 / X-6** | Los nodos creados a mano se pierden con el TRUNCATE de la carga del Árbol. |
| **D9 / X-7** | La validación POU (G-J2) solo aplica a transferencias, no al alta. |
| **D11** | `normalizarSituacionRevista` no convierte `_` en espacio (1.391 `retencion_de_cargo`). |
| **Transferencias** | Falta probar declarar → carga con el CUIL → "apareció en padrón" → confirmar. |
| **Árbol y POU** | Falta probar su carga (reemplazan tablas completas: coordinar antes). |

**Decisiones compartidas (Jorge + Agustín, D2 con Negocio):**
- **D2:** Pasar POU a POF, Eliminar, Modificar cargo POU y Editar Estructura **crean un cargo de más** al aprobar y no tocan el original. Definir la regla; mientras tanto, bloquearlas o no demostrarlas.
- **D3:** modelo de retenciones en `dim_*` (confirmar, renovar y Vencimientos siguen en legacy).
- **D10:** quién usa el laboratorio y cuándo.

---

## 5. Antes de desplegar a producción

- `prisma migrate status` contra producción: deben estar las migraciones `20261201` → `20261216` (sin `20261215000000_dim_incidencias_puesto` el listado de incidencias da 500). No aplicar nada sin confirmación.
- Clave de Neon rotada.
- Decidido el tema de las fechas (2.1) y revisado el estado de los datos en producción.
- Decidido qué se muestra y qué se bloquea en la demo (2.2 y D2).

---

## 6. Estado de las pruebas

- Frontend (2/12, tarde): `tsc` sin errores, 221 tests en verde.
- API (2/12, tarde): 1.653 en verde; queda en rojo `scripts/sync-cargos-msgc/limpieza.test.ts` (5 tests). La herramienta no conoce las tablas `dim_*` y **borra datos**: no ejecutarla. Falta decidir si se archiva.
- `padron.service.ts:4621` llama a `prisma.solicitudAlta`, modelo que ya no existe.
- Sin probar con escritura: "Descartar" e "Iniciar concurso" desde la pantalla de incidencias, y rechazar una carga.

---

## 7. Respuesta de Jorge (completar y subir)

La IA de Agustín lee esta sección al retomar. Completar con Jorge; no suponer respuestas.

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | ¿En qué bugs está trabajando? ¿Hay algo sin subir que pise la sección 3? | |
| 2 | ¿Se cargaron archivos en producción? ¿Cuáles y cuándo? | |
| 3 | Fechas: ¿recargar o reparar? | |
| 4 | Concursos el 18/12: ¿opción a, b o c? | |
| 5 | ¿Bloqueamos las cuatro operaciones de D2? | |
| 6 | ¿Se rotó la clave de Neon? | |
| 7 | ¿Se borran las copias de B-22? | |
| 8 | ¿Cuándo usa el laboratorio? ¿Podemos hacer pruebas con escritura y revertir? | |
| 9 | Diferencias encontradas entre este documento y el código | |
| 10 | Organigrama: ¿el Árbol más reciente incluye las 17 reparticiones de O-12? | |
| 11 | Organigrama: ¿de dónde sale el vínculo cargo ↔ CeSAC / unidad fija (O-17)? | |
| 12 | Organigrama: ¿está bien que la carga del Árbol pise el nombre de los efectores (O-23)? | |
