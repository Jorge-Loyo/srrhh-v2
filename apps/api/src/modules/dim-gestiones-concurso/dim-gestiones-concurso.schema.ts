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
  /** CUIL de la persona de la baja, expediente (origen, baja o concurso) o código de cargo. */
  search:         z.string().trim().min(3).max(100).optional(),
})
export type GestionesConcursoQuery = z.infer<typeof gestionesConcursoQuerySchema>

export const gestionIdParamsSchema = z.object({
  id: z.string().uuid(),
})
// Documento de inicio editado por el usuario: mismo armado que genera el front (intro, cuadro rojo, cierre, cuadro verde).
const campoDocumentoSchema = z.tuple([z.string().trim().max(120), z.string().max(2000)])
export const documentoEditadoParamsSchema = z.object({
  id:        z.string().uuid(),
  documento: z.enum(['validacion', 'autorizacion']),
})
export const documentoEditadoBodySchema = z.object({
  contenido: z.object({
    intro:       z.string().max(2000),
    boxTitulo:   z.string().trim().min(1).max(120),
    campos:      z.array(campoDocumentoSchema).max(40),
    cierre:      z.string().max(8000),
    camposVerde: z.array(campoDocumentoSchema).max(40).optional(),
  }),
})
