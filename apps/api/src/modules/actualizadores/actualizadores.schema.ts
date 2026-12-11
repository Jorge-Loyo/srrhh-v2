import { z } from 'zod'

export const listSesionesQuerySchema = z.object({
  estado: z.enum(['procesando', 'pendiente_confirmacion', 'confirmando', 'completado', 'error']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

export const itemsQuerySchema = z.object({
  archivo: z.enum(['cph', 'ceetps']).optional(),
  categoria: z.enum(['nuevo', 'modificado', 'sin_cambios', 'ambiguo', 'no_actualizado', 'solo_sistema']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})

export const discrepanciasQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})

export const sesionParamsSchema = z.object({ id: z.string().uuid() })
export const propuestasQuerySchema = z.object({
  estado: z.enum(['pendiente', 'aceptada', 'rechazada', 'creada']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})
export const propuestaParamsSchema = z.object({ id: z.string().uuid(), propuestaId: z.string().uuid() })
