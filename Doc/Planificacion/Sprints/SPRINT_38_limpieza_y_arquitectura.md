# Sprint 38 — Limpieza y Arquitectura (deuda técnica acumulada)

> **Prioridad:** Último — ejecutar cuando todos los sprints anteriores estén completos
> **Regla de oro:** quitar algo de la UI es reversible (bajo riesgo). Dropear tablas, borrar
> datos o eliminar código legacy es destructivo e irreversible → solo en este sprint,
> con verificación previa y backup.
>
> **Última actualización:** 2026-10-13

---

## División de trabajo

### Jorge — Backend / BD / Python

| # | Tarea | Riesgo |
|---|---|---|
| L-J1 | **Dotaneitor — eliminar endpoints legacy muertos:** `/procesar`, `/cruzar`, y helpers `_cruzar_especialidades` de `services/dotaneitor/main.py`. El pipeline v2 usa solo `POST /procesar-padron`. | Bajo |
| L-J2 | **Dotaneitor — eliminar flujo viejo:** `DotacionAutomation.procesar()` (flujo viejo) de `Dotaneitor.py`. Usa `agrupador_df`/`unificador_df` que el v2 no usa. | Bajo |
| L-J3 | **Dotaneitor — eliminar consolidadores legacy:** `ConsolidadorEspecialidades` (variante BD legacy) de `especialidades.py`, `consolidacion_especialidades.py`, `especialidad_por_agrupador.py`. Solo los usaba `/cruzar`. | Bajo |
| L-J4 | **DROP tablas `ref_*` huérfanas** (5 tablas que ya no lee el pipeline vivo): `ref_agrupadores`, `ref_unificadores_puesto`, `ref_especialidades_cuil` (~49k filas), `ref_correcciones_especialidad`, `ref_especialidad_por_puesto`. **Prerequisito:** L-J1/J2/J3 completos + backup de las tablas. | **Alto — irreversible** |
| L-J5 | **Deprecar seeds obsoletos:** `services/dotaneitor/scripts/seed_referencias.py` y `scripts/migrar_ref_dotacion.py` — eliminar la parte que recarga las 3 tablas huérfanas (conservar la parte de `hospitales`). | Bajo |
| L-J6 | **`strict: true` en `apps/api/tsconfig.json`:** hoy está en `false`, pisando el `true` del raíz. Activarlo y corregir los errores que destape. Mejora la inferencia de tipos de Zod para campos requeridos. | Medio |
| L-J7 | **Seed puestos de conducción faltantes** (S22-12 Opción B): `Sub-Director (03)` CPH corregir a `tipo_puesto='conduccion'`. Insertar puestos de conducción familia Z (escalafones 83/85/87) que no existen en el catálogo. | Bajo |

### Agustín — Frontend

| # | Tarea | Riesgo |
|---|---|---|
| L-A1 | **`/configuracion/referencias` — corregir texto:** el subtítulo afirma que las 10 tablas "alimentan el cruce del Dotaneitor" — solo es cierto para 5. Corregir descripción. Mover las 5 tablas huérfanas a sección "Legacy" etiquetada (reversible, no se borran hasta L-J4). | Bajo |
| L-A2 | **Limpiar scripts temporales commiteados:** `scripts/fix_calc_import.ps1`, `scripts/fix_for_bracket.ps1`, `scripts/fix_remove_extra_bracket.ps1` — creados en sesión anterior para corregir `padron.service.ts`, ya no tienen utilidad. | Bajo |

---

## Orden de ejecución recomendado

```
L-A1 (UI reversible, puede hacerse ya)
  ↓
L-J1 → L-J2 → L-J3 (eliminar código muerto — prerequisito de L-J4)
  ↓
backup de las 5 tablas ref_* huérfanas
  ↓
L-J4 (DROP tablas — irreversible, solo con backup)
  ↓
L-J5 (deprecar seeds)
  ↓
L-J6 (strict: true — puede hacerse en cualquier momento, independiente)
L-J7 (seed puestos — puede hacerse en cualquier momento, independiente)
L-A2 (limpiar scripts — puede hacerse en cualquier momento)
```

---

## Criterio de éxito
- [ ] Cero referencias a endpoints legacy del Dotaneitor en el código activo
- [ ] Las 5 tablas `ref_*` huérfanas eliminadas de la BD (con backup previo)
- [ ] `pnpm --filter @srrhh/api build` en verde con `strict: true`
- [ ] `pnpm --filter @srrhh/web build` en verde
- [ ] La página `/configuracion/referencias` no miente sobre qué tablas usa el Dotaneitor
