import { z } from 'zod'

// S3-1/S3-3: filtros de GET /api/v1/personas — ver PersonaFilters en
// packages/types (misma forma, pero acá como query string: todo llega como
// string y se coerciona/valida).
// Un grupo de filtros de la cascada de catálogo (repartición · escalafón → modalidad
// → puesto → especialidad), compilado a un EXISTS en personas.service. Todos los
// campos opcionales: puede filtrar solo por
// escalafón, o por escalafón+puesto, etc.
export const grupoCatalogoSchema = z.object({
  hospitalId: z.string().trim().min(1).optional(),
  escalafonId: z.string().trim().min(1).optional(),
  // S25: código de registro puntual del escalafón (ej. CPH → 22 ó 37). Acota
  // dentro del escalafón ya elegido.
  codigoRegistroId: z.string().trim().min(1).optional(),
  modalidad: z.enum(['pof', 'pou', 'ambos']).optional(),
  puestoCargoId: z.string().trim().min(1).optional(),
  especialidadPuestoId: z.string().trim().min(1).optional(),
})

export type GrupoCatalogo = z.infer<typeof grupoCatalogoSchema>

export const personasQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  // Búsqueda libre: nombre (full-text) o CUIL/DNI (ILIKE) — ver personas.service.ts
  search: z.string().trim().min(1).optional(),
  // z.coerce.boolean() NO sirve acá: "false" es un string no-vacío, coerciona
  // a `true` igual. Se valida como enum de string y se convierte a mano.
  activo: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  hospitalId: z.string().trim().min(1).optional(),
  escalafonId: z.string().trim().min(1).optional(),
  // S25: código de registro puntual del escalafón (cascada escalafón→cod. registro).
  codigoRegistroId: z.string().trim().min(1).optional(),
  // S21: modalidad del cargo (POF/POU) — cascada escalafón→modalidad→puesto.
  modalidad: z.enum(['pof', 'pou', 'ambos']).optional(),
  // S20-7: puesto/especialidad filtran por FK real al catálogo.
  puestoCargoId: z.string().trim().min(1).optional(),
  especialidadPuestoId: z.string().trim().min(1).optional(),
  idSial: z.string().trim().min(1).optional(),
  // Solo jefes: personas con una ocupación vigente de jefatura. Mismo patrón
  // enum→boolean que `activo` (z.coerce.boolean no sirve para 'false').
  soloJefes: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  // Solo personas activas con un cargo vigente ocupado (ej. candidatos a
  // jurado CEETPS). Mismo patrón enum→boolean que `activo`.
  conCargoVigente: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
})

export type PersonasQuery = z.infer<typeof personasQuerySchema>
