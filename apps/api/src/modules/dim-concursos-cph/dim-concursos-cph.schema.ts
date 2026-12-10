import { z } from 'zod'
import { queryBool } from '../../shared/queryBool.js'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido')

export const dimConcursosCphQuerySchema = z.object({
  page:    z.coerce.number().int().min(1).default(1),
  limit:   z.coerce.number().int().min(1).max(200).default(50),
  efector: z.string().trim().min(1).optional(),
  efectorIds: z.string().trim().min(1)
    .transform((v) => v.split(',').filter(Boolean))
    .optional(),
  estado:    z.enum(['no_iniciado', 'autorizado', 'activo', 'finalizado', 'suspendido']).optional(),
  subEstado: z.string().trim().min(1).optional(),
  subEstado3: z.string().trim().min(1).optional(),
  etapa:     z.coerce.number().int().min(1).max(5).optional(),
  suspendido: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  pendienteAutorizacion: queryBool.optional(),
  search:      z.string().trim().min(1).optional(),
  especialidad: z.string().trim().min(1).optional(),
  puesto:       z.string().trim().min(1).optional(),
  conduccion:   z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  origen:       z.enum(['baja', 'ampliacion', 'cobertura']).optional(),
  etiquetaIds:  z.string().trim().min(1).transform((v) => v.split(',').filter(Boolean)).optional(),
  personaOm:    z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  validado:     z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  ordenarPor:   z.enum(['fecha_ee_concurso', 'fecha_baja']).default('fecha_ee_concurso'),
  orden:        z.enum(['asc', 'desc']).default('desc'),
  fechaBajaDesde:        fecha.optional(),
  fechaBajaHasta:        fecha.optional(),
  fechaEeConcursoDesde:  fecha.optional(),
  fechaEeConcursoHasta:  fecha.optional(),
})
export type DimConcursosCphQuery = z.infer<typeof dimConcursosCphQuerySchema>

export const dimPatchConcursoCphSchema = z.object({
  // Puesto solicitado
  especialidadSolicitada:      z.string().trim().max(200).nullable(),
  puestoSolicitado:            z.string().trim().max(200).nullable(),
  puestoCargoSolicitadoId:     z.string().uuid().nullable(),
  siglaSolicitada:             z.string().trim().max(20).nullable(),
  codigoRegistroSolicitadoId:  z.string().uuid().nullable(),
  cambioEspecialidad:          z.boolean().nullable(),
  motivoCambioEspecialidad:    z.string().trim().max(2000).nullable(),
  pendienteAutorizacion:       z.boolean().nullable(),
  // Baja / apertura — eeBaja y eeConcurso van al padre DimConcurso
  eeBaja:          z.string().trim().max(150).nullable(),
  eeCreacion:      z.string().trim().max(150).nullable(),
  eeConcurso:      z.string().trim().max(150).nullable(),
  fechaBaja:       fecha.nullable(),
  ifAutorizacion:  z.string().trim().max(150).nullable(),
  fechaAutorizacion: fecha.nullable(),
  // Llamado
  sorteoJurado:    fecha.nullable(),
  tipoGestion:     z.enum(['centralizado', 'descentralizado']).nullable(),
  disposicion:     z.string().trim().max(100).nullable(),
  // Inscripción / examen / OM
  fechaInscDesde:  fecha.nullable(),
  fechaInscHasta:  fecha.nullable(),
  fechaExamen:     fecha.nullable(),
  fechaOrdenMerito: fecha.nullable(),
  qInscriptos:     z.number().int().min(0).nullable(),
  // IFACS / INSAL
  fechaIfacs:      fecha.nullable(),
  fechaInsal:      fecha.nullable(),
  ifacs:           z.string().trim().max(200).nullable(),
  insal:           z.string().trim().max(200).nullable(),
  insalAceptado:   z.boolean().nullable(),
  insalRechazados: z.array(z.string().uuid()),
  inscriptoReservadoId: z.string().uuid().nullable(),
  // Designación
  eeDesignacion:        z.string().trim().max(150).nullable(),
  cargaDocumentacion:   z.boolean().nullable(),
  fechaAptoMedico:      fecha.nullable(),
  fechaIte:             fecha.nullable(),
  proyectoResolucion:   z.boolean().nullable(),
  resoALaFirma:         z.boolean().nullable(),
  resolucionDesignacion: z.string().trim().max(100).nullable(),
  fechaResolucion:      fecha.nullable(),
  cargoSial:            z.string().trim().max(50).nullable(),
  personaDesignadaId:   z.string().uuid().nullable(),
  // Desierto
  dispoDesierta:        z.string().trim().max(50).nullable(),
  fechaDispoDesierta:   fecha.nullable(),
  observaciones:        z.string().trim().max(2000).nullable(),
}).partial().strict()
export type DimPatchConcursoCphBody = z.infer<typeof dimPatchConcursoCphSchema>

export const dimSuspenderConcursoCphSchema = z.object({
  suspendido:   z.boolean().default(true),
  observaciones: z.string().trim().max(2000).optional(),
})
export type DimSuspenderConcursoCphBody = z.infer<typeof dimSuspenderConcursoCphSchema>

export const dimDeclararDesiertoSchema = z.object({
  dispoDesierta:      z.string().trim().min(1).max(50),
  fechaDispoDesierta: fecha,
  observaciones:      z.string().trim().max(2000).optional(),
})
export type DimDeclararDesiertoBody = z.infer<typeof dimDeclararDesiertoSchema>

export const dimDesignarCphSchema = z.object({
  personaId:  z.string().uuid(),
  fechaDesde: fecha,
  idSialRol:  z.string().trim().max(50).optional(),
})
export type DimDesignarCphBody = z.infer<typeof dimDesignarCphSchema>

const dimAsignarDesignadoPersonaSchema = z.object({ personaId: z.string().uuid() })
const dimAsignarDesignadoManualSchema = z.object({
  refCuil:   z.string().trim().transform((s) => s.replace(/\D/g, '')).refine((s) => s.length === 11, 'El CUIL debe tener 11 dígitos'),
  refNombre: z.string().trim().min(1).max(200),
  idSialRol: z.string().trim().max(50).optional(),
})
export const dimAsignarDesignadoCphSchema = z.union([dimAsignarDesignadoPersonaSchema, dimAsignarDesignadoManualSchema])
export type DimAsignarDesignadoCphBody = z.infer<typeof dimAsignarDesignadoCphSchema>

export const dimGenerarSorteoJuradoSchema = z.object({
  cantTitulares:            z.number().int().min(1).max(10).default(3),
  cantSuplentes:            z.number().int().min(1).max(10).default(3),
  antiguedadMinimaAnios:    z.number().int().min(0).max(60).default(15),
  especialidadesAdicionales: z.array(z.string().trim().min(1).max(200)).max(3).optional(),
  expedienteEspecialidades:  z.string().trim().min(1).max(200).optional(),
  semilla:                   z.string().trim().min(1).max(64).optional(),
  observaciones:             z.string().trim().max(2000).optional(),
}).refine(
  (b) => !b.especialidadesAdicionales?.length || !!b.expedienteEspecialidades,
  { message: 'El expediente que respalda las especialidades adicionales es obligatorio', path: ['expedienteEspecialidades'] },
)
export type DimGenerarSorteoJuradoBody = z.infer<typeof dimGenerarSorteoJuradoSchema>

export const dimReutilizarJuradoSchema = z.object({ sorteoOrigenId: z.string().uuid() })
export const dimDesignarDesdeOmSchema = z.object({
  integranteId: z.string().uuid(),
  motivo:       z.string().trim().max(300).optional(),
})
export type DimDesignarDesdeOmBody = z.infer<typeof dimDesignarDesdeOmSchema>

// Inscriptos
export const dimInscriptoSchema = z.object({
  apellido:        z.string().trim().min(1).max(120),
  nombre:          z.string().trim().min(1).max(120),
  dni:             z.string().trim().max(20).optional(),
  cuil:            z.string().trim().max(20).optional(),
  sexo:            z.string().trim().max(4).optional(),
  fechaNacimiento: fecha.optional(),
  nacionalidad:    z.string().trim().max(80).optional(),
  telefono:        z.string().trim().max(40).optional(),
  email:           z.string().trim().max(200).optional(),
  titulo:          z.string().trim().max(200).optional(),
  matricula:       z.string().trim().max(80).optional(),
  especialidad:    z.string().trim().max(200).optional(),
  observaciones:   z.string().trim().max(2000).optional(),
})
export type DimInscriptoBody = z.infer<typeof dimInscriptoSchema>

export const dimInscriptoPatchSchema = dimInscriptoSchema.extend({
  presentoExamen: z.boolean().optional(),
  nota:           z.number().min(0).max(10).optional(),
  ordenMerito:    z.number().int().min(1).optional(),
}).partial()
export type DimInscriptoPatchBody = z.infer<typeof dimInscriptoPatchSchema>

export const dimPublicarInscripcionSchema = z.object({
  fechaInscDesde: fecha.optional(),
  fechaInscHasta: fecha.optional(),
}).partial()

export const dimPublicarExamenSchema = z.object({
  fechaExamen: fecha.optional(),
}).partial()
