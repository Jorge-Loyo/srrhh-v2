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

### Sesión larga en laboratorio (temporal, a pedido de Agustín)
- **Qué cambió:** en `docker-compose.laboratorio.yml` (local, en `.gitignore`, no versionado) se agregó `JWT_ACCESS_EXPIRES: 365d` y se recreó el contenedor `srrhh_api` (`docker compose -f docker-compose.yml -f docker-compose.laboratorio.yml up -d api`). Verificado con un login: el token dura 365 días.
- **Por qué:** mientras Jorge responde, no cerrar la sesión por tiempo. Causa del cierre: el commit `e4f29f3d` (fix de producción) eliminó los refresh tokens; hoy solo existe el token de acceso de 15 min (`JWT_ACCESS_EXPIRES`) y no se renueva.
- **Límite:** la sesión sigue perdiéndose al recargar la página, porque el token vive solo en memoria y ya no hay `/auth/refresh`.
- **Cómo volver atrás:** borrar esas 2 líneas del archivo y repetir el comando de arriba (vuelve a 15m).
- **No se tocó:** `docker-compose.yml`, `docker-compose.prod.yml` ni `render.yaml` (producción sigue en 15m).

### Respuesta de Jorge: 99 finalizados, persona de la baja y encabezado "CPH"
- **Qué cambió (base de laboratorio, que será la de producción):** los 93 CEETPS finalizados que no estaban en `i-designado` (41 `a-caratulado`, 35 `g-expediente desig`, 17 `no iniciado`) pasaron a `i-designado`, sin cargar designado (lo indicó Jorge). Resultado verificado: 99 de 99 finalizados en `i-designado`. Se hizo en una transacción que se revierte si no son exactamente 93 filas. Foto previa: `scratchpad\foto_previa_93_2026-12-15.csv`.
- **Código:** `apps/api/src/modules/concursos-ceetps/dim/respuestaModulo.ts` — "persona de la baja" solo si sale del rol de la baja (`fuente === 'baja'`), no del último ocupante (caso SGAII-01774). `apps/web/.../ConcursoCeetpsWizard.tsx` — el encabezado ya no dice "CPH" fijo, muestra la carrera real (`ceetps.escalafon.nombre`). Prueba nueva en `concursos-ceetps-dim.unit.test.ts` (falló antes, pasa después). API CEETPS: 139 pruebas OK; front: 57 OK; `tsc` sin errores.
- **Decisiones de Jorge:** procesador del padrón aprobado; migraciones ya aplicadas (producción usa la base de laboratorio); `/dim-concursos-ceetps` para etapa 1 y listado, `/concursos-ceetps` para etapas 2 a 5 (la etapa 1 no debe escribir jurado ni inscriptos); `auth/refresh` 404 es la deuda B-9 conocida; `limpieza.test.ts` salteado a propósito.
- **Pendiente:** commit de esto, `git push` (necesita OK), revertir sesión larga, `Doc/TECNOLOGIAS.md`, validar en pantalla el encabezado.

## 2026-12-16

### Wizard CEETPS: finalizados ya no parecen en curso
- **Qué cambió:** (1) el panel de sub-estados queda todo verde en un concurso finalizado (antes marcaba "O — Alta SIAL" como paso actual si tenía designado); (2) la insignia de la etapa dice "Finalizado" en verde en vez de "En curso"; (3) el cuadro del designado dice "Concurso finalizado: el cargo ya está ocupado" en vez de "A la espera del padrón". Archivos: `ceetpsComoCph.ts` (+ prueba), `ConcursoCeetpsWizard.tsx`.
- **Verificado:** pruebas web 57 OK, `tsc` sin errores, revisado en pantalla con SGAII-01774.
- **Entorno:** el 500 en el detalle se debía a un cliente de Prisma viejo dentro del contenedor (se recreó para la sesión larga); se corrió `prisma generate` y se reinició `srrhh_api`.
- **Pendiente:** lentitud del detalle (~7 s), etapas 2 a 4 con un concurso en curso, avisos menores del wizard, `TECNOLOGIAS.md`, revertir sesión larga.

### Detalle del concurso CEETPS lento (~2,5 a 6 s) — medido y mejorado un poco
- **Hallazgo:** no hay consulta pesada (índices OK, cada consulta tarda menos de 1 ms en la base). Cada consulta a Neon cuesta ~170 ms desde esta PC (ida y vuelta por internet) y el detalle hace ~29. En producción (API y Neon en el mismo centro de datos) el viaje es de milisegundos: allí no debería notarse. Sin verificar en producción.
- **Cambio:** `apps/api/src/modules/dim-concursos-comun/etapa1.service.ts` (`getConcursoDimDetalle`): el cargo, la persona de la baja y la baja impactada se piden a la vez con el resto, en vez de una tras otra. Mismo resultado, menos viajes en cadena. Pruebas: 431 OK (40 archivos); `tsc` igual que antes (87 errores previos en archivos de prueba ajenos).
- **Resultado:** mejora chica (de 2,5-6 s a 2,2-4,6 s en laboratorio local). El piso local queda cerca de 2 s por la latencia de Neon.
- **Pendiente:** si se quiere bajar más: no cargar dos veces el concurso (`cargarCeetpsDim` y `cargarConcurso`) y reducir los `SELECT 1` del login; solo vale la pena si en producción se nota.

### Limpieza del wizard CEETPS
- **Qué cambió:** se borraron `Link` (import), `escalafonCph`, `tieneAutorizacion` y el import `esEscalafonCph`, que nadie leía. Archivo: `ConcursoCeetpsWizard.tsx`. No cambia el comportamiento.
- **Verificado:** `tsc --noEmit --noUnusedLocals` sin avisos en ese archivo; `tsc` sin errores; web 319 pruebas OK.
- **Pendiente:** recorrer etapas 2 a 4 con un concurso en curso (necesita OK para escribir), `Doc/TECNOLOGIAS.md`, revertir sesión larga.

### Prueba con escritura en laboratorio: etapas 2 y 3 del wizard CEETPS (con OK de Agustín)
- **Concurso usado:** `2b19bff3-3732-45fc-b92d-5ea6ea1a7f69` (HOPL, autorizado, etapa 2, sin jurado ni inscriptos). Base `ep-crimson-band` (laboratorio = futura producción).
- **Probado por pantalla y funcionó:** tipo de gestión; lugares del jurado (3 titulares, 2 suplentes) y asignación de 5 personas; fecha de autorización y disposición de llamado → etapa 2 ✓ y el concurso avanzó a "C — Inscripción de exámenes"; cronograma de la etapa 3 (y rechazo correcto de una fecha anterior a la autorización); 2 inscriptos de prueba (DNI 99000001/2), "todos entregaron documentación", admisibilidad (admitido / no admitido), puntaje mínimo 600 y nota 800 → "Aprobó". Solo llega al examen quien fue admitido.
- **Sin probar todavía:** orden de mérito, entrevistas/análisis curricular, etapa 4 (IFACS/INSAL) y etapa 5 con un concurso en curso.
- **Hallazgos:** (1) texto "suplentees" en el panel del jurado (arreglado en `JuradoAsignacionPanel.tsx`); (2) la pantalla tarda varios segundos en reflejar un cambio guardado (latencia a Neon, no hay actualización optimista). Sin verificar si en producción se nota.
- **Método:** foto previa de 111 tablas (filas + hash del contenido), respaldo de las filas del concurso, detector tras la prueba: solo cambiaron `dim_concurso`, `dim_concurso_ceetps` (esa fila), `dim_inscripto_ceetps` (+2) y `dim_miembro_jurado_ceetps` (+5).
- **Reversión:** se borraron las 7 filas nuevas y se restauraron las 2 filas del concurso desde el respaldo; verificado fila por fila: idéntico al original.
- **Laboratorio compartido:** durante la prueba otra persona creó 2 concursos CEETPS nuevos (611e643d… y 5a79c94c…, 13:55 y 14:04 UTC) y 2 autorizaciones; por eso la comparación global de tablas no da 0 diferencias. No se tocó nada de eso.
- **Archivos:** `apps/web/src/modules/concursos-ceetps/components/JuradoAsignacionPanel.tsx`. Respaldos y fotos en la carpeta scratchpad de la sesión (no versionados).

### Segunda ronda con escritura en laboratorio: etapas 2 a 5 del wizard CEETPS (con OK de Agustín)
- **Concurso usado:** `5b959d05-8665-4b14-a59f-4fbb3a0e4ee2` (HGAT, autorizado, etapa 2). Gestión **descentralizada** (la ronda 1 fue centralizada).
- **Probado por pantalla y funcionó:** etapa 2 (jurado 1 titular + 1 suplente, fecha y disposición) → avanza sola; etapa 3 completa: 2 inscriptos, documentación, ambos admitidos, examen con mínimo 600 (TRES 800 aprueba, CUATRO 400 "No aprobó" y se habilita el reclamo), análisis curricular (700) y entrevista (900) solo para quien aprobó, orden de mérito calculado solo (TRES = posición 1); etapa 4: IFACS, elegir candidato del orden de mérito, INSAL (el mensaje "Falta para avanzar…" se actualiza bien); etapa 5: designar por referencia (CUIL de prueba 20990000116, verificado sin uso), EE de designación, apto médico, disposición. Sub-estado final alcanzado: "h-dispo designacion". No se usó "Cargo SIAL (alta)" ni la finalización por padrón (esa parte está cubierta por pruebas automáticas).
- **Hallazgos:** (1) al cargar el "Número de nota" del apto médico y cambiar el "Resultado" en milisegundos, la nota no se guardó; al hacerlo a ritmo humano se guarda ("✓ Guardado"). Posible carrera entre dos guardados rápidos; riesgo bajo, sin confirmar. (2) El botón "Guardar y continuar" tarda unos segundos en reaparecer al completar una etapa. (3) La pantalla tarda en reflejar lo guardado (latencia a Neon).
- **Método:** foto previa de 111 tablas, respaldo de las filas del concurso. El detector mostró solo 4 tablas tocadas: `dim_concurso` y `dim_concurso_ceetps` (mi fila), `dim_inscripto_ceetps` (+2), `dim_miembro_jurado_ceetps` (+2).
- **Reversión:** se borraron las 4 filas nuevas y se restauraron las 2 filas del concurso. Verificado: mis filas idénticas al respaldo y 0 diferencias globales contra la foto inicial.
- **Pendiente:** confirmar o descartar la carrera del número de nota; finalización por padrón con un concurso real; `Doc/TECNOLOGIAS.md`; revertir sesión larga.

### Arreglo: la etapa 5 ya no pierde lo escrito cuando termina otro guardado
- **Causa:** al terminar cualquier guardado, la pantalla recarga los datos del servidor y reemplazaba TODO el formulario (`useEffect` en `DesignacionCeetps.tsx`). Si el usuario tenía un texto escrito sin guardar (por ejemplo el número de nota) y otro campo terminaba de guardarse antes, el texto se borraba. Cada guardado manda un solo campo, así que el servidor no era el problema.
- **Arreglo:** nueva función `fusionarFormDesignacion` (`lib/designacionCampos.ts`): al recargar, los campos con cambios sin guardar conservan lo escrito. Prueba nueva (falló antes, pasa ahora). Web: 39 archivos / 321 pruebas OK, `tsc` sin errores.
- **Pendiente:** verificar en pantalla (laboratorio, con reversión); hallazgos 2 (botón "Guardar y continuar" tardío) y 3 (pantalla lenta).

### Tercera ronda con escritura en laboratorio: verificación del arreglo de la etapa 5 y medición del botón (con OK de Agustín)
- **Concurso usado:** `5b959d05-8665-4b14-a59f-4fbb3a0e4ee2` (HGAT), el mismo de la ronda 2. Preparación de etapas 2 y 3 por la API (jurado 1T/1S, fecha de autorización, disposición, tipo de gestión, 1 inscripto "PRUEBA CINCO" con recorrido completo); etapas 4 y 5 por pantalla.
- **Hallazgo 1 (nota perdida) — verificado arreglado.** Prueba B: se cargó la fecha de apto médico (empieza a guardar) y, con el cursor aún en "Número de nota", se esperó la recarga: la nota siguió en el campo (antes se borraba). Prueba A: cambio de "Resultado" a Apto con la nota sin guardar: la pantalla conservó la nota; al salir del campo apareció "✓ Guardado" y la base quedó con `NO-2026-0001`.
- **Hallazgo 2 (botón "Guardar y continuar") — no es un error.** Medido con un observador: al guardar el INSAL la etapa 4 pasa a "Completada" y el botón se oculta en un solo paso (sin parpadeo ni reaparición). Es el diseño actual (`ConcursoCeetpsWizard.tsx:4150-4153`). Queda como mejora opcional un botón "Continuar →" en etapas ya completadas.
- **Hallazgo 3 confirmado:** la pantalla tarda ~10 a 13 s en reflejar cambios guardados (latencia a Neon desde esta PC).
- **Reversión:** 1 inscripto + 2 miembros borrados, 2 filas del concurso restauradas. Foto de 111 tablas: **0 diferencias**; mis filas idénticas al respaldo. Se borró el archivo temporal del token.
- **Pendiente:** decidir si se agrega "Continuar →"; hallazgo 3; push; `Doc/TECNOLOGIAS.md`; revertir sesión larga; avisar a Jorge.

### Botón "Continuar →" en las etapas completadas del wizard CEETPS
- **Qué cambió:** `ConcursoCeetpsWizard.tsx`: si la etapa está "Completada" y hay una etapa siguiente, se muestra "Continuar →", que pasa a la siguiente. Antes, en una etapa completada no había botón y había que ir a la lista de etapas.
- **Por qué:** pedido de Agustín tras medir que ocultar "Guardar y continuar" en etapas completadas es el diseño, pero dejaba sin camino claro para avanzar.
- **Verificación:** `tsc` sin errores, web 39 archivos / 321 pruebas OK. En pantalla (solo lectura, concurso finalizado SGAII-01774): aparece en la etapa 4, lleva a la 5 y en la 5 no aparece. No agregué prueba automática: es una línea de navegación y el wizard no tiene pruebas de pantalla.
- **Pendiente:** push de los commits locales; hallazgo 3 (lentitud, no es del código); `Doc/TECNOLOGIAS.md`; revertir sesión larga; avisar a Jorge.

### Cuarta ronda con escritura en laboratorio: reclamos, cambio de candidato, No apto, finalización y acciones del menú (con OK de Agustín)
- **Concurso usado:** `5b959d05-8665-4b14-a59f-4fbb3a0e4ee2` (HGAT). Preparación por API (jurado, 2 inscriptos), el resto por pantalla y API.
- **Funciona:** reclamo de admisibilidad con resultado (un inadmitido pasa a admitido); reclamo de examen (500 con mínimo 600 queda fuera del orden de mérito; al corregirlo a 700 entra en la posición 2); el selector de candidato muestra el orden de mérito actualizado; candidato propuesto + INSAL; designado por referencia; flujo **No apto** (pantalla de confirmación, vuelve a la etapa 4 con fecha INSAL y reserva limpias, el candidato queda en `insal_rechazados`, el historial guarda nombre, CUIL y nota); con "Cargo SIAL" cargado el No apto se rechaza con 409 y mensaje claro; `designar` finaliza el concurso y después TODA escritura devuelve 409 "No se puede modificar un concurso finalizado"; en un finalizado la pantalla muestra "Solo se puede consultar", no ofrece el menú Acciones y deja "Cambiar candidato" dentro de un bloque deshabilitado.
- **No está conectado (diseño actual, no error nuevo):** "Suspender" y "Declarar desierto" aparecen en el menú Acciones pero responden "Esta acción todavía no está disponible para concursos CEETPS." (`useAccionNoDisponible`); la API tampoco acepta `dispoDesierta`. "Suspender" probado en pantalla; "Declarar desierto" solo por lectura del código.
- **Observaciones:** (1) "Cambiar candidato" (antes del No apto) quita la reserva pero NO registra al candidato como rechazado: sigue en la lista y la etapa 4 sigue "Completada" con la fecha INSAL del anterior; el No apto sí lo hace bien. (2) La API acepta `presentoExamen: true` en un inscripto no admitido; el cálculo igual lo excluye del orden de mérito. (3) **Un 500 transitorio** de la API: `Timed out fetching a new connection from the connection pool` (límite 13, espera 10 s), precedido por 8 conexiones cortadas por Neon (`Connection reset by peer`). La pantalla se recuperó sola. Causa sin confirmar; Jorge ya había visto el pool colgarse. No se descartó que la paralelización del detalle (`etapa1.service.ts`) pese en esto.
- **No probado:** finalización por padrón con la carga semanal real (solo pruebas unitarias; tocaría tablas del padrón); otros roles.
- **Reversión:** 1 notificación + 1 historial + 2 inscriptos + 2 miembros borrados, 2 filas del concurso restauradas. Foto de 111 tablas: **0 diferencias**; mis filas idénticas al respaldo. Archivos temporales con token borrados.

### Investigación del 500 "Timed out fetching a new connection from the connection pool" (solo lectura, sin cambios de código)
- **Evidencia del registro de la API (horas UTC):** Neon corta las conexiones inactivas en ráfagas de ~9 a la vez, separadas por ~5 minutos (16:05:11, 16:10:13, 16:15:02, 16:17:12). Los errores de pool/conexión aparecieron en 4 episodios del día (13:22–13:29, 13:46, 14:18–14:22 y 16:15) y en endpoints que mi cambio NO toca: `notificaciones.count`, `tareas` (`roleJerarquia.findMany`) y `autorizaciones.count`. Los primeros episodios son de las 10:22 a las 10:29 hora local, antes del commit de la paralelización (10:44).
- **Pruebas aisladas (solo `SELECT 1`, 13 consultas en paralelo, dentro del contenedor):** pool frío (13 conexiones nuevas) ≈ 2,9 s; pool caliente ≈ 0,18 s. Tras 5,5 min de inactividad: la 1.ª vez las 13 fallaron con `P1001` a los 5,0 s exactos (con la configuración actual Y con `connect_timeout=15&pool_timeout=15`); la 2.ª vez, 4 variantes (actual, `connect_timeout=30`, con `pgbouncer=true`, sin `channel_binding`) reconectaron bien en 1,4–2,1 s. Es **intermitente**: depende de si el cómputo de Neon estaba dormido.
- **El motor respeta `connect_timeout`** (probado con una dirección que no responde: 2 s → 2,1 s; 8 s → 8,1 s; por defecto 5 s). Pero en la falla real el parámetro de 15 s NO evitó el corte a los 5 s: **no se probó que ese parámetro arregle el problema**. Neon lo recomienda en su documentación, pero aquí queda sin demostrar.
- **Conclusión:** causa = Neon corta conexiones inactivas y, a veces, el cómputo tarda más de 5 s en volver; Prisma devuelve P1001 y las consultas que esperan terminan en timeout de pool (500). No lo causa la paralelización del detalle: fallaron endpoints ajenos y episodios previos al cambio. Pega más en laboratorio, con tráfico escaso; en producción, con tráfico constante y misma región, probablemente se note menos (sin verificar).
- **Sin cambios en el repo ni en la base.** Opciones para decidir con Jorge (la configuración de conexión es suya): (a) reintentar una vez ante `P1001`/`P2024` en `apps/api/src/shared/prisma.ts` (código compartido); (b) ping periódico para mantener la base despierta; (c) ajustar parámetros de la URL, sin garantía según la prueba.

### Documentado: pendiente de decisión sobre "Suspender" y "Declarar desierto" en CEETPS
- **Qué:** se escribió la sección "Pendiente de decisión" en `Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md` con la situación, la referencia de CPH, la pregunta para Jorge y el plan si la respuesta es "igual que CPH".
- **Por qué:** Agustín prefiere preguntarlo antes de construir; implicaba cambiar el estado del cargo y borrar datos del concurso. No se esconde ningún botón.
- **Sin cambios de código.** **Pendiente:** respuesta de Jorge.

### Arreglo: "Cambiar candidato" ahora registra que el candidato no aceptó (etapa 4, CEETPS)
- **Causa:** el botón solo mandaba `{ inscriptoReservadoId: null, insalAceptado: null }`: quitaba la reserva y nada más. El candidato seguía elegible y la etapa 4 seguía "Completada" con la fecha INSAL del anterior. El código ya tenía el propósito (comentario "para poder marcarlo en insalRechazados si no acepta") pero nunca se conectó.
- **Arreglo:** `lib/cambioCandidato.ts` (`bodyCambiarCandidato`) + botón en `ConcursoCeetpsWizard.tsx`. Si ya hay fecha INSAL: el candidato queda en `insalRechazados`, se limpia la fecha INSAL y la etapa vuelve a "En curso" (igual que "No apto"). Si todavía no hay fecha INSAL: solo se quita la reserva (corrección de una elección equivocada, sin excluirlo). Ambas reglas son decisión mía, a revisar.
- **Verificación:** 3 pruebas nuevas (fallaron antes, pasan ahora); web 40 archivos / 324 pruebas OK; `tsc` sin errores. **Sin verificar en pantalla** (requiere una ronda con escritura en laboratorio). La API ya aceptaba `insalRechazados` y `fechaInsal: null`.
- **Pendiente:** verificar en pantalla; probar "Cambio de especialidad"; push; volver la sesión a lo normal; mensaje para Jorge.

### Quinta ronda con escritura en laboratorio: verificación de "Cambiar candidato" y prueba de "Cambio de especialidad" (con OK de Agustín)
- **Concurso usado:** `5b959d05-8665-4b14-a59f-4fbb3a0e4ee2` (HGAT). Preparación por API; botones por pantalla.
- **"Cambiar candidato" verificado en pantalla y en la base:** (A) sin fecha INSAL → "Reserva quitada", el candidato NO queda excluido (`insal_rechazados` vacío); (B) con fecha INSAL → "Candidato registrado como que no aceptó", el candidato queda en `insal_rechazados`, la fecha INSAL se limpia, la etapa 4 vuelve a "En curso" y el selector solo ofrece al otro candidato.
- **"Cambio de especialidad" NO funciona en CEETPS:** muestra "No se guardaron (todavía no existen en CEETPS): especialidadSolicitada, motivoCambioEspecialidad", "Los datos de la etapa 1 (cambioEspecialidad) se modifican desde Gestión de Cargos" y "No se pudo registrar el cambio de especialidad". No escribe nada. Anotado junto a suspender y desierto en `CEETPS_MODULO_SOBRE_DIM.md` para consultar a Jorge.
- **Otro episodio del 500 del pool** al abrir la pantalla tras más de 1 h sin tráfico (`autorizaciones`, `notificaciones`, `tareas` y el detalle): se recuperó solo. Más evidencia de que es la inactividad de Neon y no el módulo.
- **Otra persona escribía en el laboratorio** al empezar la ronda (3 concursos, 3 autorizaciones y 11 notificaciones nuevos que no son míos); durante la ronda no hubo cambios ajenos.
- **Reversión:** 2 inscriptos + 2 miembros borrados, 2 filas del concurso restauradas. Foto de 111 tablas: **0 diferencias**; mis filas idénticas. Token borrado.

### Sesión larga del laboratorio vuelta a lo normal
- **Qué cambió:** se borraron las 2 líneas TEMPORAL (`JWT_ACCESS_EXPIRES: 365d` y su comentario) de `docker-compose.laboratorio.yml` (archivo local, fuera de git). Se recreó el contenedor `srrhh_api` con `docker compose -f docker-compose.yml -f docker-compose.laboratorio.yml up -d api` (WSL), se regeneró el cliente de Prisma y se reinició.
- **Verificación:** `JWT_ACCESS_EXPIRES` dentro del contenedor = `15m`; la API responde 200 en `/health`, el login funciona, y el token emitido dura 15 minutos. Producción nunca se tocó.
- **Consecuencia:** la sesión se vuelve a cerrar a los 15 min (no hay `/auth/refresh`, deuda B-9 de Jorge); hay que volver a entrar con `admin`.

### Sesión larga del laboratorio vuelta a activar (pedido de Agustín)
- **Qué cambió:** se volvió a agregar `JWT_ACCESS_EXPIRES: 365d` (con comentario TEMPORAL del 16/12) a `docker-compose.laboratorio.yml` (local, fuera de git), se recreó `srrhh_api`, se regeneró Prisma y se reinició. Verificado: `JWT_ACCESS_EXPIRES=365d` en el contenedor, `/health` 200, el token emitido dura 365 días. Producción no se toca.
- **Importante:** el cambio anterior (volver a 15 min) solo tocó ese archivo local; no retrajo ningún cambio del módulo (commits y código intactos, árbol limpio).
- **Pendiente:** volver a 15m cuando termine el trabajo en el laboratorio.

## 2026-12-17
### Respuestas de Jorge: ocultar Suspender/Desierto y reintento de conexión
- **Qué cambió:** (1) `ConcursoCeetpsWizard.tsx`: "⏸ Suspender" y "🚫 Declarar desierto" ocultos del menú Acciones con la constante `MOSTRAR_SUSPENDER_Y_DESIERTO = false` (no son del MVP, pedido de Jorge). (2) Nuevo `apps/api/src/shared/reintentoConexion.ts` + conexión en `prisma.ts`: reintenta consultas ante P1001/P2024 (máx. 2, ~1 s y ~3 s con azar, tope 5 simultáneos, nunca en transacciones, log por reintento). (3) Prueba nueva `reintentoConexion.unit.test.ts` (7 pruebas). (4) Documento `CEETPS_MODULO_SOBRE_DIM.md` actualizado con las decisiones de Jorge.
- **Por qué:** Jorge respondió las 5 preguntas; "Cambio de especialidad" es a propósito y no se conecta.
- **Verificación:** web `tsc` OK y 62 pruebas de CEETPS OK; API `tsc` mantiene los 87 errores previos (ninguno nuevo) y `vitest run` completo 176 archivos / 2184 pruebas OK.
- **Pendiente:** probar el reintento en el laboratorio (recrear el contenedor de la API); finalización por padrón (con backup y OK); probar roles; volver la sesión larga a 15m cuando termine; push (con OK).

### Ronda 6: roles y simulación de finalización por padrón (solo laboratorio, revertida)
- **Qué se hizo:** (1) Simulación de solo lectura de `planificarDesignadosOcupanCargo`: 231 concursos con designado sin ocupante, **0 se finalizarían hoy** (hace falta una Carga Semanal nueva; no ejecutada). (2) Roles: se crearon 2 usuarios temporales (`concursales_ceetps` y `viewer`, 2 filas en `dim_usuarios`) y se borraron al terminar; foto de 111 tablas antes/después: **0 diferencias**. (3) Revisión de restos de pruebas anteriores: 0.
- **Resultado API:** `concursales_ceetps` lee todo y pasa los permisos de escritura (400 de validación, 409 de regla de negocio, sin escribir); `viewer` lee todo y recibe 403 en PATCH, inscriptos, designar y no-apto. El rol `goceetteps` no existe con ese nombre en el laboratorio.
- **Hallazgo (front):** con `viewer`, el wizard muestra "Guardar", "Guardar lugares" y "Guardar y continuar →" y campos editables; la API igual lo rechaza (403). `ConcursoCeetpsDetail.tsx` sí usa `can(user,'concursos-ceetps','editar')`; el wizard no. Sin corregir todavía.
- **Pendiente:** decidir si el wizard debe ocultar/deshabilitar la escritura para `viewer`; probar finalización por padrón con la Carga Semanal (backup antes); push.

### Wizard CEETPS respeta el permiso de edición (hallazgo de la ronda 6)
- **Qué cambió:** `ConcursoCeetpsWizard.tsx`: nuevo `puedeEditar = can(user,'concursos-ceetps','editar')`. Sin ese permiso: el `fieldset` principal queda deshabilitado (campos y botones "Guardar", "Guardar lugares", "Guardar IFACS/INSAL"), se oculta el pie "Guardar y continuar" y se oculta el menú ⚙ Acciones. "Continuar →" y la navegación entre etapas siguen disponibles (lectura).
- **Por qué:** con rol `viewer` el wizard mostraba botones de escritura aunque la API respondía 403. La API exige `concursos-ceetps/editar` en todas las escrituras, así que ahora la pantalla es coherente con ella.
- **Permisos en el laboratorio (solo lectura):** editan `admin`, `concursales_ceetps`, `goceetteps_f5e556a` (GOCEETTEPS = Gerencia Operativa CEETPS) y `sgrasv_5ac494e`; `viewer` solo ve. `supervision_de_concursos_4ff21d6` y `dgocdcps_cd75a0c` no tienen `ver` ni `editar` de concursos-ceetps (se ajusta en Configuración → Permisos).
- **Verificación:** web `tsc` OK y 62 pruebas de CEETPS OK. **Falta** verla en pantalla con un usuario `viewer` (requiere recrear usuarios temporales en el laboratorio; el permiso fue denegado y queda a decisión de Agustín).

### Verificación en pantalla del permiso de edición (ronda 7, revertida)
- **Qué se hizo:** 2 usuarios temporales (`viewer` y `concursales_ceetps`) en `dim_usuarios`, probados en el wizard del concurso HGAT y borrados. Foto de 111 tablas antes/después: **0 diferencias**.
- **Resultado:** `viewer` → 0 campos editables, sin botones de guardar, sin menú Acciones (navegación de etapas y "Ver detalle" disponibles). `concursales_ceetps` → 6 campos editables, "Guardar" y "Guardar y continuar →" visibles.
- **Dato para Jorge:** `concursales_ceetps` recibe 403 en `GET /autorizaciones?tipo=concurso_ceetps` (el wizard lo pide para el aviso de autorización pendiente); la pantalla funciona igual. `viewer` sí lo recibe 200. Sin tocar.

### Merge de origin/main en la rama CEETPS
- **Qué cambió:** se trajo `origin/main` (2fb36b11, 20 commits de Jorge: POU, documentos, actualizador, 2 migraciones `20270102…` y `20270103…`) a `ceetps-revision-2026-12-15`. Sin conflictos ni archivos en común. `origin/main` y `jorge-loyo/main` ya eran el mismo commit.
- **Verificación:** web `tsc` OK y 331 pruebas OK. API: tras `prisma generate` local, `tsc` sin errores fuera de archivos de prueba y 2189 pruebas OK; **3 fallan** en `dim-cargos-selector-operaciones.unit.test.ts` (`prisma.$queryRaw is not a function`: el test no simula `$queryRaw` y el servicio de cargos de Jorge, commit POU, lo usa). Vienen de `main`; no toqué esos archivos.
- **Pendiente:** avisar a Jorge de las 3 pruebas; llevar la rama a `main` (dispara deploy) con confirmación.

### Lista CEETPS: el paso mostrado ya no cae en 1 por el sub-estado por defecto
- **Qué cambió:** `apps/web/src/modules/concursos-cph/lib/etapas.ts` (`pasoConcurso`, rama CEETPS): si el sub-estado es `a-caratulado` (valor por defecto de casi todos los concursos) y `dim_concurso.etapa` es 2 o más, el paso es la etapa real (máx. 5). Con etapa 1 o sin etapa sigue siendo 1. CPH no cambia. Pruebas nuevas en `etapas.test.ts`.
- **Por qué:** la lista del módulo (`etapaDesde: 2`) mostraba en el paso 1 concursos que están en etapa 2 a 5, porque el sub-estado `a-caratulado` se leía antes que la etapa (unos 547 concursos CEETPS con ese valor y etapa 2 a 5).
- **Verificación:** web `tsc` OK y 333 pruebas OK (la prueba nueva falló antes del arreglo). En pantalla con `admin`: las 25 primeras filas de /concursos/ceetps resaltan el paso 2.
- **Pendiente:** push (el archivo es compartido con CPH y la bandeja de Gestión: probar esas vistas).

## 2026-12-21
### Etapa 1 visible en solo lectura dentro del módulo Concursos CEETPS
- **Qué cambió:** `ConcursoCeetpsWizard.tsx` ahora muestra siempre las 5 etapas. Entrando por el módulo (`desdeEtapa=2`) la etapa 1 queda con todos los campos deshabilitados y sin "Guardar"/"Guardar y continuar"; al abrir el concurso sigue cayendo en la etapa activa (2 o más). Desde Gestión de Cargos (`desdeEtapa=1`) todo igual que antes. Lógica en el archivo nuevo `lib/etapa1Lectura.ts` (`etapa1SoloLectura`, `etapaPorDefecto`) con 7 pruebas en `lib/etapa1Lectura.test.ts`. Se quitaron `etapasVisiblesPara` y `puedeVerEtapa` del wizard.
- **Por qué:** pedido de Agustín: imitar a CPH en mostrar la etapa 1, pero solo lectura (la edita solo SGRASV / Supervisión desde Gestión de Cargos).
- **Decisión mía a confirmar con Jorge:** se muestra a todos los que entran por el módulo (versión simple), no con un permiso por rol como en CPH (`tab:<etapa>`).
- **Verificación:** web `tsc` OK y 340 pruebas OK. En pantalla con `admin` (concurso HGAT): abre en la etapa 2; al tocar la etapa 1, 0 campos editables y sin botones de guardar, con el cartel "Etapa guardada — solo lectura".
- **Pendiente:** push (con aviso a Jorge); probar con rol `viewer`.

### F5 ya no pierde la sesión: `POST /auth/refresh` sin tabla (opción A, aprobada por Jorge)
- **Qué cambió:** API: `auth.routes.ts` (login entrega la cookie httpOnly `srrhh_rt` con un token de renovación firmado, `tipo:'refresh'`; nueva ruta `POST /auth/refresh` que verifica la cookie, comprueba que el usuario siga activo y devuelve la misma respuesta que el login; logout limpia la cookie), `auth.service.ts` (`refreshService` y `armarSesion` compartido con el login), `auth.refresh.ts` nuevo (reglas puras) y `shared/middleware/auth.middleware.ts` (`authenticate` rechaza tokens con `tipo:'refresh'`). Prueba nueva `__tests__/auth-refresh.unit.test.ts` (5). El front no cambió: ya llamaba a `/auth/refresh`.
- **Por qué:** al recargar (F5) el token de acceso, que vive solo en memoria, se perdía y no existía `/auth/refresh` (deuda B-9; Jorge quitó los refresh tokens en `e4f29f3d`). Sin migración.
- **Detalles:** cookie `SameSite=None; Secure` en producción (Vercel y Render son sitios distintos) y `Lax` en local; cada uso la renueva (dura `JWT_REFRESH_EXPIRES`, 7d, desde el último uso). Sin revocación individual: se corta al desactivar al usuario. Limite conocido `ponytail:` Safari bloquea cookies de terceros.
- **Verificación:** API `tsc` sin errores fuera de pruebas; 2202 pruebas OK y las 3 conocidas de `dim-cargos` (Jorge las arregla). Local con curl: login 200 con cookie httpOnly; refresh 200 con accessToken y permisos; sin cookie 401; cookie falsa 401; el token de refresh usado como acceso 401; el de acceso como cookie de refresh 401; logout limpia la cookie. En el navegador: login, recarga completa en /concursos/ceetps y la sesión sigue (POST /auth/refresh 200).
- **Pendiente:** push y deploy (afecta a toda la API: avisar a Jorge); probar en producción con Chrome y Safari.

### Suspender eliminado del módulo CEETPS (decisión de Jorge y Agustín, 21/12)
- **Qué cambió:** `ConcursoCeetpsWizard.tsx`: se quitaron el botón "Suspender/Activar" del menú Acciones, la etiqueta "⏸ Suspendido" y la mutación; `hooks/useCeetpsWizard.ts`: se quitó `useSuspenderConcursoCph`. La constante pasó a `MOSTRAR_DESIERTO` (sigue `false` hasta conectar Declarar desierto). El campo `suspendido` del adaptador a CPH se deja en `false` (lo exige el tipo compartido).
- **Por qué:** Jorge: la lógica de CPH se replica, pero "Suspendido" se elimina, no se va a usar.
- **Decisiones nuevas:** Declarar desierto y Cambio de especialidad se hacen como en CPH (diseño pendiente de aprobar, ver chat).
- **Verificación:** web `tsc` OK y 340 pruebas OK.

### Plan de Declarar desierto y Cambio de especialidad en CEETPS
- **Qué cambió:** solo documentación: `Doc/Planificacion/Sprints/PLAN_CEETPS_DESIERTO_Y_ESPECIALIDAD.md` (nuevo) y sección de decisiones en `CEETPS_MODULO_SOBRE_DIM.md`.
- **Por qué:** Agustín y Jorge: replicar CPH, con migración si hace falta; Suspender se elimina.
- **Pendiente:** que Agustín revise el plan y elija cómo ejecutarlo; la migración se aplica en la base solo con su OK y foto de tablas antes y después.

### Declarar desierto y Cambio de especialidad en CEETPS: código listo (sin aplicar en la base)
- **Qué cambió (API):** nuevos `concursos-ceetps/desierto.ronda.ts` (reglas puras: qué se archiva y qué se limpia), `desierto.service.ts` (`POST /concursos-ceetps/:id/declarar-desierto`: archiva la ronda en `dim_concurso_desierto` con inscriptos y jurado, los borra, deja la hija limpia en `k-desierto` y el concurso en `no_iniciado` / etapa 1, todo en una transacción) y `cambioEspecialidad.service.ts` (`POST /:id/cambio-especialidad`: guarda lo pedido, marca pendiente y crea UNA autorización `concurso_ceetps` para SGRASV). Esquemas y rutas en `concursos-ceetps.schema.ts` / `.routes.ts`. 22 pruebas nuevas (`ceetps-desierto-ronda`, `ceetps-desierto-servicio`, `ceetps-cambio-especialidad`).
- **Qué cambió (web):** `hooks/useCeetpsWizard.ts` conecta `useDeclararDesiertoCph` y el nuevo `useCambioEspecialidadCeetps`; `ConcursoCeetpsWizard.tsx` muestra "Declarar desierto" y el modal de Cambio de especialidad usa la API nueva (ya no dice que vuelve a la etapa 1). Se borró el código de "acción no disponible".
- **Por qué:** pedido de Agustín y Jorge: replicar la lógica de CPH (sin Suspender).
- **Guards:** 409 si está finalizado, desierto, en etapa 1, es hermano de una división (los datos son del principal) o es cargo nuevo sin autorizar; Cambio de especialidad además 409 si ya hay un pedido pendiente.
- **Verificación:** API `tsc` sin errores fuera de pruebas; 2224 pruebas OK y las 3 de `dim-cargos` de Jorge que ya fallaban. Web `tsc` OK y 340 pruebas OK.
- **Riesgo conocido:** al aprobar, el motor de la etapa 1 de Jorge (`aplicarEtapa1Tx`) recalcula `cambioEspecialidad` desde una propuesta vacía y lo apagaría sin aplicar nada (en CPH pasa igual). No se toca; se verifica en la prueba con escritura y se consulta a Jorge.
- **Pendiente:** aplicar la migración `20270104000000` en Neon (= producción) con OK de Agustín, foto de tablas antes y después, regenerar Prisma en el contenedor, prueba con escritura en HGAT y revertir; avisar a Jorge antes de cualquier push.

### Migración `20270104000000` aplicada en Neon (laboratorio = producción)
- **Qué cambió:** se aplicó `ceetps_desierto_y_especialidad` en `neondb` (2 columnas nuevas en `dim_concurso_ceetps`, `datos` JSONB y 3 textos más largos en `dim_concurso_desierto`), se marcó con `prisma migrate resolve --applied`, se regeneró Prisma en el contenedor y se reinició la API.
- **Por qué:** el código nuevo de Declarar desierto y Cambio de especialidad las necesita; OK explícito de Agustín.
- **Verificación:** foto de las tablas antes y después: solo cambian `_prisma_migrations` (+1 fila) y el hash de `dim_concurso_ceetps` (misma cantidad de filas, columnas nuevas vacías). `/health` OK y el GET de un concurso ya devuelve `especialidadSolicitada` y `motivoCambioEspecialidad`.
- **Pendiente:** prueba con escritura en HGAT (declarar desierto, cambio de especialidad, `viewer` 403) con reversión por id; push con aviso a Jorge.

### Prueba con escritura de Declarar desierto y Cambio de especialidad (HGAT ENF-05434)
- **Qué se hizo:** con OK de Agustín, por API como `admin`, con 2 inscriptos y 1 jurado temporales cargados en el concurso. Cambio de especialidad: crea 1 autorización `concurso_ceetps` para SGRASV, un segundo pedido da 409, body vacío 400. Declarar desierto: archivó 1 ronda (2 inscriptos y 1 jurado en `datos`), dejó 0 en vivo, concurso `no_iniciado` / etapa 1 / `k-desierto`; repetirlo da 409.
- **Reversión:** concurso y fila hija restaurados, archivo y autorización borrados por id. Foto de las tablas: HGAT idéntico a su estado original; la única diferencia es `dim_concurso` por 934 filas de otros concursos tocadas en bloque (19:24 a 20:46) por otro proceso del laboratorio, no por esta prueba.
- **No se probó:** aprobar la autorización (`admin` tiene rol `director`, no puede resolver una de SGRASV) ni el 403 de `viewer`; ambos necesitan usuarios temporales y el sistema de permisos denegó crearlos.
- **Observación:** declarar desierto no limpia un cambio de especialidad pendiente (igual que CPH).
- **Pendiente:** decidir si se prueba la aprobación y el 403; push con aviso a Jorge.

### Segunda prueba con escritura: aprobación, rechazo y 403 de `viewer` (cambio de especialidad)
- **Qué se hizo:** con OK explícito de Agustín, 2 usuarios temporales (SGRASV y `viewer`) en el laboratorio, sobre HGAT ENF-05434. Todo borrado por id al terminar: foto de las 111 tablas con **0 diferencias**.
- **Resultados:** `viewer` recibe 403 en `declarar-desierto` y `cambio-especialidad`. **Aprobar** la autorización devuelve **409** ("La etapa 1 ya está completa: sus datos no se pueden modificar"): el motor de la etapa 1 de Jorge no deja aplicar un cambio sobre un concurso que ya pasó la etapa 1, y la autorización queda pendiente. **Rechazar** funciona (apaga el pendiente, crea tarea y notificación) y permite pedir de nuevo.
- **Pendiente / para Jorge:** el cambio de especialidad en etapa 2+ hoy solo se puede rechazar, no aprobar. Decidir con Jorge cómo se aplica la aprobación (no se tocó su motor). Push con aviso.

### Respuesta de Jorge sobre cambio de especialidad y push; aviso en el modal
- **Qué cambió:** el modal de Cambio de especialidad avisa "Por ahora el pedido se puede enviar y rechazar; la aprobación está en desarrollo" (el ítem sigue visible, a pedido de Jorge). Merge de `origin/main` (último: `80c592e2`, Actualizador). `prisma migrate status`: 95 migraciones, base al día, sin conflicto con `20270104000000`. No hay Carga Semanal ni Actualizador en curso.
- **Decisiones de Jorge:** la aprobación aplicará solo la especialidad, solo en etapa 2 o posterior, aprueban SGRASV y Supervisión de Concursos, no aplica a hermanos; el desarrollo en `aplicarEtapa1Tx` lo hace él o yo con su revisión (a definir). Etapa 1 en solo lectura para todos: aprobado. Declarar desierto sin limpiar el pedido pendiente: aprobado. Push hoy, con condiciones: merge, `migrate status`, sin procesos en curso y probar login y refresh con un usuario común y con el admin tras el deploy.
- **Pendiente:** push con OK de Agustín; probar login y refresh en producción; definir quién hace la aprobación.

### Push a producción: desierto, cambio de especialidad, F5, etapa 1 solo lectura (`28a6fc50`)
- **Qué se hizo:** con OK de Agustín y las condiciones de Jorge (merge, `migrate status` al día, sin Carga Semanal ni Actualizador en curso), push de `ceetps-revision-2026-12-15` a `origin` y a los dos `main` (`80c592e2..28a6fc50`).
- **Verificación en producción (Render):** `/auth/refresh` pasó de 404 a 401 al terminar el deploy; login de `admin` 200 con cookie `srrhh_rt` (`HttpOnly; Secure; SameSite=None`) y CORS correcto; refresh con cookie 200; `declarar-desierto` y `cambio-especialidad` existen (401 sin sesión).
- **Decisión:** la aprobación del cambio de especialidad la implementa Jorge en `aplicarEtapa1Tx` (solo especialidad, etapa 2+, SGRASV y Supervisión, no hermanos). Mientras, el modal avisa que se puede enviar y rechazar.
- **Pendiente:** probar login y F5 en el navegador con un usuario común (no tengo credenciales de uno); avisar a Jorge; volver la sesión de 365d a 15m cuando Agustín lo diga.

## 2026-12-22
### Exportable de Dotación: análisis de las 57 columnas contra la referencia (solo documentación)
- **Qué cambió:** solo documentación: `Doc/Desarrollo/EXPORTABLE_DOTACION_COLUMNAS_PENDIENTES.md` (nuevo). No se tocó código ni datos.
- **Por qué:** Agustín pidió que el exportable de la pantalla Dotación sea tal cual `12 - Diciembre Dotacion 01-12-26.xlsx` (mismas columnas y orden) y que lo que el sistema no tenga se documente para agregarlo.
- **Hallazgos:** el botón ya genera las 57 columnas, en el mismo orden (verificado con un script). La brecha es de datos: `CR_COMENTARIO` y `SR_COMENTARIO` no están en la base (0 y 10 filas); `DOCUMENTACION_JEFATURA`, `COMENTARIOS_JEFATURAS`, `COMISION`, `REPA_COMISION`, `BLOQUEO_COMENTARIO` y `COD_SITUACION` solo están en la tabla vieja `ocupaciones` (congelada desde el 19/11); `TIPO_DOC`, `PUESTO` y `JEFE_ESCALAFON` no existen en `dim_*` y salen aproximados; `ID CARGO` mantiene la numeración de las tablas nuevas (decisión de Agustín).
- **Consulta a la base:** solo lectura (transacción `READ ONLY`) en laboratorio (`ep-crimson-band`); la base no se modificó.
- **Mejoras de solo código detectadas (no hechas):** `ANTIGUEDAD` con respaldo `salud_1er_cargo` (las 371 personas sin fecha lo tienen) y `ESPECIALIDAD` desde `dim_especialidades` (96 % de los roles). Validado contra la referencia: con el respaldo, `ANTIGUEDAD` cubre los 228 roles faltantes y coincide al 100 %; `ESPECIALIDAD` (dim_especialidades primero, conservando "SIN ESPECIALIDAD" y la regla de carreras) deja 37 vacías de 35.672, pero 1.044 distan en el nombre (Psicología/Psicólogo, 755; Psicopedagogía/Psicopedagogo, 114). Datos de hospital: EAIT (98 roles) sin universo ni tipo en `dim_efectores`.
- **Pendiente:** decidir dónde se guarda y de dónde se carga cada dato faltante (validar con Jorge); averiguar quién mantiene `CR_COMENTARIO` y `SR_COMENTARIO`; cualquier escritura en la base con OK expreso y foto de tablas.
### Prototipo del organigrama sobre datos reales (Doc/Prototipos)
- **Qué cambió:** página aparte `organigrama_dto104.html` con el organigrama de cada hospital sobre `dim_organigrama`, `dim_puestos`, `dim_cargos` y `dim_concurso`: dos vistas (Jefaturas y Régimen gerencial), vacantes de estructura y conducción, reemplazantes y retenidos, buscador que lleva al nodo y paneles apilados de persona, cargo y concurso. Ver `Doc/Prototipos/README.md`.
- **Por qué:** planificar el reemplazo de la vista en diagrama del organigrama de la app (Jorge).
- **Datos:** el archivo generado `organigrama_datos_dim.js` lleva datos personales y no se versiona (`.gitignore`); la consulta que lo arma está en `generar_datos_organigrama.sql`.
- **Hallazgos:** el jefe de un nodo estaba mal elegido cuando había un JCAT "0" o una persona en retención de cargo; ahora manda el rango real y nunca una retención. Los reemplazantes R-/TTR y los retenidos se vinculan por cargo y por persona, no por repartición. Los cargos de guardia (CPH-G) no pertenecen a un nodo.
### Vacantes de conducción duplicadas por nodo
- **Qué cambió (laboratorio = producción):** pasaron a No vigente, con respaldo en `.agents/backups`: `RES-J-00413` y `RES-J-00426` (no se concursan), `CPH-J-POF-02506` y `02507` (Pediatría y Alimentación de Álvarez) y 56 cargos de conducción vacantes que compartían nodo con otro que sí tenía concurso. Cargo y sub-estado: `estado = No vigente`, `sub_estado = NULL`.
- **Regla:** un nodo no puede tener 2 cargos de conducción vacantes. Quedan 13 nodos con 2 o más (11 con 2 o más concursos y 2 donde el cargo sobrante tiene historial): sin tocar.
- **Pendiente:** decidir qué hacer con los concursos "no iniciados" sin expediente de concurso (216, 200 en etapa 1); Jorge pidió dejar esos cargos en En validación / Vacante a la espera de un concurso. Falta confirmar si se borran los registros o solo dejan de contar, el alcance, y el cargo nuevo del Vélez (HGAVS).
### Baja antigua sin cargo (Pelazas, Tornú) y personas que solo figuraban en bajas SIAL
- **Qué cambió:** se creó `CPH-P-11152` (psicólogo de planta, HGAT, En validación / Vacante) para la baja del rol `001073306-3` del 17/09/2024, con la misma función de la pestaña Bajas sin concurso. Se le cargó la especialidad psicología clínica. Faltaba porque esa pestaña lista bajas desde 2026-01-01 (`desde`, sin control en pantalla).
- **Personas:** 3.882 CUIL tenían actividad pero no existían en `dim_personas` (solo estaban en Bajas SIAL). Se crearon como inactivas con los datos de Bajas SIAL (respaldo con la lista en `.agents/backups/2026-12-23_personas_creadas_desde_bajas_sial.csv`; se revierte borrando esos CUIL).
- **Pendiente:** que el proceso de Bajas Salud cree las personas que falten en cada carga; control de fecha "Desde" en la pestaña de bajas.
## 2026-12-23
### Documento de retención: repartición de la jefatura
- **Qué cambió:** `dim-gestiones-concurso.service.ts`: si el cargo del concurso no tiene actividad (un R-/TTR- o una vacante nueva), la repartición se toma de la asignada a mano o, si no, del último puesto del cargo base (el retenido o reemplazado). Prueba nueva en `puesto-documento.unit.test.ts`.
- **Por qué:** el PDF de retención de Kuchta (HNBM) decía solo "Jefe de Unidad (05)"; ahora "Jefe de Unidad (05) - UNID Nutrición".
### Crear cargo de una baja: especialidad obligatoria en CPH
- **Qué cambió:** `POST /dim-incidencias/bajas/:id/crear-cargo` acepta `especialidadId` y la vista previa devuelve las opciones del catálogo del puesto; en carrera 37, si el puesto tiene catálogo, no se crea el cargo sin especialidad. El modal de Bajas sin concurso muestra el selector.
- **Por qué:** los CPH no pueden quedar sin especialidad; hoy hay 301 cargos CPH sin ella (listado en `.agents/tasks/cph_sin_especialidad_2026-12-23.csv`, no versionado). El completado automático solo resuelve 1.
- **Verificación:** API y web `tsc` sin errores; vista previa probada contra Neon.
- **Pendiente:** completar las especialidades de esos 301 cargos con los datos que cargue Jorge.
### Baja de guardia de Pelazas (rol 001073306-1) y psicólogos de guardia del Tornú en 7
- **Qué cambió (laboratorio = producción):** se registró la baja del 12/04/2023 (cese de cargo, `RES/1660/MSGC/2023`) en `dim_puestos`, `dim_actividad_hechos` (cerrada, ligada a `CPH-G-06925`) y `dim_mapeo_cargo` (fuente `baja_manual`), con los datos de la pantalla de SIAL que pasó Jorge. `CPH-G-07357` pasó a No vigente: los psicólogos de guardia del HGAT quedan en 7 (6 ocupados y 1 vacante), como dice la norma POU.
- **Por qué:** el archivo de Bajas SIAL empieza el 01/01/2024, así que las bajas de 2023 no existen en el sistema. Se conservó `CPH-G-06925` porque tiene un suplente de guardia (`SG-01984`) apuntándole, un registro de concurso y la especialidad "psicólogo/a" de la POU; `07357` no tenía referencias.
- **Respaldo:** `.agents/backups/2026-12-23_cph_g_06925_07357_antes.csv`.
- **Documentos:** el cuadro de Autorización de la baja CPH ya no lleva el campo "Autorización" (`exportConcursoDocs.ts`).
- **Pendiente:** el concurso de `CPH-G-06925` tiene expediente "CARGO POU" (no es un expediente real); queda para la decisión sobre concursos sin expediente.

## 2026-12-28
### Carga Semanal del 27/12 (Jorge con Kiro)
- **Qué pasó:** la confirmación de las 10:46 se cortó a mitad (se cerró la terminal) y quedaron dos sesiones en `procesando`; después se lanzó otra desde Render por error.
- **Qué se hizo:** se descartaron las tres sesiones huérfanas (respaldo en `.agents/backups/2026-12-28_carga_*`) y se volvió a cargar desde local. Lo ya aplicado (51 puestos y actividades, 33 personas, 50 incidencias) quedó; la nueva sesión aplicó el resto (150 puestos modificados, 331 eliminados sin actividad). Completada 11:35, sin incidencias duplicadas.
### Norma POU por versiones (Jorge con Kiro)
- **Base:** tablas `dim_pou_norma_version`, `dim_pou_norma_fila`, `dim_pou_norma_accion` (migración `20270105000000`). Versión 1 vigente = RESOL-2026-3286-GCABA-MSGC (RS-2026-35826907) y su Anexo I IF-2026-35805870: 33 hospitales, 484 filas, 6.757 cargos. Encaja con la norma semanal.
- **Modificación de la POU** (Alta de cargos): vista tipo Triangulación (norma actual / norma nueva / diferencia / ocupados por día); acciones sobre cargos (alta, baja, transferencia, pasaje a POF); se guarda «En proceso de autorización». Reemplaza las 4 operaciones anteriores. Permiso nuevo `pou/editar_norma` (Alta-Cargo, Director, Administrador).
- **Anexo I** en Excel y PDF con el formato y los colores del IF, sin pie (lo agrega GEDO).
- **Cargos Históricos → Norma POU · versiones:** carga de la resolución que aplica las acciones (cargos nuevos vacantes, bajas a No vigente, transferencias que conservan el código dentro de CPH-G) y deja los pasajes a POF como solicitudes pendientes. Probado en una rama de Neon (borrada).
- **Triangulación:** compara contra la norma vigente; la semanal de Hacienda queda informativa.
- **Ajuste compartido:** `operaciones-cargo.ts` acepta como «en la norma» un cargo vinculado por `pou_id` aunque el nombre de su especialidad no coincida.
- Diseño y decisiones: `Doc/Planificacion/Sprints/PLAN_MODIFICACION_NORMA_POU.md`.
### Documentos de solicitud de cargos (Jorge con Kiro)
- Cargos Históricos → «Documentos» de cada expediente: Informe con el formato del IF-2026-38786898 (escudo, «G O B I E R N O …», destinatario DG de Administración y Desarrollo de Recursos Humanos, detalle por efector y carrera). Un expediente se divide en varios documentos; el texto es editable y lleva Observaciones. Tabla nueva `dim_solicitudes_alta_documento` (migración `20270105000200`).
### Sprint 32
- Plan reestructurado al estado del 23/12 (`SPRINT_32_BD_reestructuracion_dim.md`). Sin cambios en la base todavía.
### CEETPS: pedido de modificaciones (rama ceetps-revision-2026-12-15)
- **Quitada la pestaña "Concursos dim"** de `/concursos/ceetps` (`ConcursosCeetpsPage.tsx`) y borrado `DimConcursosCeetpsTab.tsx`. Por qué: ya no hace falta (pedido de Agustín).
- **Fecha de disposición / Fecha apto médico (etapa 5):** no se podía tipear. Causa: el campo guardaba en cada cambio y, al escribir el año, el input entrega fechas a medias ("0002-12-28") que se guardaban y volvían atrás. Ahora se guarda al salir del campo; una fecha incompleta o con año < 1900 muestra error y no se guarda (`DesignacionCeetps.tsx`). Revisados los demás inputs de fecha del módulo: guardan con botón o son de lectura, sin el defecto.
- **"Resolución a la firma":** el número de la resolución de convalidación se habilita solo con ese check marcado (`campoHabilitado` en `designacionCampos.ts`, con prueba). Si se desmarca con el número cargado, el número se conserva.
- **Punto 7 (números únicos y correlativos):** Agustín pidió dejarlo.
- **Pendiente:** etapa 1 de solo lectura con la pantalla de Gestión de Cargos, formato DI/RESOL/RESFC, velocidad, prueba en navegador.
- **Etapa 1 en el módulo CEETPS:** ahora muestra la misma pantalla de Gestión de Cargos › Concurso (`Etapa1Form`) en solo lectura (`Etapa1GestionLectura.tsx`, conectado en `ConcursoCeetpsWizard.tsx`); se ocultó el aviso viejo "SGRASV desde su panel de autorizaciones" en ese caso. Verificado en el navegador contra laboratorio (solo lectura): 7 campos con sus valores, ninguno editable.
- **Formato DI / RESOL / RESFC:** `NumeroDocumentoInput.tsx` + `lib/numeroDocumento.ts` (con prueba) arman `DI-AAAA-N-GCABA-ORG`, `RESOL-AAAA-N-GCABA-ORG` y `RESFC-AAAA-N-MHFGC` (número de hasta 6 dígitos, sin rellenar, como en los datos). Organismo por defecto: sigla del efector, editable. Aplicado a Disposición de llamado (etapa 2), Disposición de designación y Resolución de convalidación (etapa 5) y Disposición de desierto (modal). Los valores viejos que no tienen el formato se muestran y se conservan hasta cargar uno completo. La API no valida el formato (sigue aceptando texto).
- **Pendiente:** velocidad; probar en navegador el tipeo de fechas y el guardado de los números (escribe en laboratorio: requiere OK).
- **Velocidad (solo diagnóstico, sin cambios):** medido contra laboratorio con scripts de solo lectura dentro del contenedor (borrados al terminar). Cada consulta a Neon tarda 177–355 ms desde esta PC aunque sea trivial: el costo es el viaje, no la base. Detalle del concurso (`getConcursoDimDetalle` / `respuestaModulo`): 21–26 consultas, ~3,5 s, porque cada `include` de Prisma es una consulta en serie. Lista de concursos CEETPS: 12 consultas, 2,5 s en el servicio y 4–5 s por HTTP; una de ellas ordena por expediente toda `dim_concurso` (718 ms). Al abrir la página, `/auth/refresh` tarda ~1,9 s y frena todo lo demás. Producción corre en Render Oregon (región de su Neon sin verificar): debería ser más rápido que acá.
- **Pendiente:** decidir el arreglo de velocidad con Agustín; probar en navegador el tipeo de fechas y el guardado de números (escribe en laboratorio: requiere OK); commit.
### Velocidad del módulo CEETPS (aprobado por Agustín)
- **Causa:** cada `include` de Prisma es una consulta aparte, en serie; contra Neon cada viaje cuesta 177–355 ms desde esta PC. La lista además ordenaba toda `dim_concurso` por expediente en SQL.
- **Qué cambió:** `concursoLectura.ts` (nuevo, `cargarConcursoLectura`: concurso y relaciones en paralelo, misma forma que el include; solo lectura, las escrituras siguen con `cargarConcurso`); `getConcursoDimDetalle` lo usa y pide el puesto del rol de la baja en la misma tanda; `respuestaModulo.ts` pide el concurso, el detalle, etiquetas y persona designada en paralelo y toma el efector del detalle; `listDimConcursosService` ordena por expediente en la API solo lo filtrado (`idsOrdenadosPorExpediente`) y pide las relaciones de la página en paralelo (`conRelacionesDeLista`).
- **Resultado (HTTP, laboratorio):** detalle CEETPS 3,6 → 1,8 s; detalle de Gestión de Cargos 3,5 → 2,0 s; lista CEETPS 4,3–5 → 2,0–2,2 s.
- **Verificación:** pruebas nuevas/ajustadas (`dim-concurso-lectura`, `dim-incidencias.concursos`, `concursos-ceetps-dim`); API 2243 pasan, 3 fallan en `dim-cargos-selector-operaciones` y ya fallaban antes de estos cambios. Contra laboratorio (solo lectura): 200 filas de la lista idénticas a las del include viejo y orden por expediente idéntico al SQL viejo en los 2772 concursos (asc y desc). Scripts de medición borrados del contenedor.
- **Pendiente:** `/auth/refresh` (~1,9 s al abrir cada página) sin tocar; avisar a Jorge que `etapa1.service.ts` y `dim-incidencias.service.ts` cambiaron; prueba de escritura en navegador (requiere OK); commit.
### Renovación de sesión (/auth/refresh) más rápida
- **Causa:** 4 consultas en fila (usuario → rol → role_permisos → permisos) en cada recarga de página, que frena todo lo demás.
- **Qué cambió:** `auth.service.ts` (`refreshService` pide usuario, rol y permisos juntos por el id del usuario; el admin sigue con todo el catálogo) y `permisos.service.ts` (`getPermisosEfectivos` en una consulta en vez de dos; lo usa el login). Prueba nueva `auth-refresh-sesion.unit.test.ts`.
- **Resultado:** por HTTP 0,9–1,9 s → 0,37–0,72 s (laboratorio). Comparado en laboratorio (solo lectura) contra la forma vieja para los 25 usuarios activos: 0 diferencias en rol, permisos y token. API: 2247 pruebas pasan; siguen las 3 fallas previas de `dim-cargos-selector-operaciones`.
- **Pendiente:** prueba de escritura en navegador (requiere OK); avisar a Jorge (también cambió auth y permisos); commit.
### Prueba con escritura en laboratorio (ENF-07344, con OK de Agustín)
- **Método:** API verificada contra `ep-crimson-band`; foto de las 111 tablas (conteo + md5) y respaldo `row_to_json` de la fila del concurso; pruebas por la UI con Playwright; foto posterior; restauración de la fila con `jsonb_populate_record`; foto final.
- **Resultado:** tipear la fecha de disposición día/mes/año funciona y se guarda al salir (2027-01-25); el número DI se guarda armado (`DI-2026-02-GCABA-DGAYDRH`); con "Resolución a la firma" marcado se habilita la convalidación y se guarda `RESFC-2026-123-MHFGC`. Solo cambió `dim_concurso_ceetps` (la fila propia). Restaurada: foto final igual a la inicial en las 111 tablas (0 diferencias). Scripts y fotos borrados del contenedor; respaldo en el scratchpad de la sesión.
- **Bug encontrado y corregido:** el input de fecha acepta años de 6 dígitos ("12027-01-22") y el control "año < 1900" comparaba texto, así que "20271" habría pasado. Ahora exige `AAAA-MM-DD` desde 1900 (`DesignacionCeetps.tsx`). Web: tsc OK, 344 pruebas pasan.
- **F5:** probado en el navegador con admin: la recarga mantiene la sesión con el refresh nuevo (0,37–0,73 s; el primero tras un rato sin uso ~1,8 s por la conexión nueva a Neon). Con un usuario común no se probó (sin credenciales).
- **Pendiente:** commit; avisar a Jorge.
### Revisión de código de lo hecho hoy (skill code-review, nivel high)
- **Corregido:** (1, importante) `NumeroDocumentoInput` no dejaba vaciar un número y un número a medio editar seguía enviando el valor viejo (modal de desierto, etapa 2 y etapa 5): ahora un número incompleto o borrado vale vacío; un valor con el formato anterior se conserva hasta cargar uno nuevo completo. (2) En la etapa 5 se guardaba al pasar de una parte a otra del número: ahora solo al salir del componente. (3) Al pasar por RESFC el organismo quedaba en MHFGC al volver a DI/RESOL (`partesTrasEco`, con prueba). (4) Etapa 1 de lectura quedaba en "Cargando…" si fallaban los catálogos. (5) El error de fecha no se borraba al volver al valor guardado. (6) Regla del admin duplicada en `refreshService`: ahora usa `getPermisosEfectivos`. (7) Comentario desactualizado del orden por expediente. (8) Control de fecha a función `fechaInvalida` con prueba.
- **No corregido:** entradas de la bitácora fuera de orden en commits de sesiones anteriores (12-21 y 12-22); no son de hoy.
- **Verificación:** web tsc OK y 348 pruebas pasan; API tsc (build) OK, 2247 pasan, 3 fallas previas de `dim-cargos-selector-operaciones`.
### Merge y push a producción (con OK de Agustín)
- **Qué cambió:** commit `197500d6` en `ceetps-revision-2026-12-15` (21 archivos, sin migraciones; 0 NUL y 0 CR en el diff), merge fast-forward a `main` y push a `origin/main` y `jorge-loyo/main` (`eb34db1a..197500d6`). Viajan también 3 commits previos de documentación de la rama.
- **Verificación:** la API de producción (`https://srrhh-v2.onrender.com`) responde 401 sin sesión en `/auth/refresh` y en la lista de concursos. No verifiqué con sesión que el deploy nuevo ya esté activo. (`srrhh-api.onrender.com` no existe: `x-render-routing: no-server`.)
- **Pendiente:** avisar a Jorge (cambiaron auth, permisos, `etapa1.service.ts`, `dim-incidencias.service.ts` y el módulo CEETPS); probar en producción con un usuario común; commitear esta entrada de bitácora.
### Limpieza de código muerto en CEETPS
- **Qué cambió:** se borró `apps/web/src/modules/concursos-ceetps/pages/ConcursoCeetpsDetail.tsx` (693 líneas, ningún archivo lo usaba) y la exportación sin uso `ConcursoCeetpsDimWizard` de `apps/web/src/modules/concursos-dim/pages/ConcursoDimWizard.tsx` (el comentario ahora dice solo CPH).
- **Por qué:** evitar confundir la pantalla vieja con la vigente (`ConcursoCeetpsWizard`).
- **Verificación:** `tsc --noEmit` sin errores; vitest web 348/348.
- **Pendiente:** commit y push (sin hacer, esperan OK).

## 2026-12-29

### CPH: pestañas "Jurados" y "Órdenes de mérito" leen las tablas nuevas (rama `cph-pestanas-dim`)
- **Causa:** las dos pestañas consultaban las tablas viejas (`sorteos_jurado`, `ordenes_merito`), mientras el wizard actual guarda en `dim_*`.
- **Qué cambió:** consulta nueva `GET /dim-concursos-cph/ordenes-merito-vigentes`; la de jurados (`dim_*`) devuelve además el nombre del hospital; `JuradosTab.tsx` y `OrdenesMeritoTab.tsx` usan esas dos consultas; se quitó el hook viejo sin uso `useOrdenesMeritoVigentes`. Prueba nueva `dim-cph-pestanas.unit.test.ts`.
- **Verificación:** web tsc OK y 348 pruebas pasan; API build (tsc) OK y las 2 pruebas nuevas pasan; siguen 3 fallas previas de `dim-cargos-selector-operaciones` (iguales sin estos cambios). Sin migraciones ni escrituras en ninguna base.
- **Pendiente:** ver las pestañas en el navegador (requiere reconstruir la API local); commit; botón "Importar CSV" de CPH; revisar permisos de las consultas.

### Prueba en navegador de las pestañas CPH (con OK de Agustín)
- **Qué se hizo:** API local reconstruida con `docker-compose.laboratorio.yml` (`ep-crimson-band`); inicio de sesión con `admin`; solo se abrieron las dos pestañas.
- **Resultado:** las dos consultas nuevas responden 200 y la pantalla carga sin errores. Ambas vienen vacías: no hay jurados confirmados ni órdenes de mérito vigentes en las tablas nuevas, así que no se vieron filas con datos.
- **Pendiente:** commit.

### Importación CSV de concursos CPH: en pausa (decisión de Agustín)
- **Estado:** pestañas resueltas en el commit local `02c02b26` (rama `cph-pestanas-dim`, sin push). Agustín decidió rehacer la importación sobre `dim_*` más adelante.
- **Riesgo mientras tanto:** el botón "Importar CSV" sigue visible y escribe en las tablas viejas.
- **Falta para diseñarla:** un ejemplo real del CSV; definir si crea concursos o solo actualiza (riesgo de duplicados).

### Filtros de CPH y CEETPS, primera parte: botones de estado, Etapa y Etiquetas
- **Causa:** el listado pasó a `dim_*` pero el panel de filtros quedó del modelo viejo: Etapa y Etiquetas no se enviaban, y tres botones de CEETPS pedían estados que no existen en `dim_concurso` (error 500).
- **Qué cambió:** la API acepta `etapa` y `etiquetaIds`; la regla etapa/sub-estado pasó a `@srrhh/types` (la usan la fila y el filtro); `useBandejaGestionDim` los envía; CEETPS muestra Autorizado, Activo, Finalizado y Suspendido.
- **Verificación:** web 349 pasan y tsc OK; API 2254 pasan, 3 fallas previas, build OK. En laboratorio (solo lectura): las etapas suman el total (CPH 744 + 2 sin etapa definida; CEETPS 662) y Etiquetas solo trae filas con la etiqueta.
- **Pendiente:** Sub-estado, Persona del orden de mérito, Validado, Tipo de cargo, Documentación faltante; fecha (renombrar a "Fecha de carga" y corregir rango); commit. Encontrado, sin tocar: "Etiquetar varios" guarda como `concurso_cph` aunque la lista sea `dim_*`.

### Filtros, segunda parte: Sub-estado y Tipo de cargo
- **Qué cambió:** la API acepta `subEstado` (CPH o CEETPS) y `conduccion`; `useBandejaGestionDim` los envía. Conducción usa `esConduccionPorPrefijo`/`esConduccionPorLiteral` (el puesto solicitado manda sobre el del cargo). La primera parte quedó en el commit `0382a845`.
- **Verificación:** web 350 pasan y tsc OK; API 2258 pasan, 3 fallas previas, build OK. En laboratorio (solo lectura): los sub-estados probados coinciden con lo guardado; conducción 88 + ejecución 658 = 746 (CPH).
- **Pendiente:** commit; Persona del orden de mérito, Validado, Documentación faltante; fecha; "Etiquetar varios".

### Filtros, tercera parte: Persona del orden de mérito y Validado
- **Qué cambió:** la API acepta `personaOm` y `validado` (solo CPH) y la pantalla los envía. "Con persona elegida" incluye la cargada por referencia (36 concursos sin persona del padrón). La segunda parte quedó en el commit `7c5f2895`.
- **Verificación:** web 351 pasan y tsc OK; API 2262 pasan, 3 fallas previas, build OK. En laboratorio (solo lectura): con persona 61 + sin persona 685 = 746; validados 0 (ninguno cargado) + sin validar 746.
- **Pendiente:** commit; fecha ("Fecha de carga" y rango); "Etiquetar varios"; Documentación faltante (falta definir). Avisar a Jorge: `dim-concursosCph.service.ts` filtra `personaOm` sin contar la referencia.

### Filtros, cuarta parte: Fecha de carga
- **Causa:** el filtro comparaba `created_at` (con hora) contra la medianoche: con el mismo día en "desde" y "hasta" no traía nada. Además el rótulo decía "Fecha de expediente", dato que `dim_*` no guarda.
- **Qué cambió:** días completos en horario de Argentina; fecha validada como AAAA-MM-DD; rótulo "Fecha de carga". El orden "Fecha de expediente" no cambió (ordena por número de expediente). La tercera parte quedó en el commit `d5de7d5c`.
- **Verificación:** web 351 pasan y tsc OK; API 2264 pasan, 3 fallas previas, build OK. En laboratorio (solo lectura): un solo día trae 10 (CPH) y 13 (CEETPS), antes 0.
- **Pendiente:** commit; "Etiquetar varios"; Documentación faltante (falta definir).

### "Etiquetar varios" en las listas de concursos
- **Causa:** el etiquetado masivo mandaba siempre `concurso_cph` (tabla vieja), aunque la lista es de `dim_concurso`; la fila individual sí usaba `dim_concurso`.
- **Qué cambió:** función única `entidadEtiqueta` para los dos casos, con prueba. La cuarta parte de filtros quedó en el commit `885c173e`.
- **Verificación:** web tsc OK y todas las pruebas pasan. No probado con escritura en laboratorio (requiere OK). Sin verificar si quedaron etiquetas puestas antes en la tabla vieja.
- **Pendiente:** commit; probar etiquetando en laboratorio; Documentación faltante; CSV; permisos; push.

### Prueba del etiquetado masivo en laboratorio (con OK de Agustín)
- **Método:** foto de las tablas, etiqueta existente sobre 2 concursos CPH desde la pantalla, foto posterior (commit probado: `e98ca229`).
- **Resultado:** el servidor respondió 403 a los dos pedidos: el usuario `admin` de laboratorio tiene rol `director` y ningún rol tiene permiso del módulo `etiquetas`; solo etiqueta el rol `admin`. No se escribió nada (0 diferencias). La pantalla muestra un tilde de éxito aunque diga "aplicada a 0 de 2".
- **Pendiente:** probar con un usuario de rol `admin`; decidir qué roles deben poder etiquetar; mostrar error cuando falla el etiquetado masivo.

### Mensaje de "Etiquetar varios" cuando falla
- **Causa:** el aviso de éxito se mostraba siempre, aunque no se hubiera aplicado a ninguno.
- **Qué cambió:** `resultadoEtiquetado` (con prueba): éxito solo si se aplicó a todos; si no, error con el motivo (falta de permiso o cuántos fallaron) y la selección queda para reintentar.
- **Verificación:** web tsc OK y 356 pruebas pasan; en el navegador, con el rol `director`, sale "no tenés permiso para etiquetar" (el pedido se rechaza, no escribe).
- **Pendiente:** commit.

### Filtro "Con documentación faltante" y prueba de filtros en navegador
- **Qué cambió:** la API acepta `conFaltantes` (regla del listado anterior sobre `dim_*`, ahora también exige datos en `c2-inscripcion ex`) y la pantalla lo envía.
- **Verificación:** web 357 pasan y tsc OK; API 2267 pasan, 3 fallas previas, build OK. En laboratorio coincide con un cálculo aparte (729 de 746). En el navegador respondieron bien los filtros tocados en CPH y CEETPS (solo lectura).
- **Observación:** 728 de esos 729 no tienen fecha de autorización (y ninguno fecha de orden de mérito ni de IFACS): con los datos actuales el filtro casi no distingue.
- **Pendiente:** commit; push; "Mis efectores" sin probar (el usuario de prueba no tiene efectores); etiquetado con rol `admin`.

### Regla de frontend modular
- **Qué cambió:** sección "Frontend modular" en el `CLAUDE.md` personal de Agustín y recordatorio de revisar lo que hace Jorge con el Sprint 27 antes de tocar frontend.
- **Pendiente:** ninguno en el repo.

### Merge con `jorge-loyo/main` (a7b37bf8)

- **Qué cambió:** se juntaron los 12 commits de Jorge del 28/12 (norma POU por versiones, Anexo I, documentos de alta de cargos) con los 8 de `cph-pestanas-dim`. Sin conflictos.
- **Verificación:** web 366 pruebas OK, tipos y build OK. API 2270 OK y 3 fallas que ya existían (`dim-cargos-selector-operaciones`), tipos OK.
- **Migraciones:** las 3 nuevas (20270105*) son de Jorge y ya estaban en su `main`. Mis cambios no agregan ninguna.
- **Pendiente:** subir a `origin/main` y `jorge-loyo/main` (despliega producción), con confirmación.
