import { z } from 'zod'
import { queryBool } from '../../shared/queryBool.js'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido')

export const dimConcursosCeetpsQuerySchema = z.object({
  page:    z.coerce.number().int().min(1).default(1),
  limit:   z.coerce.number().int().min(1).max(200).default(50),
  efector: z.string().trim().min(1).optional(),
  efectorIds: z.string().trim().min(1)
    .transform((v) => v.split(',').filter(Boolean))
    .optional(),
  estado:    z.enum(['no_iniciado', 'autorizado', 'activo', 'finalizado', 'suspendido']).optional(),
  subEstado: z.string().trim().min(1).optional(),
  suspendido: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  pendienteAutorizacion: queryBool.optional(),
  search:       z.string().trim().min(1).optional(),
  especialidad: z.string().trim().min(1).optional(),
  puesto:       z.string().trim().min(1).optional(),
  etiquetaIds:  z.string().trim().min(1).transform((v) => v.split(',').filter(Boolean)).optional(),
  personaOm:    z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  ordenarPor:   z.enum(['fecha_ee_concurso', 'fecha_baja']).default('fecha_ee_concurso'),
  orden:        z.enum(['asc', 'desc']).default('desc'),
  fechaBajaDesde:       fecha.optional(),
  fechaBajaHasta:       fecha.optional(),
  fechaEeConcursoDesde: fecha.optional(),
  fechaEeConcursoHasta: fecha.optional(),
})
export type DimConcursosCeetpsQuery = z.infer<typeof dimConcursosCeetpsQuerySchema>

export const dimPatchConcursoCeetpsSchema = z.object({
  // Baja / apertura — eeBaja y eeConcurso van al padre DimConcurso
  eeBaja:               z.string().trim().max(150).nullable(),
  eeCreacion:           z.string().trim().max(150).nullable(),
  eeConcurso:           z.string().trim().max(150).nullable(),
  fechaBaja:            fecha.nullable(),
  fechaCaratulacion:    fecha.nullable(),
  // Autorización
  ifAutorizacion:       z.string().trim().max(150).nullable(),
  fechaAutorizacion:    fecha.nullable(),
  tipoGestion:          z.string().trim().max(20).nullable(),
  pendienteAutorizacion: z.boolean().nullable(),
  // Puesto solicitado
  puestoSolicitado:          z.string().trim().max(200).nullable(),
  puestoCargoSolicitadoId:   z.string().uuid().nullable(),
  cambioEspecialidad:        z.boolean().nullable(),
  docCambioEspecialidad:     z.string().trim().max(500).nullable(),
  tipificadorOrigen:         z.string().trim().max(200).nullable(),
  // Llamado
  dispoLlamado:         z.string().trim().max(500).nullable(),
  cargaHoraria:         z.number().int().min(0).nullable(),
  apertura2x18:         z.boolean().nullable(),
  informeApertura:      z.string().trim().max(150).nullable(),
  expedienteConcurso2:  z.string().trim().max(150).nullable(),
  cantidadCargos:       z.number().int().min(1).nullable(),
  // Inscripción / examen / OM
  fechaInscDesde:       fecha.nullable(),
  fechaInscHasta:       fecha.nullable(),
  fechaExamen:          fecha.nullable(),
  fechaOrdenMerito:     fecha.nullable(),
  // IFACS / INSAL
  fechaIfacs:           fecha.nullable(),
  fechaInsal:           fecha.nullable(),
  // Designación
  expedienteDesignacion: z.string().trim().max(150).nullable(),
  dispoDesignacion:      z.string().trim().max(500).nullable(),
  resolucionDesignacion: z.string().trim().max(500).nullable(),
  personaDesignadaId:    z.string().uuid().nullable(),
  puestoDesignado:       z.string().trim().max(150).nullable(),
  estadoApto:            z.string().trim().max(100).nullable(),
  numeroAptoMedico:      z.string().trim().max(100).nullable(),
  fechaProyectoDispo:    fecha.nullable(),
  altaSial:              z.boolean().nullable(),
  codigoSial:            z.string().trim().max(100).nullable(),
  // Desierto
  dispoDesierta:         z.string().trim().max(50).nullable(),
  fechaDispoDesierta:    fecha.nullable(),
  observaciones:         z.string().trim().max(2000).nullable(),
}).partial().strict()
export type DimPatchConcursoCeetpsBody = z.infer<typeof dimPatchConcursoCeetpsSchema>

export const dimSuspenderConcursoCeetpsSchema = z.object({
  suspendido:    z.boolean().default(true),
  observaciones: z.string().trim().max(2000).optional(),
})
export type DimSuspenderConcursoCeetpsBody = z.infer<typeof dimSuspenderConcursoCeetpsSchema>

export const dimDeclararDesiertoCeetpsSchema = z.object({
  dispoDesierta:      z.string().trim().min(1).max(50),
  fechaDispoDesierta: fecha,
  observaciones:      z.string().trim().max(2000).optional(),
})
export type DimDeclararDesiertoCeetpsBody = z.infer<typeof dimDeclararDesiertoCeetpsSchema>

export const dimDesignarCeetpsSchema = z.object({
  personaId: z.string().uuid(),
})
export type DimDesignarCeetpsBody = z.infer<typeof dimDesignarCeetpsSchema>

// Jurado manual (sin sorteo)
export const dimMiembroJuradoCeetpsSchema = z.object({
  personaId:     z.string().uuid().optional(),
  rol:           z.enum(['titular', 'suplente']),
  orden:         z.number().int().min(1),
  apellidoNombre: z.string().trim().min(1).max(200),
  cuil:          z.string().trim().transform((s) => s.replace(/\D/g, '')).refine((s) => s.length === 11, 'CUIL debe tener 11 dígitos'),
  especialidad:  z.string().trim().max(200).optional(),
  observaciones: z.string().trim().max(2000).optional(),
})
export type DimMiembroJuradoCeetpsBody = z.infer<typeof dimMiembroJuradoCeetpsSchema>

// Inscriptos
export const dimInscriptoCeetpsSchema = z.object({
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
export type DimInscriptoCeetpsBody = z.infer<typeof dimInscriptoCeetpsSchema>

export const dimInscriptoCeePatchSchema = dimInscriptoCeetpsSchema.extend({
  presentoExamen: z.boolean().optional(),
  nota:           z.number().min(0).max(10).optional(),
  ordenMerito:    z.number().int().min(1).optional(),
}).partial()
export type DimInscriptoCeePatchBody = z.infer<typeof dimInscriptoCeePatchSchema>
