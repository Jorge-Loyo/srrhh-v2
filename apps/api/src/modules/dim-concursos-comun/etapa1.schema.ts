import { z } from 'zod'

const texto = (max: number) => z.string().trim().min(1).max(max)

/** Body de PUT /:id/etapa1 y de POST /:id/etapa1/evaluar. Los campos no listados se rechazan. */
export const etapa1BodySchema = z
  .object({
    /** updatedAt del concurso que vio el cliente (concurrencia optimista). */
    version: z.string().min(1),
    eeConcurso: texto(150),
    ifAutorizacion: z.string().trim().max(150).nullable().optional(),
    efector: z.string().trim().min(1).max(20).optional(),
    codigoRegistro: z.string().trim().min(1).max(10).optional(),
    tipoCargoId: z.number().int().positive().optional(),
    especialidadId: z.number().int().positive().nullable().optional(),
    motivoCambioEspecialidad: texto(2000).optional(),
    transformar: z.object({ prefijo: texto(20) }).strict().optional(),
    division: z.object({ expedientes: z.tuple([texto(150), texto(150)]) }).strict().optional(),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (!b.division) return
    const [e1, e2] = b.division.expedientes
    if (b.transformar) ctx.addIssue({ code: 'custom', path: ['division'], message: 'La división no se combina con la transformación' })
    if (e1 === e2) ctx.addIssue({ code: 'custom', path: ['division', 'expedientes'], message: 'Los dos expedientes deben ser distintos' })
    if (e1 !== b.eeConcurso) ctx.addIssue({ code: 'custom', path: ['division', 'expedientes', 0], message: 'El primer expediente es el expediente de concurso del formulario' })
  })

export type Etapa1Body = z.infer<typeof etapa1BodySchema>

export const resolverAutorizacionBodySchema = z.object({ observaciones: z.string().trim().max(2000).optional() }).strict()
/** Después de la etapa 1 solo se completa el IF de autorización. */
export const ifAutorizacionBodySchema = z.object({
  ifAutorizacion: z.string().trim().max(150).nullable(),
})

export const suspenderConcursoBodySchema = z.object({
  motivo: z.string().trim().min(3, 'Indicá el motivo de la suspensión').max(500),
})
