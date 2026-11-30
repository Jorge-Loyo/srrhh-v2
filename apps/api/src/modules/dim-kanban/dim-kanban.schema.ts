import { z } from 'zod'

export const asignarDimConcursoSchema = z.object({
  dimConcursoId: z.string().uuid(),
  usuarioId:     z.string().uuid().nullable(),
})

export const gestionEfectorSchema = z.object({
  usuarioId: z.string().uuid(),
  efector:   z.string().min(1).max(20),
})

export const crearTareaDimSchema = z.object({
  dimConcursoId:         z.string().uuid(),
  usuarioDestinatarioId: z.string().uuid(),
  mensaje:               z.string().min(1).max(500),
})

export type AsignarDimConcursoBody = z.infer<typeof asignarDimConcursoSchema>
export type GestionEfectorBody     = z.infer<typeof gestionEfectorSchema>
export type CrearTareaDimBody      = z.infer<typeof crearTareaDimSchema>
