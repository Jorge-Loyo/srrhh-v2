# Sprint 33 — Expansión de Incidencias (monitoreo ciclo de vida del cargo)

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado (el Sprint 31 ya cubre las incidencias básicas del MVP; este sprint las expande con histórico denso y pestañas nuevas)
> **Estado:** F1 ✅ completada (commit `8e19ad9`). F2–F6 pendientes.
>
> **Objetivo:** Convertir Incidencias en el monitor completo del ciclo de vida del cargo.
> Cada carga de baja SIAL + padrón semanal genera incidencias por tipo de cambio.

---

## Decisiones de negocio (Jorge — fuente de verdad)

- **Universo gestionable:** códigos `37`, `22`, `23`, `85`, `87` completos + código `83` SOLO puestos Anexo II por literal. Código `60` fuera. Residencias (24) y Docentes (07) fuera.
- **Orden de carga:** PRIMERO bajas SIAL, DESPUÉS padrón.
- **Histórico denso:** cada aprobación guarda el estado de TODA la dotación gestionable viva (~49k filas/semana).
- **Incidencias NO lleva permisos por pestaña** — quien tiene `incidencias/ver` ve todo.

---

## División de trabajo

| Fase | Responsable | Toca pipeline padrón |
|---|---|---|
| F1 — Filtro gestionable | ✅ Jorge (completa) | No |
| F2 — Histórico denso | **Jorge** | **Sí — alto riesgo** |
| F3 — Paso 12 + persistencia | **Jorge** | **Sí — alto riesgo** |
| F4 — Pestañas nuevas | **Agustín** | No |
| F5 — `estado_persona` → `situacion_revista` | **Jorge + Agustín** | Parcial |
| F6 — Reemplazar `/bajas/validacion` | **Agustín** | No |

> F2 y F3 tocan `aprobarSnapshotService` en `padron.service.ts` — el archivo más crítico del sistema.
> Agustín NO toca ese archivo. Jorge hace F2 y F3 primero; Agustín puede trabajar F4 en paralelo
> una vez que tenga los contratos de los endpoints nuevos.

---

## F1 — Filtro gestionable (Jorge) ✅ COMPLETADA

Helper/CTE con definición definitiva aplicado a las 2 pestañas existentes.
Commit `8e19ad9`, mergeada a `jorge`, validada en Neon: **42.868 gestionables**.
(Código 83: 1.529 Anexo II dentro / 5.328 fuera)

---

## F2 — Histórico denso (Jorge)

**Cambio:** el paso 7 de `aprobarSnapshotService` pasa de guardar solo los diffs de la semana
a guardar el estado de TODA la dotación gestionable viva por snapshot.

- [ ] Migración Prisma: índices en `padron_historico` para soportar el volumen (~49k filas/semana)
- [ ] Modificar paso 7 de `aprobarSnapshotService` en `padron.service.ts`
- [ ] Verificar idempotencia ante reaprobación del mismo snapshot
- [ ] Test: el histórico denso se genera correctamente con datos reales

**Archivos:** `apps/api/src/modules/padron/padron.service.ts` · `prisma/schema.prisma`

---

## F3 — Paso 12 + persistencia de incidencias (Jorge)

**Cambio:** agregar un paso 12 en `aprobarSnapshotService` que compara el estado anterior
vs nuevo de cada cargo gestionable y genera/persiste incidencias por tipo.

- [ ] Definir estructura de persistencia (tabla nueva o cálculo on-demand — decidir con Jorge)
- [ ] Implementar comparación anterior/nuevo usando el histórico denso de F2
- [ ] Ampliar `obtenerHechosCandidatos()` con: situación de revista anterior/nueva, puesto anterior/nuevo, CUIL anterior, señal de reaparición
- [ ] Idempotencia ante reaprobación del mismo snapshot
- [ ] Tests: `padron.diff.test.ts` y afines siguen pasando

**Archivos:** `apps/api/src/modules/padron/padron.service.ts` · `apps/api/src/modules/incidencias/`

---

## F4 — Pestañas nuevas (Agustín)

**Puede arrancar en paralelo con F3 una vez que Jorge defina los contratos de los endpoints.**

Las 2 pestañas existentes (SIAL sin cargo, Baja sin concurso) ya usan el patrón
`HECHOS (SQL) → clasificación pura → ítem`. Agregar pestaña = objeto en `incidencias.tipos.ts`
+ entrada en `TABS_INCIDENCIAS` del web.

| Pestaña | Estado | Qué detecta |
|---|---|---|
| SIAL sin cargo | ✅ existe | — |
| Baja sin concurso | ✅ existe | — |
| Cayó del padrón | 🆕 **Agustín** | Estaba el período anterior, ya no está, sin baja SIAL |
| Cambió situación de revista | 🆕 **Agustín** | activo/comisión/retención cambió — retención = elegible reemplazante |
| Cambios del puesto | 🆕 **Agustín** | Cambió puesto/especialidad (gobernado por SIAL) |
| Otras incidencias | 🆕 **Agustín** | Nueva baja detectada, cambió persona (CUIL distinto), reapareció |
| Validación | ✅ existe | — |

- [ ] `incidencias.tipos.ts` — agregar los 4 tipos nuevos
- [ ] `TABS_INCIDENCIAS` en web — agregar las 4 pestañas nuevas
- [ ] Componentes de tabla para cada pestaña nueva
- [ ] Sin permisos `tab:*` (quien tiene `incidencias/ver` ve todo)

**Archivos:** `apps/api/src/modules/incidencias/incidencias.tipos.ts` · `apps/web/src/modules/incidencias/`

---

## F5 — `estado_persona` → `situacion_revista` (Jorge + Agustín)

**Prerequisito:** investigar todos los usos de `estado_persona` antes de reemplazar.
Hay 151 filas con `estado_persona = 'Bloqueado'` que no existen en `situacion_revista` — no perder ese significado.

- [ ] **Jorge:** listar todos los call sites de `estado_persona` en el backend, decidir qué pasa con `Bloqueado`
- [ ] **Jorge:** reemplazar en backend donde sea seguro
- [ ] **Agustín:** reemplazar en frontend donde sea seguro
- [ ] Verificar que los bloqueados siguen siendo detectables

---

## F6 — Reemplazar `/bajas/validacion` (Agustín)

- [ ] Jubilar `ValidacionBajasPage` de la navegación (redirect a `/incidencias`)
- [ ] Conservar los helpers que usa el pipeline: `particionarValidacionPorIdSial` (NO eliminar)
- [ ] Actualizar menú lateral

**Archivos:** `apps/web/src/app/router.tsx` · `apps/web/src/shared/components/layout/AppShell.tsx`

---

## Criterio de éxito del sprint completo
- [ ] El histórico denso se genera correctamente en cada aprobación de padrón
- [ ] Las 7 pestañas de incidencias muestran datos reales
- [ ] `/bajas/validacion` redirige a `/incidencias`
- [ ] `pnpm --filter @srrhh/api build` y `pnpm --filter @srrhh/web build` en verde
