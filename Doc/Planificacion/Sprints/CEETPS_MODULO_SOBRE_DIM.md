# Módulo Concursos CEETPS sobre `dim_*`

**Inicio:** 11/12/2026. **Responsable del módulo:** Agustín (con Claude).
**Objetivo:** que el módulo Concursos CEETPS siga funcionando igual que como quedó al cierre del Sprint 27 (commit `399b8c79`, 27/11), con las mismas pantallas, la misma lógica y todas sus funciones, pero leyendo y escribiendo en `dim_*` en lugar de las tablas viejas.

Este documento registra **qué se hace y por qué**, para poder corregirlo después.

---

## 1. Qué pasó (contexto)

| Fecha | Commit | Autor | Qué cambió |
|---|---|---|---|
| 27/11 | `399b8c79` | Agustín | Sprint 27: wizard CEETPS completo (jurado manual, pasos de la etapa 3, etapas 4 y 5) sobre `concursos_ceetps`, `inscriptos_ceetps`, `miembros_jurado_ceetps`, `designaciones_historial_ceetps`. Ver `SPRINT_27_ceetps_jurado_pasos_designacion.md`. |
| 30/11 | `bfa25093` | Jorge | Reestructuración de la base a `dim_*` (FASE 5). Los concursos pasan a `dim_concurso` + `dim_concurso_ceetps`; en laboratorio las tablas viejas quedan vacías. |
| 04/12 | `480d583b` | Jorge | `/concursos/ceetps/:id/wizard` abre el wizard `dim` compartido con CPH. Para CEETPS solo edita la etapa 1; las etapas 2 a 5 se muestran en solo lectura ("se editan desde la carga semanal / Actualizadores", lo que no es cierto: el Actualizador CEETPS solo carga datos de la etapa 1 y el sub-estado). |
| 09–11/12 | `642d98e5`, `01c26f60` | Jorge | El listado de Concursos CEETPS lee `dim_concurso`; la caratulación (etapa 1) queda en Gestión de Cargos. |

Resultado: el wizard del Sprint 27 quedó en el código sin ruta y sin datos, y **hoy nadie puede cargar las etapas 2 a 5 de un concurso CEETPS**.

## 2. Enfoque

Se conservan **las pantallas del Sprint 27** (`ConcursoCeetpsWizard` y sus componentes) y **el contrato de su API** (`/api/v1/concursos-ceetps`, mismas rutas y misma forma de respuesta). Lo que cambia es **por dentro de la API**: los servicios leen y escriben `dim_*`.

Por qué: es la forma de garantizar que el módulo se comporte igual. Si se reescribieran las pantallas sobre la API `dim-concursos-ceetps` de Jorge, la lógica sería otra (por ejemplo, su jurado e inscriptos no tienen cantidades, pasos ni reclamos).

## 3. Base de datos

Migración `20261227000000_dim_ceetps_modulo_sprint27` (solo agrega; no borra, no renombra, no modifica datos):

- `dim_concurso_ceetps`: 20 columnas (designado por referencia, pasos de la etapa 5, reserva INSAL, cantidades del jurado, puntajes mínimos, cronograma).
- `dim_inscripto_ceetps`: 9 columnas (documentación, admisibilidad, reclamos, puntajes de CV y entrevista). La nota del examen usa la columna `nota` existente.
- `dim_miembro_jurado_ceetps`: 2 columnas (hospital y puesto).
- Tabla nueva `dim_designacion_historial_ceetps` (historial de "no apto").

Diferencia con las tablas viejas: el jurado no tiene la restricción única (concurso, persona) en la base; la controla la API. Por qué: no agregar restricciones sobre datos `dim` que no conocemos.

Estado: escrita y validada contra el esquema de Prisma. **Aplicar en laboratorio solo con OK de Agustín y aviso a Jorge.**

## 4. Decisiones (aprobadas por Agustín el 11/12)

### D1. Estado, sub-estado y etapa
- **Qué:** al guardar, el estado se calcula con la regla de `dim` (`calcDimConcursoCeetps`) y se guarda en `dim_concurso.estado` y `dim_concurso_ceetps.sub_estado`. Al leer, la API traduce al vocabulario del Sprint 27 (`sin_autorizar` / `autorizado` / `en_proceso` / `finalizado` / `desierto` y `EXP_CARATULADO`, `DISPO_LLAMADO`, `IFACS`, `INSAL`, `TAD`, `DISPO_DESIGNACION`) con la regla original `calcEstadoCeetps`.
- **La etapa (`dim_concurso.etapa`) no se escribe**, igual que el PATCH `dim` de Jorge: la deja el Actualizador y el detalle la completa con la del sub-estado. Si hiciera falta que el listado muestre la etapa al instante, habría que acordarlo con Jorge.
- **Traducción al leer:** `k-desierto` → `desierto`; `finalizado` y `suspendido` → `finalizado` (el wizard del Sprint 27 no tenía "suspendido" y así lo muestra en solo lectura); lo demás con `calcEstadoCeetps`, tomando como autorizado todo concurso que en `dim` ya pasó de `no_iniciado`. Un cargo nuevo que sigue `no_iniciado` cuenta como "sin solicitar" (queda `sin_autorizar`), como en el Sprint 27.
- **Por qué:** el listado, el kanban, el Actualizador y la etapa 1 de Jorge leen esos campos con el vocabulario `dim`. Guardar el del Sprint 27 los rompería. Traducir al leer deja el wizard igual que antes.
- **Para que la regla `dim` vea el avance de la etapa 3**, las fechas del cronograma se copian a sus columnas `dim` equivalentes (inscripción desde/hasta, examen, comunicación del orden de mérito).

### D2. "Confirmar designación"
- **Qué:** el concurso queda finalizado con su designado (`sub_estado` `i-designado`), igual que la designación `dim` de CPH. **No** se crea ocupación ni se toca el cargo.
- **Por qué:** en `dim` las ocupaciones salen solo de la carga semanal. Es la misma idea del "asignar designado" del Sprint 27: el cargo pasa a ocupado cuando la persona aparece en el padrón.
- **Controles que se mantienen:** 409 si el concurso ya está finalizado o desierto, 404 si la persona no está en `dim_personas`, 409 si el cargo ya tiene una actividad abierta en `dim_actividad_hechos`.
- **Fecha de inicio:** el formulario la sigue pidiendo y ahora se guarda en `dim_concurso_ceetps.designado_fecha_desde` (migración `20261228000000_dim_ceetps_designado_fecha_desde`, una columna). Es informativa: la ocupación sale de la carga semanal con las fechas del padrón. Se muestra como "desde dd/mm/aaaa" en la tarjeta del designado de la etapa 5. Se borra al asignar otro designado o marcar "no apto".

### D3. Personas (jurado y designado)
- **Qué:** las personas se identifican por **CUIL** en `dim_personas` (el buscador `/personas` ya devuelve el CUIL como id). "Cargo vigente ocupado" se comprueba con una actividad abierta en `dim_actividad_hechos` sobre un cargo `Vigente` de `dim_cargos` (el mismo criterio que ya usa `/personas?conCargoVigente=true`). El jurado guarda CUIL, nombre, hospital y puesto; `persona_id` queda vacío. El designado se guarda en `designado_ref_cuil` / `designado_ref_nombre`; `persona_designada_id` (que apunta a la tabla vieja `personas`) solo se completa si existe esa persona en la tabla vieja, como hacía el Sprint 27.
- **Por qué:** `/personas` ya pasó a `dim_personas`; las columnas `persona_id` apuntan a la tabla vieja `personas`.

### D4. Corregir tipo (CEETPS ↔ CPH)
- **Qué:** **no aplica en este módulo.** `POST /:id/corregir-tipo` responde 409 y explica que el tipo se corrige en la etapa 1, desde Gestión de Cargos, cambiando la carrera.
- **Por qué:** la función del Sprint 27 solo valía para cargos nuevos todavía **sin autorizar**, o sea, en la etapa 1. En `dim`, el cambio de tipo ya está resuelto dentro de la etapa 1 de Gestión de Cargos (`cambiarTipoConcursoTx`, de Jorge, al elegir otra carrera). El módulo trabaja desde la etapa 2, donde esa función ya no se puede usar (el mensaje del Sprint 27 era "El concurso ya fue autorizado: el tipo ya no se puede corregir"). El control del wizard solo se mostraba en la etapa 1, que ahora no se ve.
- Cerrado el 11/12. Nota: `POST /concursos-cph/:id/corregir-tipo` (CPH → CEETPS) sigue usando las tablas viejas; es del módulo CPH.

### D5. Etapa 1 y autorización de cargo nuevo
- **Qué:** el módulo trabaja desde la etapa 2. Las escrituras (PATCH, jurado, inscriptos, designación, no apto) responden 409 si el concurso sigue en la etapa 1 (`estaEnEtapa1` de Jorge). El PATCH acepta los campos de la etapa 1 (expediente, IF, fecha de caratulación, tipificador, puesto solicitado, cambio de especialidad) **solo si no cambian** —el wizard reenvía todo el formulario— y los ignora; si cambian, responde 400 "se modifican desde Gestión de Cargos".
- El GET devuelve `autorizacionPendiente` y `ultimaAutorizacionRechazada` en `null` y `correccionesTipo` vacío: esas pantallas del wizard quedan sin datos.
- Se sacó del módulo la solicitud y autoaprobación de la autorización SGRASV del cargo nuevo. Lo de aprobar/rechazar en `autorizaciones.service` (tablas viejas) no se tocó.
- **Por qué:** la caratulación y la autorización del cargo nuevo ahora son de la etapa 1 `dim` en Gestión de Cargos (Jorge). Así no hay dos caminos para lo mismo.

### D6. División 1 → 2 (concursos hermanos)
- **Qué:** si el concurso tiene `concurso_principal_id`, el jurado, sus cantidades, los inscriptos y los puntajes mínimos se leen y escriben en el **concurso principal**. Lo demás (fechas, etapas 4 y 5, designación) es de cada concurso.
- **Por qué:** es como lo resolvió Jorge en `dim`: los hermanos comparten jurado, inscriptos y orden de mérito.

### Listado `/api/v1/concursos-ceetps`
- En el front la lista de Concursos CEETPS es la bandeja `dim` (Jorge). Este endpoint queda por compatibilidad: filtra por estado del módulo (traducido a `dim`) y por búsqueda (cargo, expediente, efector, observaciones). `hospitalId` y `escalafonId` eran ids de las tablas viejas: se ignoran.
- Como en el Sprint 27, no muestra los cargos nuevos sin autorizar (`motivo_origen = nuevo_cargo` y `estado = no_iniciado`).

### Etapa en la que abre el wizard (resuelto el 11/12)
- El wizard siempre abre en la primera etapa visible (ya era así en el Sprint 27, porque la etapa se elige antes de que el concurso termine de cargar). Un concurso que llega de Gestión de Cargos no tiene datos de las etapas 3 a 5 y abre en la etapa 2.
- Los que vinieron de la carga inicial (unos 500 en laboratorio) traen datos de etapas más avanzadas pero no el tipo de gestión ni el jurado, así que la etapa 2 seguiría "en curso". Ahora, al abrir un concurso por primera vez, se va a **la etapa más avanzada que ya tiene datos** (`lib/etapaInicial.ts`): etapa 5 si hay datos de designación, etapa 4 si hay IFACS, INSAL o candidato reservado, etapa 3 si hay fechas en el cronograma, y si no, etapa 2.
- No cambia qué etapa se considera completa (esa regla sigue siendo la del Sprint 27); solo dónde se abre. Probado en laboratorio (solo lectura).

### Pantallas de autorización y correcciones (revisado el 11/12: no requieren cambios)
- `autorizacionPendiente`, `ultimaAutorizacionRechazada` y `correccionesTipo` vienen vacíos, y el wizard dibuja esos bloques solo cuando hay una autorización pendiente o rechazada, algo que existe solo en la etapa 1. Con el módulo desde la etapa 2, no se ve nada vacío. Queda una consulta de lectura a `/autorizaciones` sin efecto.

### Enganche con el padrón (hecho)
En el Sprint 27, al aprobar el padrón se buscaba al designado por CUIL y el cargo pasaba a ocupado. En `dim` eso lo hace la carga semanal: `carga-semanal/procesadores/designadoOcupaCargo.ts` (Jorge y Agustín, 14/12) cubre CPH y CEETPS, y lo llama `cargos-salud.ts`. Al finalizar el concurso por esta vía, desde el 15/12 también deja `dim_concurso_ceetps.sub_estado = 'i-designado'` (antes quedaba el valor anterior; commit `5453abe7`).

## 5. Coordinación con Jorge

- La API `dim-concursos-ceetps` de Jorge también escribe jurado e inscriptos en las mismas tablas, con otra lógica. La pantalla de Concursos CEETPS va a usar la API del módulo (`/api/v1/concursos-ceetps`). Hay que acordar que no se usen las dos para el mismo concurso.
- La migración toca tablas `dim` que él mantiene.
- El enganche del designado CEETPS con la carga semanal.

## 6. Avance

- [x] Migración y esquema de Prisma (sin aplicar).
- [x] Servicios de la API sobre `dim` (concurso, jurado, inscriptos con importación, designación, no apto, historial), con pruebas (11/12). Pruebas del módulo: 135 pasan. Suite completa de la API: solo fallan las 5 ya conocidas de `scripts/sync-cargos-msgc/limpieza.test.ts`.
  - Pruebas portadas a `dim` sin cambiar lo que comprueban: jurado, inscriptos, no apto, etapa 5, asignar designado (ahora con CUIL).
  - Pruebas reemplazadas: las de autorización de cargo nuevo dentro del módulo (patch/get/designar) pasan a pruebas de D5 en `concursos-ceetps-dim.unit.test.ts`; las de GET (documento de origen) y del listado CEETPS también se movieron ahí.
- [x] Rutas del front (11/12): `/concursos/ceetps/:id/wizard` y `/etapas` abren el wizard del Sprint 27 (`ConcursoCeetpsWizard desdeEtapa={2}`). La caratulación sigue en Gestión de Cargos con el wizard `dim` de Jorge (`/cargos/concurso/:tipo/:id`). Pruebas del front: 304 pasan.
- [x] Migración aplicada en laboratorio (11/12, con OK de Agustín). Sin cambios de datos.
- [x] Opcionales resueltos (11/12): corregir tipo (no aplica, D4), etapa en la que abre, fecha de inicio de la designación, pantallas de autorización (sin cambios). Datos de prueba: no se cargó nada en laboratorio, no hay nada que limpiar.
- [x] Migración `20261228000000_dim_ceetps_designado_fecha_desde` aplicada en laboratorio (2026-12-11). Pendiente en producción cuando Jorge avise.
- [x] Prueba en el navegador, solo lectura (11/12): 7 concursos en distintas situaciones, listado y "Ver"; sin errores y la base sin diferencias.
- [x] Prueba en el navegador con escritura (11/12, con OK de Agustín; foto de las 111 tablas y de las filas de los concursos, reversión verificada con 0 diferencias):
  - `SGAII-01778` (etapa 3): lugares del jurado; alta de titular y suplente por CUIL (con hospital y puesto); quitar y volver a asignar; tipo de gestión; "Guardar y continuar" reenviando los datos de la etapa 1 sin cambios (D5, sin error); cronograma (inscripción y examen); alta de inscripto, documentación, admisión, presentación y nota del examen, reclamo bloqueado para quien aprobó, baja del inscripto. El sub-estado `dim` pasó de `b-dispo llamado` a `c-examen publicado` al cargar la fecha del examen (D1).
  - `SGAII-01773` (etapa 5): "No apto" del designado que venía de la carga: guarda el historial, limpia la etapa 5, vuelve a la etapa 4 (`e-ifacs`) y muestra "Candidatos anteriores que no fueron aptos (1)".
  - Solo se escribió en `dim_concurso_ceetps`, `dim_miembro_jurado_ceetps`, `dim_inscripto_ceetps` y `dim_designacion_historial_ceetps`.
  - Detalle menor (igual que en el Sprint 27, no es del pase a `dim`): el aviso "Falta para avanzar a la etapa 3" queda en pantalla después de completar lo que faltaba, porque se calcula al tocar "Guardar y continuar" y ese botón desaparece cuando la etapa se completa. Se va al recargar o cambiar de etapa.
- [x] Revisión del 15/12 (con Claude). Pruebas del módulo: API 138 y web 55 (filtro "ceetps"), front completo 319. Enganche con el padrón verificado en el código. Revisión en el navegador contra laboratorio, solo lectura.
  - **Arreglado en el wizard** (commit `0deee1b0`): un concurso finalizado se ve de solo lectura con el aviso "Concurso finalizado" (la API ya respondía 409 a las escrituras); sin el cartel "Completar documentación" en finalizados; panel de sub-estados de CEETPS sin "Sorteo de jurado" ni "ITE"; finalizado sin designado se ve "Finalizado" y no "N — Designado".
  - **Datos en laboratorio:** `SGAII-01773` y `SGAII-01774` pasaron de `h-dispo designacion` a `i-designado` (15/12, con OK, `UPDATE` acotado a 2 ids; foto previa guardada).
  - **Límites conocidos, sin resolver:** el mensaje "A la espera del padrón" de la etapa 5 se ve aunque el cargo ya esté ocupado (el wizard no lo puede saber); el encabezado muestra "📋 CPH" en concursos CEETPS (sin verificar si es dato real); las insignias de etapa dicen "En curso" aunque el concurso esté finalizado.
- [ ] Aviso a Jorge (ver punto siguiente).

### Para avisar a Jorge
1. **Migraciones en producción:** `20261227000000_dim_ceetps_modulo_sprint27` y `20261228000000_dim_ceetps_designado_fecha_desde` están aplicadas solo en laboratorio. Falta producción cuando él lo confirme.
2. **Dos APIs sobre las mismas tablas:** `/api/v1/concursos-ceetps` (este módulo) y `/api/v1/dim-concursos-ceetps` (suya) escriben jurado e inscriptos con lógicas distintas. Hay que acordar que no se usen las dos para el mismo concurso.
3. **155 concursos CEETPS finalizados por scripts** (en laboratorio) con el sub-estado anterior a la finalización: 62 `vacante a validar`, 41 `a-caratulado`, 35 `g-expediente desig`, 17 `no iniciado` (de 161 finalizados: 4 con `i-designado` y resolución están bien, y 2 se corrigieron el 15/12). Son concursos cuyo cargo ya estaba ocupado y no tienen designado ni resolución. La bandeja los muestra como "Finalizado" con paso "A — Caratulado". Hay que decidir qué sub-estado corresponde (decisión de negocio) y no se corrigió.
4. **`SGAII-01774` (laboratorio):** el designado y la persona de la baja tienen el mismo CUIL (20309156138). Es dato, conviene confirmarlo.
5. **Entorno de laboratorio:** `POST /api/v1/auth/refresh` responde 404 (recargar la página cierra la sesión); el detalle de un concurso tardó 6,9 s contra Neon y hubo un corte de conexión que dejó al pool de Prisma sin conexiones (límite 13, espera 10 s).
6. **Pruebas ajenas rotas:** 5 de `scripts/sync-cargos-msgc/limpieza.test.ts` y, según una nota previa, `equivalencias.test.ts` desde su commit `099a9225` (sin reverificar hoy).

### Respuesta de Jorge (15/12) y qué se hizo
- Procesador del padrón (`i-designado` al finalizar): aprobado.
- 99 finalizados con sub-estado raro: pasados a `i-designado` sin designado (hecho en laboratorio el 15/12). Jorge ya había borrado 113 concursos de la importación del 27/11.
- Persona de la baja: se muestra solo si el concurso tiene rol de baja (hecho). SGAII-01773/01774: `i-designado` es correcto.
- Encabezado "CPH": era un texto fijo del wizard; ahora muestra la carrera real (hecho).
- Migraciones: ya aplicadas; producción usa la base de laboratorio. Dos APIs: se mantiene la división (etapa 1 y listado en `/dim-concursos-ceetps`; etapas 2 a 5 en `/concursos-ceetps`).
- Sesiones: `auth/refresh` 404 es la deuda B-9 del sprint.

## Decisiones de Jorge (17/12): "Suspender", "Declarar desierto", "Cambio de especialidad" y error de conexión
- **Suspender y Declarar desierto:** no son del MVP; son desarrollo posterior. Mientras tanto se **ocultan** del menú Acciones (constante `MOSTRAR_SUSPENDER_Y_DESIERTO = false` en `ConcursoCeetpsWizard.tsx`; el código y los hooks `useAccionNoDisponible` quedan). Cuando se desarrollen harán lo mismo que en CPH: suspender pasa el cargo vacante a "No vigente"; desierto archiva la ronda y devuelve el concurso a la etapa 1. Referencia: `suspenderDimConcursoCphService` y `declararDesiertoDimCphService` en `dim-concursos-cph.service.ts`; falta decidir si el archivo de rondas reutiliza `dim_concurso_desierto` o necesita tabla propia.
- **Cambio de especialidad:** es a propósito. La etapa 1 la edita solo SGRASV y Supervisión de Concursos desde Gestión de Cargos; en CEETPS es solo lectura. **No se conecta.** (El ítem sigue visible en el menú y muestra los avisos; Jorge no pidió ocultarlo.)
- **Error de conexión (P1001 / P2024):** Jorge autorizó el reintento en `prisma.ts`. Implementado en `apps/api/src/shared/reintentoConexion.ts` (prueba: `__tests__/reintentoConexion.unit.test.ts`): solo P1001 y P2024, máximo 2 reintentos (~1 s y ~3 s más variación al azar), tope de 5 reintentos simultáneos, nunca dentro de transacciones, un log por reintento (código e intento). Si en unas semanas el log muestra que ayuda poco, se saca. Anotado `ponytail:` (`$use` está obsoleto; camino a futuro `$extends`).
- **Finalización por padrón:** probar con la próxima Carga Semanal del laboratorio, con backup de las tablas de padrón antes. Candidatos: ENF-ATP-00713 y ENF-ATP-00714 (HGAP), ENF-10499 (HBR), ENF-ATP-00675 y ENF-ATP-00677 (HBR). Hace falta que el designado figure en el padrón con ese cargo (sin verificar).
- **Roles para probar:** `concursales_ceetps` y `goceetteps` (editan etapas 2 a 5) y `viewer` (ve todo sin botones de escritura). Supervisión de Concursos tendrá derecho a ver el módulo; se ajusta en Configuración → Permisos, no en código.

## Decisiones de Jorge y Agustín, 21/12 (Declarar desierto y Cambio de especialidad)
- **Suspender:** se elimina del módulo CEETPS; no se va a usar (ya quitado del wizard).
- **Declarar desierto y Cambio de especialidad:** se replica la lógica de CPH, con migración si hace falta (Agustín: "si requiere migración, requiere migración"). Plan: `PLAN_CEETPS_DESIERTO_Y_ESPECIALIDAD.md`.
- **Diseño:** rutas propias `POST /concursos-ceetps/:id/declarar-desierto` y `/cambio-especialidad` (el PATCH sigue rechazando los campos de la etapa 1, D5). Migración aditiva `20270104000000`: `dim_concurso_ceetps.especialidad_solicitada` y `motivo_cambio_especialidad`; `dim_concurso_desierto.datos jsonb` (archiva jurado e inscriptos de la ronda) y ensanche de `disposicion`, `resolucion_designacion` y `cargo_sial`.
- **Riesgo conocido:** al aprobar SGRASV el cambio, el motor de la etapa 1 (Jorge) podría recalcular y borrar lo pedido (también en CPH). Se verifica en la tarea 7 del plan antes de tocar nada.
- **Orden:** migración aplicada y marcada en Neon antes de desplegar el código nuevo (el laboratorio es producción).
- **Estado (21/12):** código y pruebas listos en la rama `ceetps-revision-2026-12-15` (API: `desierto.ronda.ts`, `desierto.service.ts`, `cambioEspecialidad.service.ts`; web: hooks y modal). **Falta** aplicar la migración en Neon, la prueba con escritura en laboratorio y el aviso a Jorge. Al aprobar un cambio de especialidad, `aplicarEtapa1Tx` (motor de Jorge) puede apagar el pedido sin aplicarlo: verificar en la prueba y consultar a Jorge.
