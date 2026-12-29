# Modificación de la norma POU (diseño)

> **Estado:** borrador para revisión de Jorge (28/12/2026).
> **Norma de partida:** RESOL-2026-3286-GCABA-MSGC (GEDO RS-2026-35826907-GCABA-MSGC, 07/08/2026, EX-2026-32260736-GCABA-DGAYDRH) y su Anexo I IF-2026-35805870-GCABA-DGAYDRH (`Doc/Normas/`). Es la norma vigente; no se carga historia anterior. El anexo coincide con `Doc/Referencias/POU/POU_DECRETO_315-22_y_modificaciones_-_HISTORICO__ULTIMO_ANEXO.csv`.
> **Reemplaza:** las cuatro operaciones actuales de «Modificación de la POU» en Alta de Cargos (agregar, modificar, eliminar, pasar POU a POF).

## 0. Decisiones (Jorge, 28/12/2026)

- **Solo se genera el anexo** (Excel y PDF). El proyecto de resolución no.
- **La norma es la de la resolución** (versión vigente en el sistema): es ley y contra ella se mide todo.
- **La norma semanal** (`dim_pou_ocupacion`, del Excel de la Carga Semanal) es informativa: es lo que Hacienda declara y paga. Debe encajar en la norma; se muestra como control y se marcan las diferencias.
- Tablas nuevas con esquema `dim_`.
- Se pueden elegir todos los cargos; las acciones son alta, baja, transferencia (también de cargos ocupados) y pasaje a POF (dispara altas POF aparte).

## 1. Qué hace

1. El usuario abre «Modificación de la POU» y ve, por hospital y fila de la norma (perfil + especialidad), una tabla como la de Triangulación:
   - **Norma actual:** Diaria · Semanal · Activos · Vacantes · Retenidos. Cada número abre la lista de cargos (código, estado, ocupante, día).
   - **Norma nueva (editable):** Diaria · Semanal, y las acciones sobre cargos concretos que elige de la lista.
   - **Diferencia:** cargos que la norma nueva pide frente a los que quedan en el sistema.
   - **Ocupados por día:** lunes a domingo, coloreado contra la diaria nueva.
2. Puede tocar varios hospitales, puestos y especialidades en la misma modificación, y agregar filas que el hospital no tenía.
3. **Acciones sobre cargos:**
   - **Alta:** se crean cargos POU nuevos (CPH-G) en esa fila.
   - **Baja:** el cargo elegido pasa a No vigente.
   - **Transferencia:** un cargo POU (ocupado o vacante) se mueve a otro hospital, puesto o especialidad. Baja en una fila y sube en otra.
   - **Pasaje a POF:** el cargo sale de la POU y dispara el alta POF que corresponde.
4. **Guardar** crea una versión de la norma «En proceso de autorización» y muestra el resumen: cargos que se crean, que pasan a No vigente, transferidos y pasados a POF. No toca cargos todavía.
5. **Anexo:** de la versión se genera el anexo con el mismo formato del IF, exportable a Excel y PDF, para adjuntar al expediente.
6. **Resolución:** en Cargos Históricos se carga el número de resolución (y fecha). Recién ahí se aplican las acciones sobre los cargos, la versión pasa a **Vigente** y la anterior a **Reemplazada**.

## 2. Formato del anexo (copiado del IF)

- Título: «ANEXO - PLANTAS ORGANICAS DE URGENCIA (POU) - Hospitales -».
- Grupos: HOSPITALES GENERALES DE AGUDOS · HOSPITALES GENERALES DE NIÑOS · HOSPITALES DE SALUD MENTAL · HOSPITALES MONOVALENTES.
- Dentro de cada grupo, dos secciones: «DOTACIONES DIARIAS» (hospitales sin semanal) y «DOTACIONES DIARIAS Y SEMANALES».
- Una tabla por hospital, con el nombre como en el IF (p. ej. `Hospital General de Agudos "Dr. Teodoro ÁLVAREZ"`):
  PERFIL · ESPECIALIDAD · Planta Orgánica de Urgencia (Dotación Diaria: [· Dotación Semanal:]) y fila de totales.
- Perfiles del anexo: Jefe de UNIDAD · Médico/a (PROFESIONAL GUARDIA) · Médico/a con Especialidad en · Profesional · Técnico/a en.
- Pie: número IF (vacío hasta que GEDO lo asigne) y «Página X de N».

## 3. Tablas nuevas (esquema `dim_`)

| Tabla | Contenido |
|---|---|
| `dim_pou_norma_version` | Una fila por versión: resolución, anexo IF, expediente, estado (`en_autorizacion`, `vigente`, `reemplazada`, `anulada`), vigente desde, versión base, usuario, fechas. |
| `dim_pou_norma_fila` | La norma completa de cada versión: sigla, grupo, nombre del hospital en el anexo, perfil del anexo, especialidad, tipo de cargo y especialidad del catálogo `dim_*`, diaria, semanal, orden. |
| `dim_pou_norma_accion` | Acciones de la versión: tipo (`alta`, `baja`, `transferencia`, `pasaje_pof`), cargo elegido, fila origen y destino, cantidad, cargos creados y fecha en que se aplicó. |

`dim_pou_decreto` y `dim_pou_decreto_cargas` (vacías) quedan reemplazadas y se borran en el Sprint 32.

## 4. Pasos

1. **Carga inicial:** leer el anexo IF-2026-35805870 y cargarlo como versión 1 **Vigente**, con su resolución RESOL-2026-3286-GCABA-MSGC (RS-2026-35826907) y el expediente EX-2026-32260736-GCABA-DGAYDRH. Mapear nombre de hospital → sigla (`dim_pou_decreto_mapeo`) y perfil/especialidad → catálogo. Informe de lo que no mapee y comparación contra la norma semanal (`dim_pou_ocupacion`).
2. **API:** leer la versión vigente con los cargos del sistema por fila; guardar una modificación; listar versiones; cargar resolución y aplicar (en una transacción, con resumen); exportar el anexo.
3. **Vista editora** en Alta de Cargos, con modales para ver y elegir cargos (sin cambiar de página).
4. **Anexo** en Excel y PDF.
5. **Históricos:** versiones de la norma con su estado y la carga de la resolución.

## 5. Decisiones sobre acciones y permisos (Jorge, 28/12/2026)

1. **Triangulación:** compara contra la norma vigente; la semanal queda como columna informativa.
2. **Transferencia:** si el cargo sigue en la misma norma y carrera (CPH-G → CPH-G, otro hospital, puesto o especialidad), conserva su código y se va con la persona. Si cambia de carrera o de norma (por ejemplo pasa a planta o POF), se crea un código nuevo.
3. **Pasaje a POF:** el ocupado pasa a POF con la persona; el vacante va a concurso (regla actual).
4. **Anexo:** completo, con todos los hospitales, como el IF (pendiente de confirmar si además hace falta uno solo con los modificados).
5. **Proyecto de resolución:** no se genera; solo el anexo.
6. **Permisos:** guarda la modificación y carga la resolución el rol **Alta de cargo**, y sus superiores **director** y **admin**.

## 6. Avance (28/12/2026)

| Parte | Estado |
|---|---|
| Tablas `dim_pou_norma_*` y versión 1 (RESOL-2026-3286) | ✅ 484 filas, 33 hospitales, 6.757 cargos; encaja con la norma semanal |
| Vista de modificación (Alta de Cargos → Modificación de la POU) | ✅ reemplaza las 4 operaciones anteriores |
| Anexo I en Excel y PDF | ✅ formato del IF; **sin pie** (el número IF y el paginado los pone GEDO) |
| Cargos Históricos → Norma POU · versiones, carga de la resolución | ✅ probado en una rama de Neon |
| Triangulación contra la norma vigente | ✅ la semanal (Hacienda) queda como columna informativa; en violeta las filas que no coinciden |
| Colores del IF en el Anexo I | ✅ paleta por grupo (Agudos azul, Niños violeta, Salud Mental dorado, Monovalentes verde) |
| Documentos de solicitud de cargos (Alta de cargos → Históricos → Documentos) | ✅ formato IF-2026-38786898; un expediente se divide en varios documentos; texto editable con Observaciones |

Decisiones de esta etapa (Jorge):
- **Pasaje a POF:** al cargar la resolución queda una solicitud «Pasar POU a POF» pendiente; el usuario sigue su circuito de autorización.
- **Cargos nuevos POU:** Vigente + Vacante, con el modelo (carrera, puesto, especialidad, prefijo) de un cargo de la misma fila o, si no hay, de otro hospital con el mismo perfil y especialidad. No se les crea concurso: los concursos de guardia se vinculan a vacantes libres.
- **Transferencia:** mismo prefijo de código → conserva el código y se va con su ocupante; prefijo distinto → código nuevo, la actividad abierta pasa al cargo nuevo y el anterior queda No vigente.
- Un cargo vinculado a su fila de la norma (`dim_cargos.pou_id`) se considera en la norma aunque el nombre de su especialidad no coincida (afecta también a las solicitudes de Alta de cargos).
- Los técnicos de la norma (instrumentación quirúrgica, radiología, hemoterapia) no tienen cargos POU en el sistema: no se pueden crear ni mover cargos en esas filas hasta que exista uno de referencia.
