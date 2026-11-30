# Sprint 34 — Tipo/Motivo de Concurso (Alta por Baja / Retención / Cobertura)

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado
> **Nota:** Este sprint fusiona `SPRINT_34_tipo_concurso.md` y `SPRINT_34_tipo_concurso_PLAN.md`
> (eran el mismo sprint — uno era el diseño y el otro el plan de implementación).
>
> **Objetivo:** Unificar el "tipo de concurso" en el enum `MotivoConcurso` con 3 valores,
> agregar Retención de Cargo como tercer tipo, propagarlo desde la baja al concurso,
> mostrarlo en el encabezado del concurso, y codificar los concursos de retención con sufijo `-R-`.

---

## Regla de negocio

Un concurso nace por uno de **3 motivos**:

1. **Alta por baja** (`alta_por_baja`): se dio de baja a la persona; se concursa el cargo vacante.
2. **Retención de cargo** (`retencion_de_cargo`): el titular retiene su cargo y se concursa un reemplazante. El código del cargo del concurso recibe `-R-` → `CPH-POF-017530` ⇒ `CPH-POF-R-017530`.
3. **Cobertura de dotación** (`cobertura_dotacion`): cargo vacante sin baja previa.

---

## Hallazgos de exploración (ya relevados)

- `motivoConcurso` vive SOLO en `model Concurso` (schema.prisma ~línea 751). NO en `ConcursoCph` ni `ConcursoCeetps`.
- Enum actual: `{ nuevo_cargo, alta_por_baja }`. Agregar `retencion_de_cargo`, `cobertura_dotacion`. Conservar `nuevo_cargo`.
- **Bug confirmado:** `createConcursoTx` NUNCA escribe `motivoConcurso` — lo lee solo para la notificación.
- El dropdown "Origen" de `NuevaBajaPage.tsx` hoy tiene `['Alta por Baja', 'Cobertura Dotación']` en `OPCIONES_ORIGEN` (`bajasHelpers.ts`).
- Los detalles CPH y CEETPS ya serializan `concurso.motivoConcurso` vía `include` — llega al frontend SIN cambios de backend.
- `prefijoRemplazante(prefijo, 'R')` ya existe en `shared/codigoCargo.ts` línea 234.

---

## División de trabajo

### Jorge — Backend (pasos 1–6)

| # | Tarea | Archivos |
|---|---|---|
| 1 | Extender enum `MotivoConcurso` en schema Prisma con `retencion_de_cargo` y `cobertura_dotacion` | `prisma/schema.prisma` |
| 2 | Crear migración manual idempotente `20261030000000_motivo_concurso_3_valores/migration.sql` con `ALTER TYPE ... ADD VALUE IF NOT EXISTS` para los 2 valores nuevos. Regenerar cliente Prisma. | `prisma/migrations/...` |
| 3 | Agregar `motivoConcurso: z.nativeEnum(MotivoConcurso).optional()` a `createBajaSchema` y `updateBajaBase` | `apps/api/src/modules/bajas/bajas.schema.ts` |
| 4 | Persistir `motivoConcurso` en `createConcursoTx` (bug raíz: hoy no se escribe). Propagar desde las 2 llamadas en `bajas.service.ts`. Actualizar `motivoLabel` a los 4 valores. | `apps/api/src/modules/concursos/concursos.service.ts` · `bajas/bajas.service.ts` |
| 5 | Codificación `-R-`: al crear concurso de `retencion_de_cargo`, recodificar `codigo` del cargo con `prefijoRemplazante()` + `siguienteCodigoCargo()` dentro de la misma tx. Guard: si ya tiene `-R-`, no volver a aplicar. | `apps/api/src/modules/concursos/concursos.service.ts` |
| 6 | Tests: `prefijoRemplazante('CPH-POF','R') === 'CPH-POF-R'` + test de recodificación `-R-` al crear concurso de retención | `apps/api/src/__tests__/codigoCargo.test.ts` · nuevo `concursos.retencion.test.ts` |
| 10 | Escribir SQL de backfill `backfill_tipo_concurso.sql` (NO ejecutar — lo corre Jorge en Neon): poblar `concursos.motivo_concurso` por inferencia + recodificar los 2 casos de retención (Duek/Rissi) | `apps/api/scripts/backfill_tipo_concurso.sql` |

**Backfill por inferencia (D3):**
- `retencion_de_cargo`: 2 concursos CPH (Duek `CPH-POF-017530`, Rissi `CPH-POF-017548`) — baja asociada con ocupación `situacion_revista` contiene "retencion"
- `alta_por_baja`: 581 CPH — tienen `baja_id` no nulo
- `cobertura_dotacion`: 648 CPH + 392 CEETPS — sin baja

### Agustín — Frontend (pasos 7–9)

| # | Tarea | Archivos |
|---|---|---|
| 7 | Agregar "Retención de Cargo" a `OPCIONES_ORIGEN` en `bajasHelpers.ts`. Nuevo helper `origenToMotivoConcurso()`. En `NuevaBajaPage.tsx`, incluir `motivoConcurso` en el body de la baja. | `apps/web/src/modules/cargos/lib/bajasHelpers.ts` · `NuevaBajaPage.tsx` |
| 8 | Badge de tipo en detalle CPH: en `ConcursoCphWizard.tsx`, agregar `motivoConcurso` al `useMemo` del concurso y renderizar badge en el header con el label del motivo. | `apps/web/src/modules/concursos-cph/pages/ConcursoCphWizard.tsx` |
| 9 | Badge de tipo en detalle CEETPS: en `ConcursoCeetpsDetail.tsx`, renderizar badge leyendo `concurso.concurso?.motivoConcurso`. Actualizar `ConcursosCeetpsPage.tsx` para cubrir los 3 valores nuevos. Factorizar `motivoConcursoLabel()` como helper compartido. | `apps/web/src/modules/concursos-ceetps/pages/ConcursoCeetpsDetail.tsx` · `ConcursosCeetpsPage.tsx` |

> Agustín puede arrancar con los pasos 7–9 en paralelo con Jorge desde el paso 3 en adelante,
> ya que el frontend solo necesita que el schema Zod acepte el campo (paso 3) y que el cliente
> Prisma esté regenerado (paso 2).

---

## Criterio de éxito
- [ ] `pnpm --filter @srrhh/api build` y `pnpm --filter @srrhh/api test` en verde
- [ ] `pnpm --filter @srrhh/web build` en verde
- [ ] Crear un concurso de retención genera código `-R-` correctamente
- [ ] El badge de motivo aparece en el detalle de CPH y CEETPS
- [ ] El dropdown de NuevaBajaPage tiene los 3 motivos
- [ ] Backfill SQL escrito y revisado (Jorge lo ejecuta en Neon por separado)
