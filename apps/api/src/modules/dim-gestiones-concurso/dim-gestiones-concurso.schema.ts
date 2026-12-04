import { z } from 'zod'

export const TIPOS_GESTION = ['alta_por_baja', 'ampliacion', 'retencion_de_cargo', 'cobertura_dotacion'] as const

// Estados de concurso (dim_concurso) + estados de la solicitud de alta para ampliaciones sin concurso todavía.
export const ESTADOS_GESTION = [
  'no_iniciado', 'autorizado', 'activo', 'finalizado', 'suspendido',
  'autorizada_director', 'aprobada', 'rechazada',
] as const

export const gestionesConcursoQuerySchema = z.object({
  page:           z.coerce.number().int().min(1).default(1),
  limit:          z.coerce.number().int().min(1).max(200).default(50),
  efector:        z.string().trim().min(1).optional(),
  codigoRegistro: z.string().trim().min(1).optional(),
  estado:         z.enum(ESTADOS_GESTION).optional(),
  tipo:           z.enum(TIPOS_GESTION).optional(),
})
export type GestionesConcursoQuery = z.infer<typeof gestionesConcursoQuerySchema>

export const gestionIdParamsSchema = z.object({
  id: z.string().uuid(),
})
