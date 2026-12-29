import { z } from 'zod'

export const MAX_ARCHIVO_BYTES = 10 * 1024 * 1024

export const enviarRespuestaSchema = z.object({
  nombre: z.string().trim().min(2).max(200),
  fechaRespuesta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  respuestas: z.record(z.string().max(80), z.string().max(10_000))
    .refine((r) => Object.keys(r).length <= 100, 'Demasiadas respuestas'),
  archivo: z.object({
    nombre: z.string().trim().min(1).max(255),
    tipo: z.string().trim().max(150),
    // base64 sin el prefijo data:
    datos: z.string().max(Math.ceil((MAX_ARCHIVO_BYTES * 4) / 3) + 8),
  }).optional(),
})
export type EnviarRespuestaBody = z.infer<typeof enviarRespuestaSchema>
