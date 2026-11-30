# Sprint 35 — Vinculación Baja ↔ Concurso (quién se fue de baja)

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 31 completado
> **Objetivo:** Que todo concurso CPH con expediente de baja cargado (`ee_baja`) tenga
> identificada la persona que se fue. El fix de visualización ya está en producción
> (commit `90bbb7d`); este sprint crea/vincula las `Baja` con `persona_id`.

---

## Contexto

- **725 concursos CPH** tienen `ee_baja` (texto) pero `concursos.baja_id = NULL`.
- El wizard ya muestra la persona cuando existe `concurso.baja.persona` — solo falta crear la `Baja` y vincularla.
- El CSV de Alexis (`CONTABILIZACION CARGOS`) resuelve **549 de 725** (76%) con CUIL.
- Los **176 restantes** no tienen fuente automática — se reportan para carga manual por RRHH.

---

## División de trabajo

Este sprint es **casi 100% Jorge** (backfill de datos + backend).
Agustín solo verifica visualmente el resultado en el wizard.

### Jorge — Backend + Backfill

| # | Tarea | Tipo |
|---|---|---|
| V-J1 | Script Python que lee el CSV, normaliza `ee_baja` a `EX-AÑO-NÚMERO`, arma el mapa `ee_baja → CUIL`, y genera un `.sql` idempotente con los INSERT/UPDATE | Script |
| V-J2 | Dry-run del SQL (BEGIN … ROLLBACK): reportar bajas a crear, personas a crear, concursos a vincular, CUILs inválidos descartados, 176 sin resolver | Verificación |
| V-J3 | Ejecutar el backfill en Neon con COMMIT una vez validado el dry-run | Datos |
| V-J4 | Verificación post-backfill: `concursos con ee_baja sin baja_id` debe bajar de 725 a ~176 | Verificación |
| V-J5 | Generar listado de los 176 sin dato automático (cargo + ee_baja) para que RRHH complete el CUIL | Reporte |

**Estrategia del backfill (orden):**
1. Crear 157 personas históricas faltantes — upsert por `cuil` (@unique), `activo = false`
2. Crear 549 bajas con insert DIRECTO (NO `createBajaService`): `generaConcurso = false`, `estado = 'confirmada'`, `tipificadorOrigen = 'Backfill vinculacion 725'`
3. Vincular `UPDATE concursos SET baja_id = <nuevaBaja> WHERE id = <concursoId>`
4. (Opcional) enriquecer motivo/fecha desde `baja_sial_registros` por CUIL

**Guardas críticas:**
- NO tocar `cargo.estado` ni recrear concursos (ya tienen el suyo)
- Descartar CUILs sin verificador válido
- Dedupe por `(cargoId, eeBaja normalizado)` — idempotente ante re-ejecución

**Archivos:** `apps/api/scripts/backfill_vinculacion_baja_concurso.sql` (nuevo)

### Agustín — Verificación visual

| # | Tarea |
|---|---|
| V-A1 | Abrir 3–5 concursos vinculados en el wizard → confirmar que el header muestra la persona de la baja con CUIL |
| V-A2 | Confirmar que los 176 sin vincular muestran "—" en el header (no error) |

---

## Criterio de éxito
- [ ] `concursos con ee_baja sin baja_id` baja de 725 a ~176
- [ ] El wizard muestra la persona de la baja en los 549 concursos vinculados
- [ ] `pnpm --filter @srrhh/api test` en verde (vitest bajas)
- [ ] Listado de 176 sin resolver entregado a RRHH
