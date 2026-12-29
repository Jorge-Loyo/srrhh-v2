import { z } from 'zod'

export const dimIncidenciasQuerySchema = z.object({
  page:           z.coerce.number().int().min(1).default(1),
  limit:          z.coerce.number().int().min(1).max(200).default(50),
  tipo:           z.enum(['baja_gestionable', 'puesto_nuevo_gestionable']).optional(),
  estado:         z.enum(['pendiente', 'resuelta', 'descartada']).optional(),
  efector:        z.string().trim().min(1).optional(),
  codigoRegistro: z.string().trim().min(1).optional(),
})

export type DimIncidenciasQuery = z.infer<typeof dimIncidenciasQuerySchema>

export const paginadoQuerySchema = z.object({
  page:           z.coerce.number().int().min(1).default(1),
  limit:          z.coerce.number().int().min(1).max(200).default(50),
  efector:        z.string().trim().min(1).optional(),
  codigoRegistro: z.string().trim().min(1).optional(),
  // Búsqueda libre (por ahora la usa solo Puestos sin cargo).
  buscar:         z.string().trim().min(1).max(100).optional(),
})

export type PaginadoQuery = z.infer<typeof paginadoQuerySchema>

/** Bajas sin concurso: con cargo (acción: pasar a No vigente) o sin cargo; desde una fecha de baja (default 2026). */
export const bajasSinConcursoQuerySchema = paginadoQuerySchema.extend({
  subtipo: z.enum(['con_cargo', 'sin_cargo']).default('con_cargo'),
  desde:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-01-01'),
})
export type BajasSinConcursoQuery = z.infer<typeof bajasSinConcursoQuerySchema>

/** Bloqueados: filtro opcional por motivo del bloqueo ('(sin motivo)' para los vacíos). */
export const bloqueadosQuerySchema = paginadoQuerySchema.extend({
  motivo: z.string().trim().min(1).max(200).optional(),
})
export type BloqueadosQuery = z.infer<typeof bloqueadosQuerySchema>

/** Retenciones: filtro por estado del reemplazo / destino del titular. */
export const retencionesQuerySchema = paginadoQuerySchema.extend({
  estado: z.enum(['todas', 'con_suplente', 'sin_suplente', 'sin_destino']).default('todas'),
})
export type RetencionesQuery = z.infer<typeof retencionesQuerySchema>

export const vencimientosQuerySchema = paginadoQuerySchema.extend({
  rango: z.enum(['vencidos', '30', '90', '365', 'todos']).default('90'),
  tipo:  z.enum(['conduccion', 'estructura']).optional(),
})
export const alertaVencimientoBodySchema = z.object({
  rolSlug: z.string().trim().min(1).max(40),
  dias:    z.coerce.number().int().min(0).max(730),
  tipo:    z.enum(['conduccion', 'estructura']).nullable().optional(),
  efector: z.string().trim().max(20).nullable().optional(),
  activa:  z.boolean().optional(),
})

/** Crear el cargo de una baja: la especialidad se elige del catálogo del puesto (obligatoria en CPH). */
export const crearCargoBajaBodySchema = z.object({
  especialidadId: z.number().int().positive().nullable().optional(),
})
export const bajasNoVigenteBodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
})

export const iniciarConcursoBodySchema = z.object({
  observaciones: z.string().trim().optional(),
})

export const descartarBodySchema = z.object({
  motivo: z.string().trim().optional(),
})

export const dimConcursosQuerySchema = z.object({
  page:              z.coerce.number().int().min(1).default(1),
  limit:             z.coerce.number().int().min(1).max(200).default(50),
  tipo:              z.enum(['cph', 'ceetps']).optional(),
  // /concursos/cph y /concursos/ceetps: solo desde esta etapa (2 = ya pasaron la etapa 1). Sin estado, trae activos y autorizados.
  etapaDesde:        z.coerce.number().int().min(1).max(5).optional(),
  estado:            z.string().trim().min(1).optional(),
  efector:           z.string().trim().min(1).optional(),
  // efectorIds: lista separada por comas de siglas (OR)
  efectorIds:        z.string().trim().min(1).optional(),
  codigoRegistro:    z.string().trim().min(1).optional(),
  motivoOrigen:      z.enum(['alta_por_baja', 'nuevo_cargo']).optional(),
  // tipoOrigen agrupa los motivos del Actualizador (baja/ampliacion/retencion) y del sistema
  tipoOrigen:        z.enum(['alta_por_baja', 'ampliacion', 'retencion', 'cobertura']).optional(),
  search:            z.string().trim().min(1).optional(),
  especialidad:      z.string().trim().min(1).optional(),
  puesto:            z.string().trim().min(1).optional(),
  // Filtros avanzados por catálogo dim: puesto (dim_tipos_cargos) y especialidad (dim_especialidades) por id.
  // La carrera se filtra con `codigoRegistro` (dim_carreras).
  tipoCargoId:       z.coerce.number().int().positive().optional(),
  especialidadId:    z.coerce.number().int().positive().optional(),
  // Etapa 1..5 que muestra la fila (pasoConcurso) y etiquetas (cualquiera de las elegidas), separadas por coma.
  etapa:             z.coerce.number().int().min(1).max(5).optional(),
  etiquetaIds:       z.string().transform((v) => v.split(',').filter(Boolean)).pipe(z.array(z.string().uuid())).optional(),
  subEstado:         z.string().trim().min(1).optional(),
  // Tipo de cargo: 'true' = conducción, 'false' = ejecución; sin valor no filtra.
  conduccion:        z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  // Solo CPH: persona elegida y validación contra el padrón.
  personaOm:         z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  validado:          z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  // Solo CPH: avanzó de paso sin cargar el dato que corresponde.
  conFaltantes:      z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  // Orden: 'fecha_ee_concurso' = fecha de alta del concurso (created_at), 'fecha_baja' = fecha de baja del hijo CPH/CEETPS.
  ordenarPor:        z.enum(['fecha_ee_concurso', 'fecha_baja']).default('fecha_ee_concurso'),
  orden:             z.enum(['asc', 'desc']).default('desc'),
  fechaBajaDesde:    z.string().trim().min(1).optional(),
  fechaBajaHasta:    z.string().trim().min(1).optional(),
  // "Fecha de carga" (created_at): días AAAA-MM-DD.
  fechaConcursoDesde: z.string().date().optional(),
  fechaConcursoHasta: z.string().date().optional(),
  // Solo los concursos de los efectores asignados al usuario (dim_usuario_efectores): "Mis efectores".
  misEfectores:      z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
})

export type DimConcursosQuery = z.infer<typeof dimConcursosQuerySchema>

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido')

// B-17: buscador de cargos de dim_cargos para el wizard Alta por Baja
export const dimCargosQuerySchema = z.object({
  page:             z.coerce.number().int().min(1).default(1),
  limit:            z.coerce.number().int().min(1).max(100).default(40),
  efector:          z.string().trim().min(1).optional(),
  codigoRegistro:   z.string().trim().min(1).optional(),
  estado:           z.string().trim().min(1).optional(),
  /** Código exacto (cargo preseleccionado desde una baja): no aplica el filtro de estado por defecto. */
  codigoCargo:      z.string().trim().min(1).optional(),
  search:           z.string().trim().min(2).optional(),
  personaSearch:    z.string().trim().min(2).optional(),
  puesto:           z.string().trim().min(1).optional(),
  especialidad:     z.string().trim().min(1).optional(),
  situacionRevista: z.string().trim().min(1).optional(),
  soloVacantes:     z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  // Listado de /cargos: sub-estado (Ocupado / Vacante) y modalidad (POF / POU). estado='todos' incluye No vigente.
  subEstado:        z.string().trim().min(1).optional(),
  modalidad:        z.string().trim().min(1).optional(),
  /** D2: selector de operaciones sobre cargos existentes. 'pou' = modalidad POU; 'estructura' = conducción. */
  universo:         z.enum(['pou', 'estructura']).optional(),
  /** Buscador para concursar (alta por baja): sin jefaturas no concursables; en su lugar, su cargo base. */
  paraConcurso:     z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  /** Cobertura con carrera 23: cargos de guardia CPH-G que todavía no tienen suplente SG. */
  paraSuplenteGuardia: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
})
export type DimCargosQuery = z.infer<typeof dimCargosQuerySchema>

// B-17: Alta por Baja con concurso. `retencion_de_cargo` (B-16) crea antes el remplazante R- y el concurso va sobre él:
// usa docRespaldatoria como documento de respaldo de la retención y periodoDesde/periodoHasta si el cargo es de conducción.
export const borradorAltaPorBajaBodySchema = z.object({
  codigoCargo:       z.string().trim().min(1).max(30),
  motivoConcurso:    z.enum(['alta_por_baja', 'cobertura_dotacion', 'nuevo_cargo', 'retencion_de_cargo']).default('alta_por_baja'),
  fechaBaja:         fechaIso.optional(),
  eeBaja:            z.string().trim().max(150).optional(),
  docRespaldatoria:  z.string().trim().max(500).optional(),
  fechaPaseParalelo: fechaIso.optional().or(z.literal('')),
  partida:           z.string().trim().max(100).optional(),
  cargaHoraria:      z.coerce.number().int().min(1).max(99).optional(),
  tipoBaja:          z.string().trim().max(100).optional(),
  motivo:            z.string().trim().max(500).optional(),
  observaciones:     z.string().trim().max(2000).optional(),
  periodoDesde:      fechaIso.optional(),
  periodoHasta:      fechaIso.optional(),
})
export type BorradorAltaPorBajaBody = z.infer<typeof borradorAltaPorBajaBodySchema>

export const altaPorBajaBodySchema = z.object({
  codigoCargo:       z.string().trim().min(1).max(30),
  motivoConcurso:    z.enum(['alta_por_baja', 'cobertura_dotacion', 'nuevo_cargo', 'retencion_de_cargo']).default('alta_por_baja'),
  fechaBaja:         fechaIso,
  eeBaja:            z.string().trim().max(150).optional(),
  docRespaldatoria:  z.string().trim().max(500).optional(),
  fechaPaseParalelo: fechaIso.optional().or(z.literal('')),
  partida:           z.string().trim().max(100).optional(),
  cargaHoraria:      z.coerce.number().int().min(1).max(99).optional(),
  tipoBaja:          z.string().trim().max(100).optional(),
  motivo:            z.string().trim().max(500).optional(),
  observaciones:     z.string().trim().max(2000).optional(),
  periodoDesde:      fechaIso.optional(),
  periodoHasta:      fechaIso.optional(),
  /** Cobertura de dotación con carrera 23: codigoCargo es el cargo de guardia (CPH-G) y se crea su suplente SG. */
  crearSuplenteGuardia: z.boolean().optional(),
})
export type AltaPorBajaBody = z.infer<typeof altaPorBajaBodySchema>

