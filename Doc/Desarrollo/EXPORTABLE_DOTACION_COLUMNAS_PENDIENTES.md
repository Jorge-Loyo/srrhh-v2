# Exportable "Exportar dotación": estado de las 57 columnas y qué hay que agregar

> **Tipo:** análisis y pendientes (no es un contrato).
> **Fecha del análisis:** 2026-12-22. **Base consultada:** Neon `laboratorio` (`neondb`), solo lectura (transacción `READ ONLY`).
> **Decisión del 2026-12-22 (Agustín):** el exportable de la pantalla Dotación debe ser **tal cual el archivo de referencia**
> (`12 - Diciembre Dotacion 01-12-26.xlsx`, hoja `Dotacion`): mismas columnas y mismo orden. Las columnas de las que el
> sistema no tiene información no se sacan: **se documentan acá para agregar el dato**.

## 1. Cómo funciona hoy

- Botón "Exportar dotación" (`modules/dotacion/pages/DotacionPage.tsx`) → `descargarExcelUltimaCarga()` →
  `GET /api/v1/dim-dotacion/export-ultima-carga` → `exportDotacionFormatoService()` en
  `apps/api/src/modules/dim-dotacion/exportDotacionFormato.ts`.
- Genera una fila por `id_sial_rol` del padrón de la **última carga confirmada** de Cargos Salud
  (`dim_carga_padron_snapshot`, origen `cargos_salud`). **No usa los filtros de la pantalla.**
- Completa con `dim_puestos`, `dim_personas`, `dim_efectores`, `dim_carreras`, `dim_actividad_hechos` + `dim_cargos`
  (código de cargo y especialidad) y con un catálogo fijo generado desde la referencia
  (`catalogoDotacionReferencia.ts`, "no editar a mano").
- **Encabezados:** las 57 columnas coinciden con las del archivo de referencia, mismo nombre y mismo orden
  (verificado el 2026-12-22 con un script; `__tests__/dotacion-export-formato.unit.test.ts` prueba el formato de las filas,
  pero no compara los 57 encabezados contra el Excel).
  Lo que falta no es estructura: son **datos**.

## 2. Comparación de datos (referencia 1/12 contra descarga 22/12)

| | Referencia | Descarga de pantalla |
|---|---|---|
| Filas (un `ID_SIAL` por fila, sin duplicados) | 49.259 | 49.362 |
| Claves solo en uno de los dos | 168 | 271 |
| Claves en común | 49.091 | 49.091 |

**Cuidado al leer las diferencias:** los archivos son de fechas distintas (1/12 y 22/12). Parte de lo que cambia es
gente que se movió en tres semanas. Por eso se separan las diferencias estructurales (sección 3) de las que
probablemente son por fecha (sección 4).

## 3. Columnas con brecha: qué agregar

Estado: **A** = falta el dato en toda la base · **B** = el dato existe solo en tablas viejas (congeladas) ·
**C** = el dato se aproxima con un catálogo fijo · **D** = el dato existe pero está incompleto.

| Columna | Referencia | Exportable hoy | Estado | Qué hay que agregar |
|---|---|---|---|---|
| `CR_COMENTARIO` | 25.246 filas llenas | vacía | **A** | No está en ninguna tabla (0 en `ocupaciones`, no existe en `dim_*`). Definir fuente (¿quién lo carga?) y dónde guardarlo. |
| `SR_COMENTARIO` | 10.248 | vacía | **A** | La columna existe en `dim_actividad_hechos.sr_comentario` pero tiene solo **10** filas con valor. Falta cargar el dato; el exportable además no la lee todavía. |
| `DOCUMENTACION_JEFATURA` | 4.186 | vacía | **B** | Solo en `ocupaciones` (4.034 filas con valor). Falta columna en `dim_*` y carga. |
| `COMENTARIOS_JEFATURAS` | 2.341 | vacía | **B** | Solo en `ocupaciones` (2.195). Ídem. |
| `COMISION` | 24 | vacía | **B** | Solo en `ocupaciones` (23). Ídem. |
| `REPA_COMISION` | 24 | vacía | **B** | Solo en `ocupaciones` (23). Ídem. |
| `BLOQUEO_COMENTARIO` | 111 | vacía | **B** | Solo en `ocupaciones` (80). Ídem. |
| `COD_SITUACION` | 49.259 (todas) | vacía | **B** | Solo en `ocupaciones` (53.092). **No se calcula** desde `SITUACION_DE_REVISTA`: cada situación trae varios códigos (0, 29, 24, 21, 30, 31, 32, 3…). Hay que guardarlo. |
| `TIPO_DOC` | DNI 49.170 · LE 37 · LC 19 · DF 17 · DM 15 · FM 1 | siempre "DNI" | **A** | `dim_personas` no lo guarda y **el CUIL no lo determina** (el mismo prefijo aparece con DNI, DF y LC). Hay que agregar el campo a la persona. Impacto bajo: 89 filas (0,2 %). |
| `PUESTO` (código) | código real por fila | un código por clave (catálogo) | **C** | En la referencia, 33 de las 292 combinaciones carrera + literal de puesto tienen más de un código (8.049 filas). No existe en `dim_*`. Hay que guardar el código de puesto en el puesto. |
| `JEFE_ESCALAFON` | valor real por fila | un valor por código de jefatura (catálogo) | **C** | 6 de los 15 códigos de jefatura tienen más de un valor (2.571 de 3.910 filas). Hay que guardarlo. `CARGO_JEFATURA` sí es 1 a 1 y está bien. |
| `ID CARGO` | numeración de la referencia | numeración de las tablas nuevas | decidido | **Decisión (Agustín):** se mantiene la numeración de las tablas nuevas, no la vieja. Es distinta en 34.275 de 49.091 filas (70 %) y solo 33 comparten el número final. Aparecen tipos nuevos (`ENF-J`, `ENF-ATP`, `EG-J`, `TEC-J`, `R-CPH-G`). La referencia tiene 337 filas sin código (en 333 de ellas el sistema sí tiene uno); el exportable pinta en amarillo las que no tienen cargo. |
| `ESPECIALIDAD` | 35.776 llenas | 35.684 | **D** | Ver sección 5. |
| `ANTIGUEDAD` | 49.259 llenas | 48.991 | **D** | Ver sección 5. |
| `UNIVERSO_TOTALIZADOR`, `TIPO_DE_HOSPITAL_SIGLA`, `MONOVALENCIA` | llenas | faltan unas 112, 98 y 100 filas | **D** | Ver sección 5. |

## 4. Columnas sin brecha estructural (40)

- **Coinciden o difieren menos del 2 %, por fecha (32):** `ID_SIAL`, `CUIL`, `CUIL_Y_ROL`, `AYN`, `FECHA_NACIMIENTO`, `SEXO`,
  `NUMERO_DOC`, `CODIGO_REPA`, `DESCRIPCION_REPA`, `SIGLAS`, `ESCALAFON`, `CODIGO_DE_REGISTRO`, `LITERAL_CR`, `REGIMEN`,
  `SITUACION_DE_REVISTA`, `LITERAL_PUESTO`, `CODIGO_JEFATURAS`, `CARGO_JEFATURA`, `ESCRITORIO`, `POU_DESDE`, `DIA`,
  `DOCUMENTACION_POU`, `SR_DOC_RESPALD`, `COD_AGRUPAMIENTO`, `AGRUPAMIENTO`, `MAIL_PERSONAL`, `MAIL_LABORAL`, `CARGO_DESDE`,
  `CARGO_HASTA`, `DOCUMENTACION_DEL_ROL`, `COD_FAMILIA`, `LIT_FAMILIA`.
  Iguales al 100 % en las filas comunes: `CUIL`, `CUIL_Y_ROL`, `SEXO`, `ESCALAFON`, `REGIMEN`, `MAIL_LABORAL`, `CARGO_DESDE`.
- **Cambian con el tiempo y el sistema trae más datos que la referencia (8):** `EDAD` (2.901 filas distintas, 6 %: es
  coherente con cumpleaños en tres semanas, **sin verificar**), `TELEFONO`, `DOMICILIO`, `LOCALIDAD`, `PROVINCIA`,
  `FECHA_BLOQUEO`, `BLOQ_MOTIVO`, `DOCUMENTACION_BAJA`.

## 5. Hallazgos de la base (laboratorio, 2026-12-22)

**Última carga del padrón:** sesión del 2026-12-21, 49.725 filas (49.362 roles distintos).

**Tabla vieja `ocupaciones`:** 53.301 filas, 49.357 vigentes, **última actualización 2026-11-19**: está congelada y la
referencia es del 1/12. No se sabe cuántos roles del padrón actual están en ella (no medido). La tabla vieja `cargos` se
actualizó por última vez el 2026-12-01.

**ESPECIALIDAD** (49.362 roles del último padrón):
- Con especialidad en el padrón: 15.928 (32 %). Con especialidad por `dim_cargos` → `dim_especialidades`: 47.573 (96 %).
  Solo en `dim_especialidades`: 31.673. Solo en el padrón: 28. Ninguna de las dos: 1.761 (1.257 de la carrera 23).
  Roles sin cargo: 94. En 324 roles el padrón y `dim_especialidades` dicen cosas distintas.
- `dim_especialidades` tiene un valor "sin especialidad" usado por 1.483 cargos: cuenta como "con especialidad" en los 47.573.
- **Hoy** el exportable usa primero el padrón y recién después `dim_especialidades`, y solo para algunas carreras
  (`CARRERAS_CON_ESPECIALIDAD`). Mejora de solo código, **no implementada**: tomar `dim_especialidades` como fuente principal
  (es lo que se pidió: las especialidades quedan actualizadas por el padrón en esa tabla).
- **Validado contra la referencia (22/12, 49.091 roles en común, 35.672 con especialidad en la referencia).** La referencia
  tiene el texto `SIN ESPECIALIDAD` en 1.026 filas; el exportable actual lo descarta (por eso gran parte de su hueco de 1.037).
  La especialidad **sí está en la base** aunque no en una columna directa: se llega por rol → última actividad → cargo →
  `dim_especialidades`. Resultado por variante (igual / distinta / vacía donde la referencia tiene / trae de más):

  | Variante | Igual | Distinta | Vacía (hueco) | Trae de más |
  |---|---|---|---|---|
  | Exportable actual | 33.531 | 1.104 | 1.037 | 876 |
  | `dim_especialidades` primero + regla de carreras + conservar `SIN ESPECIALIDAD` (V3) | 34.591 | 1.044 | **37** | 1.142 |
  | Padrón primero + misma regla (V4) | 34.428 | 1.207 | 37 | 1.142 |

  - La regla de carreras que llevan especialidad (`07, 19, 22, 23, 24, 25, 37, 83, 85`) hay que mantenerla: sin ella se
    llenarían 11.505 celdas que la referencia deja vacías.
  - El hueco que queda (37 filas) es de las carreras 37 (29), 85 (6) y 2 más.
  - Las 1.044 "distintas" son casi todas **nombres**, no datos faltantes: Psicología/Psicólogo (755), Psicopedagogía/
    Psicopedagogo (114), "Economía de la Salud y Administración Hospitalaria" con un espacio de más (20), etc. Para que salga
    idéntico al archivo hace falta un mapa de nombres o corregir los nombres en `dim_especialidades`.
- Pendiente de definir: qué manda cuando el padrón y `dim_especialidades` difieren (324 roles) y qué hacer con los 1.761
  roles sin especialidad (si la carrera 23 debe llevarla, hay un problema de datos).

**ANTIGUEDAD:** 47.341 personas en el padrón; 371 tienen ficha en `dim_personas` pero `antiguedad_desde` vacío. **Las 371
tienen `salud_1er_cargo`.** La pantalla Personas ya usa `COALESCE(antiguedad_desde, salud_1er_cargo)`
(`personas.service.ts`, línea 352); el exportable usa solo `antiguedad_desde`. Mejora de solo código, **no implementada**.
**Validado contra la referencia (22/12, 49.091 roles en común):** `antiguedad_desde` y `salud_1er_cargo` son iguales en 48.853
de 48.863 personas que tienen ambos (99,98 %). De los 228 roles donde el exportable sale vacío y la referencia tiene valor,
**los 228 tienen `salud_1er_cargo` y coincide exactamente con la referencia**. Con el respaldo no queda hueco.

**Datos de hospital** (`dim_efectores`: 78 efectores, 62 activos):
- **EAIT** (98 roles en el padrón): sin universo totalizador ni tipo. Hay que completarlo en `dim_efectores` (es una
  escritura en la base: requiere OK expreso y foto de tablas).
- **SSSAME** (1.313 roles): sin universo. El código ya lo cubre (`universo ?? 'SAME'` si el tipo es SAME).
- 15 puestos del padrón no tienen efector (`dim_puestos.efector` vacío): salen sin `SIGLAS` y sin datos de hospital.
- Ningún rol queda sin fila en `dim_puestos` y ningún efector referenciado falta en `dim_efectores`.
- `MONOVALENCIA`: 58 de los 78 efectores no la tienen, y la referencia tampoco la llena en la mayoría de las filas
  (11.130 de 49.259): se asume que solo aplica a los monovalentes (**sin verificar**).

**Qué guarda el sistema que la referencia no tiene** (no se verificó si están cargados): en `dim_cargos` modalidad, estado,
subestado, cargo retenido y base, períodos de retención y jornada de enfermería; en `dim_puestos` motivo de baja; en
`dim_personas` fecha del primer cargo en Salud.

## 6. Decisiones y pendientes

**Decidido (Agustín, 2026-12-22):**
- El exportable replica la referencia: 57 columnas, mismo orden. No se sacan columnas.
- `ID CARGO` mantiene la numeración de las tablas nuevas.

**Pendiente (cada punto es un cambio aparte; ninguno está hecho):**
1. Definir para cada columna de la sección 3 (estados A, B y C) **dónde se guarda** (propuesta a validar con Jorge:
   campos por rol en `dim_puestos`, `TIPO_DOC` en `dim_personas`) y **de dónde se carga** (carga semanal, Actualizador,
   carga manual o una copia única desde `ocupaciones`). Cargar datos o agregar columnas escribe en la base: requiere OK
   expreso, foto de tablas antes y después y, si hay migración, aviso a Jorge.
2. `CR_COMENTARIO` y `SR_COMENTARIO`: averiguar quién los mantiene hoy (existen en la referencia pero en ninguna tabla).
3. Código, sin tocar datos: `ANTIGUEDAD` con respaldo `salud_1er_cargo`; `ESPECIALIDAD` desde `dim_especialidades`.
4. Datos: completar universo y tipo de EAIT; revisar los 15 puestos sin efector.
5. Si el exportable debe usar los filtros de la pantalla (hoy no los usa).
6. Detalle sin revisar: formato visual (colores, anchos de columna) frente a la referencia.

## 7. Cómo se midió (para repetirlo)

- Encabezados: leer la fila 1 de la hoja `Dotacion` con `openpyxl` y compararla con `ENCABEZADOS_DOTACION`.
- Datos: unir ambos Excel por `ID_SIAL` (normalizando fechas `dd/mm/aaaa` y quitando `.0` de los números) y contar, por columna,
  filas iguales, distintas, y llena/vacía en cada lado.
- Base: consultas de conteo en una transacción `SET TRANSACTION READ ONLY` desde el contenedor `srrhh_api`
  (la `DATABASE_URL` efectiva apuntaba a `ep-crimson-band`, la rama laboratorio). Solo se imprimen conteos, no datos personales.
