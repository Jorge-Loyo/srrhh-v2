# Sprint 31: para Jorge (14/12)

Documento vivo: se actualiza a medida que avanzan las pruebas.

## Necesito de vos

- [ ] **Claves de laboratorio de AlexisJeremias y de Joel Estrada**, para probar la etapa 1. Pasámelas por privado, no las escribas acá.
- [ ] **`kpisDotacion`:** el test que te da en rojo acá pasa, solo y con toda la suite. ¿Me pasás el error que te sale?

## Para que decidas

- [ ] **Retenciones, fecha "Retiene desde":** 1.792 de 1.795 muestran 08/11/2026, que es la fecha de la primera carga. 1.530 de esas tienen documentos de años anteriores. En la demo se puede leer como fecha real de la retención. Opciones: cambiar el texto a "En el padrón desde", ocultar la fecha cuando es la de la primera carga, o dejarlo.
- [ ] **Alertas de vencimiento:** al eliminar una alerta, los avisos que ya generó quedan. ¿Es lo esperado?
- [ ] **Demo sobre producción:** "Pasar a No vigente" y "Crear cargo" no se pueden deshacer desde la pantalla. Conviene elegir de antemano los casos a mostrar.

## Para que sepas

- **POU:** la triangulación y la comparación siguen leyendo la tabla vieja `cargos`. La triangulación fallaba siempre (pedía una columna inexistente); ya responde, pero con datos que pueden estar desactualizados.
- **Exportar todos los cargos** tarda unos 18 s. Una vez, la consulta siguiente se quedó sin conexión a la base; no se volvió a repetir. Conviene no hacerlo en la demo.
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
| Alta por baja | Pendiente | Te aviso antes |
| Etapa 1 | Pendiente | Faltan las claves. Te aviso antes |

La carga semanal con un padrón nuevo conviene que la corras vos o hacerla juntos: cambia demasiadas tablas para revertirla con confianza.

## Subido a `main`

- `a386ac2f`: triangulación POU, y 400 (no 500) para un id mal formado.
- `bf7260f3`: pantalla de error propia y formato de Dotación MSGC.
- `61af70d2`: tarjetas de bajas e indicadores de cargos sobre `dim_*`.
- `ae4b98af`: el aviso de vencimiento decía "1 días".
