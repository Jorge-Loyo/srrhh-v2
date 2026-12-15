# Bitácora diaria

## 2026-12-15

### Revisión del módulo CEETPS (Agustín con Claude)
- **Revisado (sin cambios):** pruebas del módulo con filtro "ceetps": API 138 y web 55, todas pasan. Enganche del designado con el padrón: ya existe en `apps/api/src/modules/carga-semanal/procesadores/designadoOcupaCargo.ts` (el doc `CEETPS_MODULO_SOBRE_DIM.md` lo daba por pendiente: está desactualizado).
- **Hallazgo (laboratorio, solo lectura):** los concursos CEETPS que el padrón finaliza quedaban con `dim_concurso_ceetps.sub_estado` viejo (2 casos en `h-dispo designacion`), porque el procesador solo cambiaba `dim_concurso.estado`. La designación manual sí deja `i-designado`.
- **Cambio:** `designadoOcupaCargo.ts` ahora también pone `sub_estado = 'i-designado'` en `dim_concurso_ceetps` al finalizar. Prueba nueva en `apps/api/src/__tests__/designado-ocupa-cargo.unit.test.ts` (falló antes del cambio, pasa después). Corridas: `designado-ocupa-cargo`, `ceetps`, `carga-semanal` = 192 pruebas OK.
- **Pendiente:** corregir los 2 registros ya existentes en laboratorio (requiere OK, foto previa y reversión); decidir qué hacer con los otros 159 CEETPS finalizados por scripts puntuales (62 `vacante a validar`, 41 `a-caratulado`, 35 `g-expediente desig`, 17 `no iniciado`), cuyo sub-estado no refleja la designación; actualizar `CEETPS_MODULO_SOBRE_DIM.md`; aviso a Jorge.

### Corrección de 2 registros en laboratorio (con OK de Agustín)
- **Qué cambió:** en laboratorio (`ep-crimson-band`), `dim_concurso_ceetps.sub_estado` de `h-dispo designacion` a `i-designado` en los concursos de `SGAII-01773` (id `c3581a84-ec2e-45f2-9f23-855415ed7a0d`) y `SGAII-01774` (id `2b4e007b-5438-404a-b03c-e83cf5a41027`). `UPDATE` acotado a esos 2 ids, en transacción; devolvió 2 filas.
- **Por qué:** estaban finalizados (a mano el 14/12, "ya ocupa el cargo en el padrón") y con designado cargado, pero con el sub-estado anterior. Aclaración: no los dejó el procesador, sino un script puntual; el procesador ya corregido evita que el caso se repita.
- **Verificación:** antes `i-designado` = 4 y huella `9cef609f…`; después `i-designado` = 6 y las 907 filas intactas salvo esas 2. Foto previa en el scratchpad de la sesión (`foto_previa_ceetps_2026-12-15.txt`). Producción no se tocó.
- **Pendiente:** los 159 finalizados por scripts (decisión de negocio) y el resto de la revisión del módulo.

### Wizard CEETPS: cómo se muestra un concurso finalizado (Agustín con Claude)
- **Qué cambió (solo front, sin tocar bases):**
  1. Concurso finalizado = solo lectura: aviso "Concurso finalizado", formulario deshabilitado (`<fieldset disabled>`) y sin botón "Guardar y continuar". Desierto sigue editable.
  2. El aviso "Completar documentación" (copiado de CPH) ya no se muestra en concursos finalizados.
  3. El panel "Sub-estado actual" usa una lista de CEETPS (`SUB_ESTADOS_CEETPS`): sin "Sorteo de jurado" ni "ITE". `PanelSubEstados` recibe la lista como prop opcional (CPH no cambia).
  4. Finalizado sin designado ya no se muestra como "N — Designado": se ve "Finalizado" y el panel queda todo en verde.
- **Por qué:** revisión en el navegador del 15/12 (laboratorio, solo lectura) mostró un finalizado editable, con campos "faltantes" y pasos de CPH.
- **Archivos:** `apps/web/src/modules/concursos-ceetps/lib/ceetpsComoCph.ts` (+ `.test.ts`, 2 pruebas nuevas), `apps/web/src/modules/concursos-ceetps/pages/ConcursoCeetpsWizard.tsx`, `apps/web/src/modules/concursos-cph/components/PanelSubEstados.tsx`.
- **Verificación:** `tsc` sin errores; front completo 39 archivos / 319 pruebas OK; revisado en el navegador con `SGAII-01774` (con designado) y `SGAII-00978` (sin designado).
- **Aclaración sobre mi hallazgo 2:** CEETPS sí tiene apto médico y resolución a la firma; lo incorrecto era exigirlos a un concurso ya terminado.
- **Pendiente / límites:** el mensaje "A la espera del padrón" de la etapa 5 no se cambió (no se puede saber desde el wizard si el cargo ya está ocupado); el encabezado muestra "📋 CPH" (sin verificar si es dato real); etapa 5 sigue con la insignia "En curso" en finalizados.

### Documento del módulo al día y commits (Agustín con Claude)
- **Qué cambió:** `Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md`: la sección del enganche con el padrón pasa a "hecho", se agrega el avance de la revisión del 15/12 y la lista "Para avisar a Jorge" (6 puntos).
- **Corrección de un número:** los casos de finalizados con sub-estado raro son **155**, no 159 (los 159 incluían 4 con `i-designado` y resolución, que están bien). Queda corregido en el documento; la entrada anterior de esta bitácora tiene el 159.
- **Commits (rama `ceetps-revision-2026-12-15`, sin push):** `5453abe7` (procesador del padrón) y `0deee1b0` (wizard + bitácora).
- **Pendiente:** commitear este cambio de documentación; decidir los 155; crear `Doc/TECNOLOGIAS.md`; avisar a Jorge.
