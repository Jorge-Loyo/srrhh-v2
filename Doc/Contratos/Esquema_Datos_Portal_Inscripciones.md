# Esquema de datos — SRRHH para integración con Portal de Inscripciones

> Preparado por: Desarrollo SRRHH  
> Fecha: 2026-11-30  
> Contexto: Pendiente #5 de la minuta del 26/11/2026 — "Enviar los esquemas de datos con códigos de referencia de: Efectores, Cargo, Profesión, Especialidades"

---

## Resumen

Este documento describe las entidades del sistema SRRHH que el portal de inscripciones a concursos necesita para:
- Mostrar el efector (hospital/centro) al que pertenece un llamado
- Identificar el cargo que se concursa
- Mostrar la profesión/carrera del cargo
- Mostrar la especialidad requerida

Cada entidad incluye los **identificadores de referencia** que permiten cruzar datos entre sistemas.

---

## 1. Efectores

**Tabla:** `dim_efectores`  
**Descripción:** Hospitales, centros de salud y dependencias del Ministerio de Salud GCBA.

| Campo | Tipo | Descripción |
|---|---|---|
| `sigla` | VARCHAR(20) | **Identificador principal** — código único del efector (ej: `HGAIP`, `CESAC01`) |
| `nombre` | VARCHAR(200) | Nombre completo del efector (ej: `Hospital General de Agudos Ignacio Pirovano`) |
| `universo_totalizador` | VARCHAR(100) | Agrupador: `Hospitales` \| `APS` \| `Nivel Central` \| `SAME` \| `Bienestar` |
| `tipo` | VARCHAR(100) | Subtipo: `Hospitales de Agudos` \| `Hospitales Monovalentes` \| `Hospitales de Salud Mental` \| `Hospitales de Niños` \| `APS` \| etc. |
| `activo` | BOOLEAN | Si `false`, el efector no está operativo |

**Identificadores de referencia:**
- `sigla` es el código que usa SIAL (sistema de RRHH del GCBA) y el que aparece en todos los archivos del padrón semanal
- El código de Master File del GCBA se puede cruzar por `sigla` — Jorge Loyo puede proveer la tabla de equivalencias

**Universos disponibles:**

| universo_totalizador | Descripción |
|---|---|
| `Hospitales` | Hospitales de la red (agudos, monovalentes, salud mental, niños) |
| `APS` | Atención Primaria de la Salud (Cesacs, Áreas Programáticas) |
| `Nivel Central` | Direcciones Generales y Subsecretarías del Ministerio |
| `SAME` | Sistema de Atención Médica de Emergencias |
| `Bienestar` | Secretaría de Bienestar y Personas Mayores |

**Cantidad:** ~75 efectores activos.

**Endpoint disponible:** `GET /api/v1/hospitales` — devuelve todos los efectores activos con todos los campos.

---

## 2. Cargo

**Tabla:** `dim_puestos` (padrón activo semanal)  
**Descripción:** Puestos de trabajo activos en el sistema de salud. Se actualiza semanalmente desde el padrón SIAL.

| Campo | Tipo | Descripción |
|---|---|---|
| `id_sial_rol` | VARCHAR(12) | **Identificador principal** — ID del rol en SIAL (ej: `001786484-1`) |
| `hospital_sigla` | VARCHAR(20) | Efector al que pertenece el puesto → FK a `dim_efectores.sigla` |
| `literal_puesto` | VARCHAR(200) | Descripción del puesto (ej: `Médico de Planta`) |
| `especialidad` | VARCHAR(200) | Especialidad del puesto (ej: `Cardiología`) |
| `codigo_registro` | VARCHAR(10) | Código de carrera SIAL → ver tabla de Profesión |
| `regimen_empleo` | VARCHAR(100) | Régimen: `Salud` \| `General` \| `Docente` |
| `situacion_revista` | VARCHAR(100) | `Activo` \| `Retención de Cargo` \| `Comisión` |
| `fecha_desde` | DATE | Inicio de la actividad en este puesto |
| `fecha_hasta` | DATE | Fin de la actividad (`NULL` = activo actualmente) |

**Para concursos, el identificador relevante es `id_sial_rol`** — es el código que vincula el puesto en SIAL con el proceso concursal en SRRHH.

---

## 3. Profesión / Carrera

**Tabla:** `codigos_registro`  
**Descripción:** Mapeo de código numérico SIAL → escalafón/carrera canónica. Fuente de verdad para resolver a qué carrera pertenece un cargo.

| Campo | Tipo | Descripción |
|---|---|---|
| `codigo` | VARCHAR(10) | **Identificador principal** — código numérico SIAL (ej: `22`, `37`, `85`) |
| `literal` | VARCHAR(100) | Nombre del escalafón tal como viene en el padrón SIAL |
| `escalafon_id` | UUID | FK → `escalafones.id` (carrera canónica) |

**Tabla:** `escalafones`  
**Descripción:** Carreras/escalafones canónicos del sistema de salud GCBA.

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | UUID | Identificador interno |
| `codigo` | VARCHAR(20) | Código corto interno |
| `nombre` | VARCHAR(100) | **Nombre canónico** — fuente de verdad para mostrar en UI |
| `activo` | BOOLEAN | Solo `true` = carrera vigente |

**Carreras activas con concursos (CPH y CEETPS):**

| Nombre canónico | Códigos SIAL | Tipo concurso |
|---|---|---|
| Nueva Carrera Profesional Hospitalaria | 22, 37 | CPH (Ley 6.035) |
| CEETPS | 85 | CEETPS (Ley 6.767) |
| Nueva Carrera Administrativa | 83, 19 | CEETPS (Ley 471) |
| Salud - Guardias | 23 | CPH |
| Nueva Carrera Enfermería | 87 | CEETPS (Ley 6.035) |

**Regla:** el campo `ESCALAFON` del padrón SIAL puede traer nombres históricos (`Médicos`, `CPH`, etc.) — **no usarlo como fuente de verdad**. Siempre resolver por `codigo_registro` → `codigos_registro.codigo` → `escalafones.nombre`.

---

## 4. Especialidades

**Tabla:** `especialidades`  
**Descripción:** Catálogo normalizado de especialidades médicas. 181 registros activos.

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | UUID | Identificador interno |
| `nombre` | VARCHAR(200) | **Nombre canónico** (ej: `Cardiología`, `Clínica Médica`) |

**Notas importantes:**
- Las especialidades en el padrón SIAL vienen como texto libre y pueden tener variantes (`Clínica Médica (Medicina Interna)`, `Clinica Medica`, etc.)
- El sistema normaliza por búsqueda fuzzy (`pg_trgm`, similaridad > 0.4) — no por igualdad exacta
- Para el portal de inscripciones, la especialidad del llamado viene del campo `especialidad` del puesto concursado (`dim_puestos.especialidad`)
- El catálogo `especialidades` sirve para validar y normalizar; el valor a mostrar en el portal es el texto del puesto

**Endpoint disponible:** `GET /api/v1/cargos?especialidad=<texto>` — búsqueda fuzzy por especialidad.

---

## 5. Catálogo de puestos y especialidades (lógica de cargo)

El sistema tiene dos niveles para describir un cargo:

```
puestos_cargo  (catálogo — qué puestos PUEDEN existir por escalafón)
    └── especialidades_puesto  (qué especialidades son válidas para ese puesto)
            ↓
        cargos  (instancia real — un cargo específico en un efector)
            └── dim_puestos  (foto semanal del padrón SIAL)
```

### `puestos_cargo`

Catálogo normalizado de puestos por escalafón. Define los puestos válidos para cada carrera. Alimenta los selectores de formularios (bajas, altas, wizard de concursos).

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | UUID | Identificador interno |
| `escalafon_id` | UUID | FK → `escalafones.id` — carrera a la que pertenece el puesto |
| `nombre` | VARCHAR(200) | **Nombre canónico del puesto** (ej: `Médico de Planta`, `Jefe de Servicio`) |
| `modalidad` | ENUM | `pof` = Planta de Organización Funcional \| `pou` = Planta de Organización Unitaria \| `ambos` |
| `tipo_puesto` | ENUM | `ejecucion` \| `conduccion` (Directores, Jefes) |
| `activo` | BOOLEAN | Solo `true` = visible en selectores |

**Único:** `(escalafon_id, modalidad, nombre)`

### `especialidades_puesto`

Especialidades válidas para cada puesto del catálogo. 295 registros. Alimenta el selector de especialidad en cascada (primero se elige el puesto, luego la especialidad).

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | UUID | Identificador interno |
| `puesto_cargo_id` | UUID | FK → `puestos_cargo.id` CASCADE |
| `nombre` | VARCHAR(200) | **Nombre de la especialidad** (ej: `Cardiología`) |
| `grupo` | VARCHAR(120)? | Agrupador opcional (ej: `Quirúrgicas`, `Clínicas`) |
| `activo` | BOOLEAN | |

**Único:** `(puesto_cargo_id, nombre)`

### Relación con `cargos` (instancia real)

Un `cargo` es una posición estructural concreta en un efector. Referencia al catálogo así:

| Campo en `cargos` | Apunta a | Descripción |
|---|---|---|
| `literal_puesto` | texto libre | Nombre del puesto tal como viene del padrón SIAL |
| `especialidad_legacy` | texto libre | Especialidad tal como viene del padrón SIAL |
| `especialidad_id` | `especialidades_puesto.id` | FK al catálogo normalizado (16.853 cargos con FK activa) |

**Patrón de resolución de especialidad** (de más confiable a menos):
```
especialidadSolicitada      ← lo que el operador eligió en el wizard del concurso
  ?? especialidadPuesto.nombre  ← catálogo normalizado
  ?? especialidad_legacy        ← texto crudo del padrón SIAL
```

### Ejemplo completo de un cargo concursable

```
Escalafón:    Nueva Carrera Profesional Hospitalaria  (código SIAL: 22)
Puesto:       Médico de Planta  (modalidad: pof, tipo: ejecucion)
Especialidad: Cardiología  (del catálogo especialidades_puesto)
Efector:      HGAIP  →  Hospital General de Agudos Ignacio Pirovano
id_sial_rol:  001786484-1  (identificador en el padrón SIAL)
```

---

## 6. Identificadores de cruce entre sistemas

| Dato | Identificador en SRRHH | Identificador en SIAL |
|---|---|---|
| Efector | `dim_efectores.sigla` | Código de sigla SIAL |
| Puesto concursado | `dim_puestos.id_sial_rol` | ID del rol SIAL |
| Carrera | `codigos_registro.codigo` | Código de registro SIAL |
| Concurso CPH | `concursos_cph.id` (UUID interno) | — |
| Concurso CEETPS | `concursos_ceetps.id` (UUID interno) | — |

**Recomendación:** guardar en las tablas maestras del portal tanto `dim_efectores.sigla` como el código de Master File del GCBA para poder cruzar desde ambos sistemas.

---

## 7. Ejemplo de un llamado a concurso

Un llamado CPH típico tiene estos datos en SRRHH:

```
Efector:        HGAIP  →  Hospital General de Agudos Ignacio Pirovano
Puesto:         id_sial_rol = 001786484-1
Literal puesto: Médico de Planta
Especialidad:   Cardiología
Carrera:        código 22  →  Nueva Carrera Profesional Hospitalaria
Tipo concurso:  CPH (Ley 6.035)
```

El portal necesita recibir al menos `id_sial_rol` + `sigla` para poder vincular el llamado publicado con el proceso de gestión en SRRHH.

---

## 8. Preguntas abiertas (de las minutas 19/11 y 26/11)

1. **Código Master File:** ¿qué campo del portal va a guardar el código de Master File del efector? SRRHH puede proveer la tabla de equivalencias `sigla ↔ código Master File`.
2. **Importación de concursos:** ¿el portal va a recibir los llamados por API desde SRRHH, o SRRHH va a consumir una API del portal? La minuta menciona que una importación periódica por JSON no sería práctica dado que los llamados se publican en cualquier momento.
3. **Concursos centralizados:** un llamado centralizado afecta a varios efectores. En SRRHH cada cargo tiene su propio `id_sial_rol` y su propio efector. ¿El portal los agrupa bajo una sola disposición o los muestra por cargo?
