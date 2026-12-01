import { z } from 'zod'

const sigla = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{2,20}$/, 'Formato de sigla inválido')
  .transform((s) => s.toUpperCase())

// El front manda el CUIL con guiones (20-12345678-9); se guarda solo con dígitos.
const cuil = z
  .string()
  .transform((s) => s.replace(/[^0-9]/g, ''))
  .pipe(z.string().length(11, 'El CUIL debe tener 11 dígitos'))

export const declararTransferenciaSchema = z
  .object({
    apellido: z.string().trim().min(1).max(120),
    nombre: z.string().trim().min(1).max(120),
    cuil,
    siglaOrigen: sigla,
    siglaDestino: sigla,
    // Carrera (dim_carreras.codigo_registro): define el formato del código de cargo (X-5).
    codigoRegistro: z.string().trim().min(1).max(10).transform((s) => s.toUpperCase()).optional(),
  })
  .refine((v) => v.siglaOrigen !== v.siglaDestino, {
    message: 'La sigla de origen y la de destino deben ser distintas',
    path: ['siglaDestino'],
  })

export const transferenciasQuerySchema = z.object({
  estado: z.enum(['declarada', 'en_padron', 'confirmada']).optional(),
  siglaDestino: sigla.optional(),
})

export type DeclararTransferenciaBody = z.infer<typeof declararTransferenciaSchema>
export type TransferenciasQuery = z.infer<typeof transferenciasQuerySchema>
