import { z } from 'zod'
import { type TipoCarga, TIPOS_CARGA } from '../../dominio/padron/detectarTipo.js'

// Tipos que pasan por flujo preview/confirmar
export const TIPOS_CON_PREVIEW = new Set<TipoCarga>(['cargos_salud', 'bajas_salud', 'arbol', 'ocupacion_pou'])

export const ESTADOS_CARGA = ['pendiente_confirmacion', 'procesando', 'completado', 'error'] as const
export type EstadoCarga = (typeof ESTADOS_CARGA)[number]

export const listSesionesQuerySchema = z.object({
  tipo:   z.enum(TIPOS_CARGA).optional(),
  estado: z.enum(ESTADOS_CARGA).optional(),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

export const diffsQuerySchema = z.object({
  tabla:  z.string().optional(),
  tipo:   z.enum(['nuevo', 'modificado', 'eliminado']).optional(),
  limit:  z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})
