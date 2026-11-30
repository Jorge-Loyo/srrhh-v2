# Estructura de BD — Esquema dim_* (target)

Documento de referencia del esquema `dim_*` completo. Describe cada tabla, sus campos y las relaciones entre ellas.

> **Referencia cruzada:** `Contrato_Datos.md` es la fuente de verdad operativa completa (incluye tablas legacy, padrón, personas, cargos, etc.). Este documento se enfoca en el esquema `dim_*` — tanto el mundo de concursos como el de carga semanal.

---

## Árbol de relaciones

```
── Carga semanal ──────────────────────────────────────────────────────────
dim_carga_sesiones
├── dim_carga_archivos        1:N
├── dim_carga_diffs           1:N
├── dim_pou_ocupacion         (actualizada al confirmar)
│   └── dim_pou_ocupacion_puestos  1:N
├── dim_organigrama           (reemplazada al confirmar)
├── dim_puestos               (actualizada al confirmar)
│   └── dim_actividad_hechos   1:N
└── dim_incidencias           1:N  (generadas al confirmar cargos/bajas)

── Concursos dim_* ────────────────────────────────────────────────────────
dim_concurso  (padre)
├── dim_concurso_cph          1:1  (solo si tipo = 'cph')
│   └── [campos del wizard CPH completo]
├── dim_concurso_ceetps       1:1  (solo si tipo = 'ceetps')
│   └── [campos del wizard CEETPS completo]
├── dim_concurso_desierto     1:N  (solo CPH, múltiples rondas)
├── dim_sorteo_jurado_cph     1:N  (solo CPH)
│   └── dim_miembro_jurado_cph  1:N
├── dim_miembro_jurado_ceetps 1:N  (CEETPS, carga manual sin sorteo)
├── dim_inscripto_cph         1:N
├── dim_inscripto_ceetps      1:N
├── dim_orden_merito_cph      1:N
│   └── dim_orden_merito_integrante_cph  1:N
├── dim_orden_merito_ceetps   1:N
│   └── dim_orden_merito_integrante_ceetps  1:N
├── dim_etiquetas_concurso    N:M  → etiquetas
└── dim_incidencia            1:1  (origen de la incidencia que generó el concurso)

── Maestras compartidas ───────────────────────────────────────────────────
dim_efectores   (efectores — antes hospitales)
dim_organigrama (estructura jerárquica — antes organigramas)

concursos_asignados  (polimórfica, referenciaTipo = 'dim_concurso')
```

---

## Tablas

### `dim_concurso` — Padre unificado

Tabla central. Contiene los datos transversales a CPH y CEETPS.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | gen_random_uuid() |
| `tipo` | enum `TipoConcurso` | `cph` \| `ceetps` |
| `motivo_origen` | VARCHAR(30) | `alta_por_baja` \| `nuevo_cargo` \| etc. |
| `efector` | VARCHAR(20) | FK → `dim_efectores.sigla` |
| `codigo_registro` | VARCHAR(10) | Carrera |
| `literal_puesto` | VARCHAR(200) | |
| `especialidad` | VARCHAR(200)? | |
| `codigo_cargo` | VARCHAR(30)? | |
| `estado` | VARCHAR(20) | `no_iniciado` \| `activo` \| `finalizado` \| `suspendido` |
| `etapa` | SMALLINT? | 1..5 |
| `ee_baja` | VARCHAR(150)? | Expediente de baja (transversal) |
| `ee_creacion` | VARCHAR(150)? | Expediente de creación del concurso |
| `ee_concurso` | VARCHAR(150)? | Expediente del concurso (transversal) |
| `fecha_ee_concurso` | DATE? | |
| `fecha_inicio` | DATE? | |
| `observaciones` | TEXT? | |
| `sesion_id` | UUID? | FK → `dim_carga_sesiones` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Índices:** `(tipo, estado)`, `(efector, codigo_registro)`, `(sesion_id)`, `(etapa)`

---

### `dim_concurso_cph` — Datos específicos CPH

Relación 1:1 con `dim_concurso` (solo existe si `tipo = 'cph'`).

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID UNIQUE | FK → `dim_concurso` CASCADE |
| `fecha_baja` | DATE? | Fecha de la baja que originó el concurso |
| `if_autorizacion` | VARCHAR(150)? | IF de autorización de apertura |
| `fecha_autorizacion` | DATE? | |
| `tipo_gestion` | VARCHAR(20)? | `interno` \| `externo` |
| `sub_estado` | VARCHAR(50)? | Sub-estado del wizard |
| `especialidad_solicitada` | VARCHAR(200)? | |
| `puesto_solicitado` | VARCHAR(200)? | |
| `puesto_cargo_solicitado_id` | UUID? | FK → `puestos_cargo` |
| `sorteo_jurado` | DATE? | Fecha del sorteo |
| `disposicion` | VARCHAR(100)? | Disposición de llamado |
| `fecha_insc_desde` | DATE? | |
| `fecha_insc_hasta` | DATE? | |
| `inscripcion_cerrada` | BOOLEAN | default false |
| `fecha_cierre_inscripcion` | DATE? | |
| `presentados_confirmados` | BOOLEAN | default false |
| `orden_merito_confirmado` | BOOLEAN | default false |
| `fecha_examen` | DATE? | |
| `fecha_orden_merito` | DATE? | |
| `fecha_ifacs` | DATE? | |
| `fecha_insal` | DATE? | |
| `ee_designacion` | VARCHAR(150)? | |
| `carga_documentacion` | BOOLEAN? | |
| `fecha_apto_medico` | DATE? | |
| `fecha_ite` | DATE? | |
| `proyecto_resolucion` | BOOLEAN? | |
| `reso_a_la_firma` | BOOLEAN? | |
| `resolucion_designacion` | VARCHAR(100)? | |
| `fecha_resolucion` | DATE? | |
| `cargo_sial` | VARCHAR(50)? | |
| `dispo_desierta` | VARCHAR(50)? | |
| `fecha_dispo_desierta` | DATE? | |
| `persona_designada_id` | UUID? | FK → `personas` |
| `suspendido` | BOOLEAN | default false |
| `ifacs` | VARCHAR(200)? | |
| `insal` | VARCHAR(200)? | |
| `insal_aceptado` | BOOLEAN? | |
| `insal_rechazados` | TEXT[] | |
| `inscripto_reservado_id` | UUID? | FK → `dim_inscripto_cph` |
| `validado` | BOOLEAN | default false |
| `validado_at` | TIMESTAMPTZ? | |
| `validado_id_sial_rol` | VARCHAR(50)? | |
| `cambio_especialidad` | BOOLEAN | default false |
| `motivo_cambio_especialidad` | TEXT? | |
| `q_inscriptos` | INT? | |
| `pendiente_autorizacion` | BOOLEAN | default false |
| `aprobado_director` | BOOLEAN | default false |
| `sigla_solicitada` | VARCHAR(20)? | |
| `codigo_registro_solicitado_id` | UUID? | FK → `codigos_registro` |
| `designado_ref_cuil` | VARCHAR(11)? | |
| `designado_ref_nombre` | VARCHAR(200)? | |
| `designado_ref_id_sial_rol` | VARCHAR(50)? | |
| `salto_om_at` | TIMESTAMPTZ? | |
| `salto_om_integrante_id` | UUID? | FK → `dim_orden_merito_integrante_cph` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

---

### `dim_concurso_ceetps` — Datos específicos CEETPS

Relación 1:1 con `dim_concurso` (solo existe si `tipo = 'ceetps'`).

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID UNIQUE | FK → `dim_concurso` CASCADE |
| `fecha_baja` | DATE? | |
| `expediente_concurso` | VARCHAR(150)? | |
| `fecha_caratulacion` | DATE? | |
| `if_autorizacion` | VARCHAR(150)? | |
| `fecha_autorizacion` | DATE? | |
| `tipo_gestion` | VARCHAR(20)? | |
| `sub_estado` | VARCHAR(50)? | |
| `puesto_solicitado` | VARCHAR(200)? | |
| `puesto_cargo_solicitado_id` | UUID? | FK → `puestos_cargo` |
| `dispo_llamado` | VARCHAR(500)? | |
| `carga_horaria` | SMALLINT? | |
| `apertura_2x18` | BOOLEAN | default false |
| `informe_apertura` | VARCHAR(150)? | |
| `expediente_concurso_2` | VARCHAR(150)? | |
| `fecha_ifacs` | DATE? | |
| `fecha_insal` | DATE? | |
| `expediente_designacion` | VARCHAR(150)? | |
| `dispo_designacion` | VARCHAR(500)? | |
| `resolucion_designacion` | VARCHAR(500)? | |
| `persona_designada_id` | UUID? | FK → `personas` |
| `tipificador_origen` | VARCHAR(200)? | |
| `cambio_especialidad` | BOOLEAN | default false |
| `doc_cambio_especialidad` | VARCHAR(500)? | |
| `puesto_designado` | VARCHAR(150)? | |
| `estado_apto` | VARCHAR(100)? | |
| `numero_apto_medico` | VARCHAR(100)? | |
| `fecha_proyecto_dispo` | DATE? | |
| `alta_sial` | BOOLEAN? | |
| `codigo_sial` | VARCHAR(100)? | |
| `cantidad_cargos` | INT | default 1 |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

---

### `dim_concurso_desierto` — Rondas desiertas (solo CPH)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID | FK → `dim_concurso` |
| `nro_ronda` | INT | |
| `dispo_desierta` | VARCHAR(50) | |
| `fecha_dispo_desierta` | DATE | |
| `sorteo_jurado` | DATE? | |
| `disposicion` | VARCHAR(100)? | |
| `fecha_insc_desde` | DATE? | |
| `fecha_insc_hasta` | DATE? | |
| `fecha_examen` | DATE? | |
| `fecha_orden_merito` | DATE? | |
| `q_inscriptos` | INT? | |
| `ee_designacion` | VARCHAR(150)? | |
| `carga_documentacion` | BOOLEAN? | |
| `fecha_apto_medico` | DATE? | |
| `fecha_ite` | DATE? | |
| `proyecto_resolucion` | BOOLEAN? | |
| `reso_a_la_firma` | BOOLEAN? | |
| `resolucion_designacion` | VARCHAR(100)? | |
| `fecha_resolucion` | DATE? | |
| `cargo_sial` | VARCHAR(50)? | |
| `observaciones` | TEXT? | |
| `registrado_por_id` | UUID? | FK → `dim_usuarios` |
| `created_at` | TIMESTAMPTZ | |

**Índices:** `(concurso_id)`

---

### `dim_sorteo_jurado_cph` — Sorteos de jurado (solo CPH)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID | FK → `dim_concurso` |
| `fecha_sorteo` | DATE | |
| `semilla` | VARCHAR(64) | |
| `criterios` | JSONB | |
| `ambito` | VARCHAR(20) | `hospital` \| `red` |
| `observaciones` | TEXT? | |
| `confirmado` | BOOLEAN | default false |
| `confirmado_at` | TIMESTAMPTZ? | |
| `confirmado_por_id` | UUID? | FK → `dim_usuarios` |
| `generado_por_id` | UUID? | FK → `dim_usuarios` |
| `created_at` | TIMESTAMPTZ | |

**Índices:** `(concurso_id)`

---

### `dim_miembro_jurado_cph` — Miembros del jurado CPH

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `sorteo_id` | UUID | FK → `dim_sorteo_jurado_cph` CASCADE |
| `persona_id` | UUID? | FK → `personas` |
| `rol` | VARCHAR(10) | `titular` \| `suplente` |
| `orden` | INT | |
| `apellido_nombre` | VARCHAR(200) | |
| `cuil` | VARCHAR(11) | |
| `hospital_id` | UUID? | |
| `hospital_nombre` | VARCHAR(200)? | |
| `puesto` | VARCHAR(200)? | |
| `reparticion` | VARCHAR(200)? | |
| `especialidad` | VARCHAR(200)? | |
| `ambito` | VARCHAR(20) | |
| `regla_aplicada` | INT? | |
| `cumple_especialidad` | BOOLEAN | default false |
| `es_conduccion` | BOOLEAN | default false |
| `antiguedad_anios` | INT? | |
| `created_at` | TIMESTAMPTZ | |

**Índices:** `(sorteo_id)`

---

### `dim_miembro_jurado_ceetps` — Miembros del jurado CEETPS (carga manual)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID | FK → `dim_concurso` CASCADE |
| `persona_id` | UUID? | FK → `personas` |
| `rol` | VARCHAR(10) | `titular` \| `suplente` |
| `orden` | INT | |
| `apellido_nombre` | VARCHAR(200) | |
| `cuil` | VARCHAR(11) | |
| `especialidad` | VARCHAR(200)? | |
| `observaciones` | TEXT? | |
| `created_at` | TIMESTAMPTZ | |

**Índices:** `(concurso_id)`

---

### `dim_inscripto_cph` — Inscriptos a concurso CPH

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID | FK → `dim_concurso` CASCADE |
| `persona_id` | UUID? | FK → `personas` |
| `apellido` | VARCHAR(120) | |
| `nombre` | VARCHAR(120) | |
| `dni` | VARCHAR(20)? | |
| `cuil` | VARCHAR(20)? | |
| `sexo` | VARCHAR(4)? | |
| `fecha_nacimiento` | DATE? | |
| `nacionalidad` | VARCHAR(80)? | |
| `telefono` | VARCHAR(40)? | |
| `email` | VARCHAR(200)? | |
| `titulo` | VARCHAR(200)? | |
| `matricula` | VARCHAR(80)? | |
| `especialidad` | VARCHAR(200)? | |
| `presento_examen` | BOOLEAN | default false |
| `nota` | FLOAT? | |
| `orden_merito` | INT? | |
| `observaciones` | TEXT? | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Índices:** `(concurso_id)`, `(cuil)`, `(persona_id)`

---

### `dim_inscripto_ceetps` — Inscriptos a concurso CEETPS

Misma estructura que `dim_inscripto_cph`. FK → `dim_concurso` CASCADE.

---

### `dim_orden_merito_cph` — Órdenes de mérito CPH

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `concurso_id` | UUID | FK → `dim_concurso` |
| `especialidad` | VARCHAR(200) | |
| `puesto` | VARCHAR(200)? | |
| `expediente` | VARCHAR(200)? | |
| `fecha_publicacion` | DATE | |
| `fecha_vencimiento` | DATE | |
| `fecha_prorroga` | DATE? | |
| `estado` | VARCHAR(20) | `vigente` \| `prorrogada` \| `vencida` |
| `observaciones` | TEXT? | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Índices:** `(especialidad, estado)`, `(concurso_id)`

---

### `dim_orden_merito_integrante_cph`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `orden_merito_id` | UUID | FK → `dim_orden_merito_cph` CASCADE |
| `persona_id` | UUID? | FK → `personas` |
| `cuil` | VARCHAR(11) | |
| `apellido_nombre` | VARCHAR(200) | |
| `especialidad` | VARCHAR(200)? | |
| `posicion` | INT | |
| `designado` | BOOLEAN | default false |
| `concurso_designado_id` | UUID? | FK → `dim_concurso` (concurso donde fue designado) |
| `anulado` | BOOLEAN | default false |
| `motivo_anulado` | VARCHAR(300)? | |
| `created_at` | TIMESTAMPTZ | |

**Unique:** `(orden_merito_id, posicion)`, `(orden_merito_id, cuil)`
**Índices:** `(cuil)`

---

### `dim_orden_merito_ceetps` — Órdenes de mérito CEETPS

Misma estructura que `dim_orden_merito_cph`. FK → `dim_concurso`.

---

### `dim_orden_merito_integrante_ceetps`

Misma estructura que `dim_orden_merito_integrante_cph`.
FK `orden_merito_id` → `dim_orden_merito_ceetps`.

---

## Tablas de carga semanal

### `dim_efectores`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `sigla` | VARCHAR(20) UNIQUE | Código del efector |
| `nombre` | VARCHAR(200) | |
| `universo_totalizador` | VARCHAR(100) | `Hospitales` \| `APS` \| `Nivel Central` \| `SAME` \| `Bienestar` |
| `tipo` | VARCHAR(100)? | Subtipo del efector |
| `activo` | BOOLEAN | |

---

### `dim_organigrama`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `lvl` | INTEGER | Nivel de profundidad |
| `tipo` | VARCHAR(50) | Tipo de nodo |
| `codigo_reparticion` | VARCHAR(20) UNIQUE | Clave de cruce contra cargos |
| `desc_rep` | VARCHAR(200)? | |
| `sigla` | VARCHAR(20) | FK lógica → `dim_efectores.sigla` |
| `padre` | VARCHAR(100)? | Código del nodo padre (`ROOT` si es raíz) |
| `path` | VARCHAR(600) | |
| `path_nombres` | VARCHAR(1200) | |
| `universo_totalizador` | VARCHAR(100)? | |
| `regimen_empleo` | VARCHAR(200)? | |

---

### `dim_puestos`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `id_sial_rol` | VARCHAR(12) UNIQUE | ID del rol en SIAL |
| `cuil` | VARCHAR(11)? | |
| `hospital_sigla` | VARCHAR(20)? | FK → `dim_efectores.sigla` |
| `literal_puesto` | VARCHAR(200)? | |
| `especialidad` | VARCHAR(200)? | |
| `codigo_registro` | VARCHAR(10)? | |
| `regimen_empleo` | VARCHAR(100)? | |
| `situacion_revista` | VARCHAR(100)? | |
| `fecha_desde` | DATE? | |
| `fecha_hasta` | DATE? | NULL = activo |

---

### `dim_actividad_hechos`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `id_sial_rol` | VARCHAR(12) | FK → `dim_puestos` |
| `fecha_desde` | DATE | |
| `fecha_hasta` | DATE? | NULL = activo |
| `sesion_id` | UUID | FK → `dim_carga_sesiones` |

---

### `dim_pou_ocupacion`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `sigla` | VARCHAR(20) | FK → `dim_efectores.sigla` |
| `perfil` | VARCHAR(200) | |
| `especialidad` | VARCHAR(200) | |
| `dotacion_total` | INTEGER? | |
| `activos` | INTEGER? | |
| `vacantes` | INTEGER? | |

**Único:** `(sigla, perfil, especialidad)`

---

### `dim_carga_sesiones`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `estado` | ENUM | `procesando` \| `pendiente_confirmacion` \| `completado` \| `error` |
| `informe` | JSONB? | Resumen de cambios por tipo |
| `error_msg` | TEXT? | |
| `usuario_id` | UUID? | FK → `dim_usuarios` |
| `created_at` | TIMESTAMPTZ | |
| `finalizado_at` | TIMESTAMPTZ? | |

---

### `dim_incidencias`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID PK | |
| `tipo` | ENUM | `baja_gestionable` \| `puesto_nuevo_gestionable` |
| `estado` | ENUM | `pendiente` \| `resuelta` \| `descartada` |
| `sesion_id` | UUID | FK → `dim_carga_sesiones` CASCADE |
| `id_sial_rol` | VARCHAR(12)? | |
| `codigo_registro` | VARCHAR(10) | |
| `efector` | VARCHAR(20) | FK → `dim_efectores.sigla` |
| `literal_puesto` | VARCHAR(200) | |
| `especialidad` | VARCHAR(200)? | |
| `cuil` | VARCHAR(11)? | |
| `concurso_id` | UUID? UNIQUE | FK → `dim_concurso` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

---

## Tablas que NO cambian

| Tabla | Motivo |
|---|---|
| `concursos_asignados` | Polimórfica, ya soporta `referenciaTipo = 'dim_concurso'` |
| `dim_etiquetas_concurso` | Ya existe, FK → `dim_concurso` |
| `etiquetas` | Sin cambios |
| `personas` | Sin cambios |
| `puestos_cargo` | Sin cambios |
| `codigos_registro` | Sin cambios |
| `dim_usuarios` | Sin cambios |
| `notificaciones` | Polimórfica por `origen_tipo` / `origen_id` — solo cambia el valor del string |
| `tareas_pendientes` | Polimórfica por `referencia_tipo` — solo cambia el valor del string |

---

## Tablas legacy a eliminar (al final del sprint)

```
concursos
concursos_cph
concursos_ceetps
concursos_cph_desiertos
sorteos_jurado
miembros_jurado_sorteados
inscriptos_concurso
ordenes_merito
orden_merito_integrantes
etiquetas_concurso_cph
etiquetas_concurso_ceetps
jornadas_sorteo              ← funcionalidad eliminada
jornada_sorteo_concursos     ← funcionalidad eliminada
```

---

## Enums nuevos (Prisma)

```prisma
// Ya existe en schema:
// TipoConcurso { cph, ceetps }

// Nuevo — reemplaza EstadoConcursoCph y EstadoConcursoCeetps:
enum DimEstadoConcurso {
  no_iniciado
  activo
  finalizado
  suspendido
}

// Nuevo — reemplaza EstadoOrdenMerito:
enum DimEstadoOrdenMerito {
  vigente
  prorrogada
  vencida
}
```

> Nota: `DimConcurso.estado` hoy es `String`. Se puede migrar a enum
> `DimEstadoConcurso` en la Fase 1 o dejarlo como string por flexibilidad.

---

## Convenciones de nombres

- Todas las tablas nuevas tienen prefijo `dim_`
- Sufijo `_cph` o `_ceetps` cuando la tabla es exclusiva de un tipo
- FK al padre siempre es `concurso_id` → `dim_concurso.id`
- Timestamps: `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` (con `@updatedAt`)
- IDs: `gen_random_uuid()` vía `@default(dbgenerated(...))`
