import { z } from 'zod'
import { CATEGORIAS_CARGOS } from './tipos.js'

const categoria = z.enum(CATEGORIAS_CARGOS as [string, ...string[]])

export const listarCargosQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

export const itemsCargosQuerySchema = z.object({
  categoria: categoria.optional(),
  sigla: z.string().trim().min(1).max(50).optional(),
  acronimo: z.string().trim().min(1).max(50).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})

export const exportCargosQuerySchema = z.object({
  categoria: categoria.optional(),
  sigla: z.string().trim().min(1).max(50).optional(),
  acronimo: z.string().trim().min(1).max(50).optional(),
})

export type ItemsCargosQuery = z.infer<typeof itemsCargosQuerySchema>
export type ExportCargosQuery = z.infer<typeof exportCargosQuerySchema>
