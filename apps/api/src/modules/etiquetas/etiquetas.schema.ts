import { z } from 'zod'
import { queryBool } from '../../shared/queryBool.js'

export const etiquetasQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  activo: queryBool.optional(),
})

export const createEtiquetaSchema = z.object({
  nombre: z.string().trim().min(1).max(100),
  color: z.string().trim().max(20).optional(),
})

export const updateEtiquetaSchema = z.object({
  nombre: z.string().trim().min(1).max(100).optional(),
  color: z.string().trim().max(20).optional(),
  activo: z.boolean().optional(),
})

const entidadEnum = z.enum(['cargo', 'concurso_cph', 'concurso_ceetps', 'baja', 'solicitud_alta', 'dim_cargo', 'dim_concurso'])

export const asignarEtiquetaSchema = z.object({
  entidad: entidadEnum,
  // dim_cargo usa codigoCargo (varchar), el resto UUID
  entidadId: z.string().min(1),
})

export type EtiquetasQuery = z.infer<typeof etiquetasQuerySchema>
export type CreateEtiquetaBody = z.infer<typeof createEtiquetaSchema>
export type UpdateEtiquetaBody = z.infer<typeof updateEtiquetaSchema>
export type AsignarEtiquetaBody = z.infer<typeof asignarEtiquetaSchema>
