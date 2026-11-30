# Sprint 36 — Guarda contra Padrón Parcial

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado
> **Objetivo:** Prevenir que un padrón PARCIAL (error de exportación del SIAL) se procese
> como completo y genere miles de falsas bajas (`validacion_vacante`).
>
> **Contexto:** Los snapshots 2026-10-11 (31.655 filas), -18 (4.899) y -25 (3.174) vinieron
> truncos y se procesaron como completos, generando ~2.279 falsas bajas. El único guard actual
> solo rechaza padrón vacío (0 filas).

---

## División de trabajo

### Jorge — Backend (toca `padron.service.ts`)

| # | Tarea | Archivos |
|---|---|---|
| G-J1 | Agregar `PADRON_RATIO_MINIMO` a `apps/api/src/config/env.ts` como `z.coerce.number().min(0).max(1).default(0.7)` | `apps/api/src/config/env.ts` |
| G-J2 | Migración Prisma: campo `ratioTamano Float?` y `advertenciaTamano Boolean @default(false)` en `PadronSnapshot` | `prisma/schema.prisma` |
| G-J3 | En `runPipeline` (~L1059 de `padron.service.ts`): calcular `ratio = totalNuevo / totalUltimoAprobado` vs último snapshot con `estado='aprobado'`. Si ratio < umbral, marcar el snapshot con `advertenciaTamano = true` y guardar `ratioTamano`. Primer padrón sin aprobado previo: no aplica. | `apps/api/src/modules/padron/padron.service.ts` |
| G-J4 | En `aprobarSnapshotService` (~L1666): si `advertenciaTamano = true` y NO viene flag `forzarAprobacion` → `AppError.conflict(...)` con mensaje claro (ratio, conteos, "posible padrón parcial"). | `apps/api/src/modules/padron/padron.service.ts` |
| G-J5 | En `POST /snapshots/:id/aprobar`: aceptar flag `forzarAprobacion: boolean` en el body. Auditar el override (usuario + timestamp + ratio). Requiere permiso `aprobar_padron` (ya requerido). | `apps/api/src/modules/padron/padron.routes.ts` |
| G-J6 | Tests: métrica de ratio pura (testeable como helper), test de bloqueo blando + override | `apps/api/src/modules/padron/padron.diff.helpers.ts` (o nuevo helper) |

### Agustín — Frontend

| # | Tarea | Archivos |
|---|---|---|
| G-A1 | `PadronDiffPage` — mostrar advertencia de padrón chico junto a la pestaña "Bajas" y al botón Aprobar cuando `advertenciaTamano = true` (ratio, conteos, mensaje "posible padrón parcial") | `apps/web/src/modules/padron/pages/PadronDiffPage.tsx` |
| G-A2 | Modal de confirmación de override: "Este padrón tiene X% del tamaño esperado. ¿Confirmar aprobación de todos modos?" — pasar `forzarAprobacion: true` al endpoint | `apps/web/src/modules/padron/pages/PadronDiffPage.tsx` · `hooks/usePadron.ts` |

> Agustín puede arrancar G-A1 y G-A2 en paralelo con Jorge desde G-J3 en adelante,
> usando el campo `advertenciaTamano` del snapshot que ya devuelve el endpoint de estado.

---

## Recuperación de las ~2.279 falsas bajas existentes

**Automática** al aprobar el próximo padrón COMPLETO: la lógica de reaparición (paso 4 de `aprobarSnapshotService`) los vuelve a `vigente` automáticamente. No requiere código adicional.

**Opcional (red de seguridad):** script acotado a los cargos que pasaron a `validacion_vacante` en los snapshots parciales (2026-10-11/-18/-25). Validar con RRHH antes de ejecutar. Fuera del alcance del código de la guarda.

---

## Criterio de éxito
- [ ] Aprobar un snapshot con ratio < 0.70 sin override → bloquea con mensaje claro
- [ ] Aprobar con `forzarAprobacion: true` → aprueba y queda auditado
- [ ] Primer padrón (sin aprobado previo) → no aplica la guarda
- [ ] `pnpm --filter @srrhh/api build` y `pnpm --filter @srrhh/web build` en verde
- [ ] Tests de la métrica de ratio pasan
