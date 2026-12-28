import { z } from 'zod'

const sigla = z.string().trim().min(1).max(20).transform((s) => s.toUpperCase())
const texto = (max: number) => z.string().trim().max(max)
const entero = z.number().int().min(0).max(500)

const filaRef = z.object({
  sigla,
  perfilPou: texto(100).min(1),
  especialidadPou: texto(200).min(1),
})

export const filaEditadaSchema = filaRef.extend({
  perfil: texto(100).min(1),
  especialidad: texto(200),
  dotacionDiaria: entero,
  dotacionSemanal: entero,
  grupo: texto(60).optional(),
  nombreHospital: texto(200).optional(),
})

const codigoCargo = texto(50).min(1)

export const accionSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('alta'), destino: filaRef, cantidad: z.number().int().min(1).max(200) }),
  z.object({ tipo: z.literal('baja'), codigoCargo }),
  z.object({ tipo: z.literal('pasaje_pof'), codigoCargo }),
  z.object({ tipo: z.literal('transferencia'), codigoCargo, destino: filaRef }),
])

export const guardarModificacionSchema = z.object({
  expediente: texto(150).min(3),
  observaciones: texto(2000).optional(),
  filas: z.array(filaEditadaSchema).max(2000),
  acciones: z.array(accionSchema).max(2000),
}).refine((b) => b.filas.length > 0 || b.acciones.length > 0, { message: 'La modificación no tiene cambios' })

export type GuardarModificacionBody = z.infer<typeof guardarModificacionSchema>
export type AccionBody = z.infer<typeof accionSchema>

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido')

export const cargarResolucionSchema = z.object({
  /** Número de la resolución, p. ej. RESOL-2026-3286-GCABA-MSGC */
  resolucion: texto(100).min(3),
  /** Número GEDO, p. ej. RS-2026-35826907-GCABA-MSGC */
  resolucionGedo: texto(100).optional(),
  /** Número GEDO del Anexo I, p. ej. IF-2026-35805870-GCABA-DGAYDRH */
  anexoIf: texto(100).optional(),
  fechaResolucion: fecha,
  vigenteDesde: fecha.optional(),
})

export type CargarResolucionBody = z.infer<typeof cargarResolucionSchema>
