# Sprint 31: para Jorge (14/12)

Documento vivo: se actualiza a medida que avanzan las pruebas.

## Necesito de vos

Las pruebas que faltan quedan de tu lado y no entran en la demo: etapa 1 con un Supervisor y con SGRASV, POU y Actualizador de Cargos. Las transferencias todavía no se prueban.

- [ ] **`kpisDotacion`:** le di 30 s al test que importa el CTE (acá tarda 1 s, a vos 5,3 s con límite de 5). Confirmame que ya te pasa.

## Para que decidas

- [x] **Permisos (arreglado y subido):** con la limpieza de hoy, **Concursos CPH no abría para nadie**, tampoco para `admin` («Sin acceso a ninguna pestaña»): la pantalla seguía exigiendo `tab:concursos`, `tab:jurados` y `tab:ordenes-merito`. Ahora pide `concursos-cph/ver`. Además, **guardar en el asistente CEETPS daba 403** a quien no es `admin`: la API pedía `dim-concursos-ceetps/editar`, que no existe; ahora `concursos-ceetps/editar`.
- [ ] **Más permisos que la API pide y no existen** (solo `admin` pasa): `etiquetas/crear`, `ordenes_merito/crear`, `cargos/editar`, `tareas/ver_kanban_sgrasv`, `tareas/asignar_concurso`. No los toqué: decime cuáles se siguen usando.
- [ ] **Transferencias, confirmame la regla:** «Crear cargo» duplicaba el cargo porque no miraba la actividad abierta (en el padrón del 13/12, 49.258 de 49.296 ya tienen cargo). Con el arreglo el botón es «Confirmar»: si el puesto ya tiene cargo en el efector destino, usa ese; si no tiene, lo crea, lo vincula a la actividad y da por resuelto el «puesto sin cargo»; si el cargo está en otro efector, rechaza. Asumí que la persona **no** conserva el código que tenía en el efector de origen. Si debe conservarlo, avisame.
- [x] **Fecha de carga (resuelto):** la fecha que se mostraba como «Desde» o «Retiene desde» es la de carga (48.743 actividades con 08/11/2026). Ahora dice «En el padrón desde» en Retenciones, Dotación, Personas y los paneles de cargo. En «Puestos sin cargo» la columna es «Puesto desde», con la fecha real del puesto.
- [ ] **Cadena de mando: falla para 6.599 de 47.287 personas activas (14 %).** Su `cod_rep` no está en `dim_organigrama`: son unidades como «Residentes» o «Sup. Guardia» de los hospitales (40220501, 40220701, 40210021, 40221001, 40220601, 40220706…). Falta cargarlas en el organigrama o decidir de qué nodo cuelgan. La pantalla ahora dice el motivo. **Reverificado el 15/12 sobre `4807e9ff`** (tu cambio del organigrama sobre `dim_*`): sigue igual, 6.681 de 49.296 actividades vigentes (13,6 %) sin nodo; por ejemplo el CUIL 20433725035 (`cod_rep` 40210011) muestra «No se encontró nodo de organigrama para repartición: 40210011».
- [ ] **Organigrama, permiso del director:** con `admin` (rol `director`) la pantalla Estructura dice «Sin acceso»: el rol no tiene `organigrama/ver`. No pude ver la portada nueva (tarjetas y paneles). Si el 18 se muestra con un usuario que no sea `admin`, confirmá que su rol lo tenga.
- [ ] **Alertas de vencimiento:** al eliminar una alerta, los avisos que ya generó quedan. ¿Es lo esperado?
- [ ] **Alta por baja, rol de la baja (arreglado, para que sepas):** «Nueva Baja» no guardaba `id_sial_rol_baja`. Ahora toma el rol del último ocupante del cargo, el mismo que muestra el buscador. Los concursos creados antes con esta pantalla siguen sin rol.
- [ ] **Demo sobre producción:** "Pasar a No vigente" y "Crear cargo" no se pueden deshacer desde la pantalla. Conviene elegir de antemano los casos a mostrar. El recorrido propuesto está en `GUION_DEMO_18DIC.md`.

## Para que sepas

- **POU:** la triangulación y la comparación siguen leyendo la tabla vieja `cargos`. La triangulación fallaba siempre (pedía una columna inexistente); ya responde, pero con datos que pueden estar desactualizados.
- **Exportar todos los cargos** tarda unos 18 s. Una vez, la consulta siguiente se quedó sin conexión a la base. Conviene no hacerlo en la demo.
- **Pool de conexiones:** hoy a las 13:02 los contadores de autorizaciones y de tareas dieron 500 durante unos 25 s (`Timed out fetching a new connection`, límite 13, espera 10 s), sin exportación ni otras peticiones en curso en la API. Se recuperó solo. No encontré la causa.
- **Pool de conexiones, otra vez a la tarde:** volvieron los 500 en los mismos dos contadores. El log de la API muestra además `Error in PostgreSQL connection ... Operation timed out`: parece que se cortan conexiones abiertas con Neon y el pool queda esperando. Solo lo vi en local; conviene mirar los logs del servidor después del deploy.
- **Mapeo de cargos:** 111 filas de `dim_mapeo_cargo` apuntan a 94 códigos que no existen en `dim_cargos`. No afectó a las pruebas.
- **Tablero de KPIs:** "Bajas a validar" y "Bajas confirmadas" pasaron a "Bajas sin concurso" y "Bajas sin cargo", con los mismos totales que la pestaña. "Confirmadas" no tenía equivalente.
- **Indicadores de cargos:** salen de `dim_cargos` y coinciden con Distribución. Son la foto de hoy: sin comparación con el mes anterior, porque las tablas nuevas no guardan historial. No se probaron en pantalla porque `admin` como `director` no tiene Reportes.
- **Código sin uso:** `kpis/cargos-indicadores.service.ts` ya no lo llama ninguna ruta. Queda para borrar en el Sprint 32.
- **Dotación MSGC:** el formato nuevo de fechas y nombres se probó con tests, no en pantalla.

## Pruebas en laboratorio

| Prueba | Estado | Resultado |
|---|---|---|
| Alerta de vencimiento | Hecha, revertida | OK: crear, avisos, leer, pausar, eliminar |
| Bajas sin concurso | Hecha, revertida | OK: "Pasar a No vigente" y "Crear cargo" |
| Retenciones | Hecha (solo consulta) | OK: filtros, mapa y búsqueda |
| Alta por baja | Hecha, revertida | OK: crea concurso CPH, documento de inicio y abre el asistente. Como `director` la etapa 1 queda en solo lectura, como corresponde |
| Transferencias | Arreglada, todavía no se prueba | El formulario carga bien. La confirmación solo está probada con tests |
| Etapa 1 | La probás vos | No entra en la demo |

**Corrección sobre `ENF-00694`:** no parece una prueba. Entre el 09/12 y hoy hay 11 documentos de inicio cargados por varios usuarios reales, con expedientes reales. **El laboratorio ya se usa para trabajar: no borrar concursos ni documentos sin preguntar a quien los cargó.** Lo único claramente de prueba que encontré buscando por texto en las 111 tablas es el usuario `Prueba` (rol Supervisión de Concursos, activo).

La carga semanal con un padrón nuevo conviene que la corras vos o hacerla juntos: cambia demasiadas tablas para revertirla con confianza.

## Subido a `main`

- `a386ac2f`: triangulación POU, y 400 (no 500) para un id mal formado.
- `bf7260f3`: pantalla de error propia y formato de Dotación MSGC.
- `61af70d2`: tarjetas de bajas e indicadores de cargos sobre `dim_*`.
- `ae4b98af`: el aviso de vencimiento decía "1 días".
- `c3bde5f4`: más margen al test de `kpisDotacion`.
- `f3b7697d`: fechas dd/mm/aaaa en la confirmación de «Nueva Baja».
- `dc7f70d5`: confirmar una transferencia ya no duplica el cargo.
- El commit que trae esta lista: «Nueva Baja» guarda el rol de la baja, pestañas de Incidencias sin barra y carrera en el modal «Crear cargo».
