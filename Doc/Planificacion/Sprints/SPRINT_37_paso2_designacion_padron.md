# Sprint 37 — Paso 2: Designación, Candidato y Cierre Automático por Padrón

> **Prioridad:** Post-MVP (después del 18 dic)
> **Prerequisito:** Sprint 34 (tipo concurso) completado — el fix del calc (sección A) es prerequisito de la sección C.
> **Objetivo:** Cerrar el circuito de concursos CPH: elegir candidato (3 vías), vincular sin ocupar
> (`n-designado`), y cierre automático a `o-alta sial` + cargo ocupado cuando el padrón trae a la persona.

---

## Reglas de negocio (confirmadas con Jorge)

1. El padrón semanal es la nómina legal. Un designado NO ocupa el cargo hasta que aparece en el padrón por su `id_sial_rol`.
2. Elegir candidato tiene 3 vías: (i) orden de mérito / inscripto reservado, (ii) buscar persona en BD, (iii) carga manual por referencia (CUIL + nombre, sin crear Persona).
3. Vincular designado NO ocupa el cargo. El cargo pasa a `vigente/sub_estado='ocupado'` solo cuando el padrón valida.
4. Si el operador conoce el `id_sial`, lo tipea → match directo. Si no, match automático por CUIL.

---

## División de trabajo

### Jorge — Backend (toca `padron.service.ts` y `concursos-cph`)

| # | Tarea | Archivos |
|---|---|---|
| D-J1 | **Fix calc `o-alta sial`:** cambiar el disparo de `o-alta sial` de `cargoSial` a `validado`. Agregar `validado` y `validadoIdSialRol` a `ConcursoCphCalcInput` y a `toCalcInput`. Actualizar tests del calc. | `apps/api/src/modules/concursos-cph/concursosCph.calc.ts` · `concursos-cph.service.ts` · tests |
| D-J2 | **Ampliar endpoint de asignar designado:** soportar las 3 vías (OM/inscripto existente, búsqueda en BD, carga manual por referencia). Carga manual: guardar CUIL + nombre como referencia en `ConcursoCph`, NO crear Persona. Campo `id_sial` opcional. | `apps/api/src/modules/concursos-cph/concursos-cph.service.ts` · `concursos-cph.routes.ts` |
| D-J3 | **Paso 2 — cierre automático por padrón:** en `aprobarSnapshotService`, resolver `vincularConcursoId` automáticamente por CUIL del designado (match CUIL + carrera + especialidad). Al ocupar: `cargo.estado='vigente'` + `cargo.sub_estado='ocupado'` + `estadoDesde`. Cerrar concurso: `validado=true`, `validadoAt`, `validadoIdSialRol`, recalcular estado → `o-alta sial`. | `apps/api/src/modules/padron/padron.service.ts` |
| D-J4 | **Reconciliar ocupación MANUAL:** si el cargo ya tiene una `Ocupacion` con `idSialRol LIKE 'MANUAL-{cargoId8}-%'` para la persona, ACTUALIZAR su `idSialRol` al real del padrón en vez de crear otra (evita violar UNIQUE). | `apps/api/src/modules/padron/padron.service.ts` |
| D-J5 | Tests: `concursosCph.calc.test.ts` actualizado + test del enganche automático concurso↔padrón (match por CUIL → ocupa el cargo del concurso, no crea duplicado) | `apps/api/src/__tests__/` |

### Agustín — Frontend

| # | Tarea | Archivos |
|---|---|---|
| D-A1 | **Modal "Elegir candidato" con 3 vías:** ampliar el modal de designación del wizard CPH para ofrecer: (i) OM/inscriptos (existente), (ii) búsqueda en BD de personas (debounce 300ms), (iii) carga manual por referencia (CUIL + apellido/nombre). Mostrar si el CUIL matchea una persona en BD. Campo `id_sial` opcional. | `apps/web/src/modules/concursos-cph/pages/ConcursoCphWizard.tsx` |
| D-A2 | Al confirmar: vincular (persona_designada_id si existe en BD, o referencia si es manual), dejar en `n-designado`, SIN ocupar. Mostrar estado "Designado — pendiente de padrón". | `apps/web/src/modules/concursos-cph/pages/ConcursoCphWizard.tsx` |

> Agustín puede arrancar D-A1 y D-A2 en paralelo con Jorge desde D-J2 en adelante.
> D-J1 (fix del calc) es prerequisito de D-J3 pero NO bloquea el frontend.

---

## Riesgo principal

Hoy el camino masivo del padrón, ante un designado nuevo, crea un cargo por `id_sial` en paralelo al cargo del concurso → DUPLICADO. D-J3 y D-J4 cierran este bug. Es el corazón del Paso 2.

---

## Criterio de éxito
- [ ] `concursosCph.calc.test.ts` actualizado y en verde
- [ ] `padron.diff.test.ts` y afines siguen pasando
- [ ] El modal de designación ofrece las 3 vías
- [ ] El padrón cierra automáticamente el concurso cuando trae al designado (sin crear cargo duplicado)
- [ ] `pnpm --filter @srrhh/api build` y `pnpm --filter @srrhh/web build` en verde
