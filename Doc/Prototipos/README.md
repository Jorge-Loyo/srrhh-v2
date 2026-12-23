# Prototipo del organigrama (Dto. 104/26)

Prueba aparte para planificar el reemplazo de la vista en diagrama del organigrama de la app. No toca la base: solo lee.

## Archivos
- `organigrama_dto104.html`: la página (un solo archivo, Tailwind por CDN, JavaScript puro). Se abre con doble clic.
- `generar_datos_organigrama.sql`: consulta que arma los datos desde Neon (`dim_organigrama`, `dim_puestos`, `dim_actividad_hechos`, `dim_cargos`, `dim_concurso`, `dim_personas`).
- `organigrama_datos_dim.js`: **los datos generados. No se versiona** (lleva CUIL, mails, teléfonos y domicilios de personas); está en `.gitignore`. Hay que regenerarlo en cada máquina.

## Cómo regenerar los datos
1. Ejecutar `generar_datos_organigrama.sql` con `psql` contra Neon. Escribe `org_datos.json` en la ruta del `\o` (editarla antes).
2. Armar el JS: `window.ORG_DIM = <contenido de org_datos.json en una línea>;` y guardarlo como `Doc/Prototipos/organigrama_datos_dim.js`.
3. Tarda varios minutos (consultas sobre toda la base). Los datos son una foto: no se actualizan solos.

## Qué muestra
- **Dos vistas**: *Jefaturas* (L0 Dirección Médica, L1 Subdirección, L2 Departamento, L3 División, L4 Unidad, L5 Sección) y *Régimen gerencial* (G0 Dirección, G1 Gerencia Operativa, G2 Subgerencia Operativa, G3 Departamento, G4 División/Unidad, G5 Sección). Los gerentes no son directores ni jefes de división.
- Un diagrama por hospital (40), con bandas por nivel, saltos de eslabón (línea punteada), color por nivel y leyenda.
- Filtros: hospital, área (departamento), régimen (solo en Jefaturas: Dto. 104 Profesionales, Enfermería, Técnicos, Administrativo, Todos).
- Buscador: lleva al nodo (no filtra). Sin distinguir mayúsculas ni acentos, busca por servicio, persona, código de cargo o repartición, en las dos vistas.
- Ventana del nodo y paneles apilados (persona, cargo, concurso) dentro de la misma página.
- Botón **Vacantes**: vacantes de estructura y conducción del hospital (filtros por estado, sin nodo, con concurso y carrera).
- Botón **Reemp. y retenc.**: cargos retenidos (quién los retiene, qué ocupa hoy y quién los reemplaza) y reemplazantes R-/TTR.

## Reglas del prototipo
- **Ocupante del nodo**: el cargo de conducción de mayor rango (JCAT P60–P65 / Z22–Z32, carreras 25 y 60, o prefijo del código). Nunca una persona en "retención de cargo": si hay reemplazante, él es el ocupante.
- **Vacante de conducción**: cargo de jefatura (CPH-J, CPH-D, CPH-SD, ENF-J, TEC-J, EG-J, GER, AS, RES-J…) en Vigente o En validación con sub-estado Vacante.
- **Nodo de una vacante**: la repartición asignada (`dim_cargos_reparticion`), si no la del último puesto del cargo y, si no, la del puesto de baja de su concurso. Las guardias (CPH-G) no tienen nodo.
- **Concurso** cuenta solo si tiene expediente de concurso (EE).
- Retenciones: se muestran en el nodo del puesto retenido; solo se vinculan las que tienen relación de cargo o de persona.

## Pendiente
- Cargar todos los hospitales contra el PDF del decreto (el texto del PDF es un diagrama, no sirve para extraer dependencias).
- Reemplazar la vista actual de la app (React) usando esta misma estructura de datos `{ id, name, level, directDependency, … }`.
