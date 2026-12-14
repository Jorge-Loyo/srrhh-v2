# Guion de la demo del 18/12

Borrador. Recorrido de **solo consulta**: ningún paso guarda nada. Se probó el 14/12 con `admin` (rol `director`), en local contra la base de laboratorio.

## Antes de empezar

- Abrir la aplicación unos minutos antes y entrar una vez a cada pantalla: la primera carga es lenta.
- Elegir de antemano la persona del paso 3 y abrir su cadena de mando: no carga para 1 de cada 7 (residentes y guardias, sobre todo).
- La sesión se cierra al recargar la página. Navegar siempre por el menú.
- No tocar **Guardar**, **Suspender concurso**, **Pasar a No vigente** ni **Crear cargo**: escriben en la base real y varios no se deshacen desde la pantalla.
- No exportar "todos los cargos": tarda unos 18 s.

## Recorrido

| # | Pantalla | Qué mostrar | Qué decir |
|---|---|---|---|
| 1 | Inicio | Hub de accesos | Punto de entrada único |
| 2 | Dotación | Listado, filtros, columna «En el padrón desde» | La fecha es la de ingreso al padrón cargado, no la de ingreso de la persona |
| 3 | Personas | Buscar y abrir el panel lateral: cargos, concursos, cadena de mando | Todo sobre una persona en un solo lugar |
| 4 | Cargos | Tarjetas por estado, filtro por efector, panel de un cargo | Vigentes, vacantes y en validación |
| 5 | Gestión de Cargos → Concurso | Bandeja común CPH y CEETPS | Acá se hace la etapa 1 (caratulación) |
| 6 | Concursos CPH | Abrir `R-CPH-G-03535` (etapa 2, sorteo de jurado) | Etapas 2 a 5: jurado, examen, IFACS/INSAL, designación |
| 7 | Concursos CEETPS | Abrir uno en etapa 2 | Mismo recorrido para enfermería y técnicos |
| 8 | Incidencias → Retenciones | Filtros y mapa titular → cargo retenido → suplente | Quién retiene, a dónde se fue y quién suple |
| 9 | Incidencias → Puestos sin cargo y Bajas sin concurso | Listados y contadores | Lo que queda por resolver |
| 10 | Incidencias → Vencimientos | Conducción y estructura | Alertas por rol |

`ENF-00694` es trabajo real de usuarios: se puede mostrar, sin editarlo.

## Fuera de la demo

- Transferencias: todavía no se prueban.
- Carga de la etapa 1, operaciones de la POU y Actualizador de Cargos: no se muestran.
- Ninguna escritura en vivo.
