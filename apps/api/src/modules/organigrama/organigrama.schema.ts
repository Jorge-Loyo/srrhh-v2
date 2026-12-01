import { z } from 'zod'

// Igual que la app vieja: se pide por sigla de hospital (2-10 alfanumérico) o
// por sección administrativa (un enum chico, no por hospital). Nunca los dos
// a la vez ni ninguno.
export const SECCIONES = ['nivel-central', 'atencion-primaria'] as const
export type Seccion = (typeof SECCIONES)[number]

// Variantes de universo_totalizador aceptadas por cada sección. Se usa `in`
// (case-insensitive) en organigrama.service.ts, así que una sección puede
// matchear más de una etiqueta equivalente. Atención Primaria convive hoy como
// 'APS' (110 nodos históricos) y 'ATENCION PRIMARIA' (nodos nuevos inferidos);
// se aceptan ambas para no dejar afuera ninguna rama.
export const SECCION_UNIVERSOS: Record<Seccion, string[]> = {
  'nivel-central': ['Nivel Central'],
  'atencion-primaria': ['APS', 'ATENCION PRIMARIA'],
}

export const organigramaQuerySchema = z
  .object({
    sigla: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{2,10}$/, 'Formato de sigla inválido (esperado: 2-10 caracteres alfanuméricos)')
      .transform((s) => s.toUpperCase())
      .optional(),
    seccion: z.enum(SECCIONES).optional(),
  })
  .refine((v) => !!v.sigla !== !!v.seccion, {
    message: 'Se requiere sigla o seccion (uno solo de los dos)',
  })

export type OrganigramaQuery = z.infer<typeof organigramaQuerySchema>

// G-J3: alta/modificación puntual de un nodo de la estructura (dim_organigrama).
// El árbol completo sigue cargándose por carga semanal "arbol" / upload.
const codigo = z.string().trim().min(1).max(20)

export const crearNodoOrganigramaSchema = z.object({
  codigoReparticion: codigo,
  padreCodigo: codigo,
  tipo: z.string().trim().min(1).max(50),
  descRep: z.string().trim().min(1).max(200),
  // Si no vienen, se heredan del nodo padre.
  sigla: z.string().trim().min(1).max(20).optional(),
  universoTotalizador: z.string().trim().min(1).max(100).optional(),
  regimenEmpleo: z.string().trim().min(1).max(200).optional(),
})

export const modificarNodoOrganigramaSchema = z
  .object({
    descRep: z.string().trim().min(1).max(200).optional(),
    tipo: z.string().trim().min(1).max(50).optional(),
    padreCodigo: codigo.optional(),
    universoTotalizador: z.string().trim().min(1).max(100).optional(),
    regimenEmpleo: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Se requiere al menos un campo a modificar' })

export const nodoParamsSchema = z.object({ codigoReparticion: codigo })

export type CrearNodoOrganigramaBody = z.infer<typeof crearNodoOrganigramaSchema>
export type ModificarNodoOrganigramaBody = z.infer<typeof modificarNodoOrganigramaSchema>
