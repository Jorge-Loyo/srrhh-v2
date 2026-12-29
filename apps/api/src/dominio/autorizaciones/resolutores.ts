import pino from 'pino'
import { Prisma } from '@prisma/client'
import { AppError } from '../../shared/errors/AppError.js'
import { esAdmin } from '../../shared/esAdmin.js'

export const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

// ─── Gobernanza admin ────────────────────────────────────────────────────────
// El rol `admin` (slug fijo, protegido — ver roles.service.ts) tiene control
// total del flujo: puede resolver CUALQUIER autorización pendiente, sin importar
// a qué rol esté dirigida (resolverPorRolSlug). El resto de los roles solo
// resuelve lo suyo. Mantiene el mismo criterio de bypass que requirePermiso.

// ─── Helper: resolver dinámicamente el slug del rol que resuelve ─────────────
// En vez de hardcodear el slug (que en producción lleva hash, p.ej.
// 'sgrasv_5ac494e'), se resuelve el rol que tiene asignado un permiso concreto
// vía role_permisos → permisos. Única fuente de verdad: la matriz de permisos.

export type ResultadoSlugOk = { ok: true; slug: string }

export type ResultadoSlugFallo = { ok: false; motivo: 'ninguno' | 'ambiguo'; slugs: string[] }

export type ResultadoSlug = ResultadoSlugOk | ResultadoSlugFallo

// Función pura (testeable sin Prisma): aplica la regla de cardinalidad.
// NO ordena; en el caso ambiguo preserva el orden de entrada (el orden
// determinista lo garantiza el orderBy de la query en resolverSlugPorPermiso).
export function elegirSlugResolutor(roles: { slug: string }[]): ResultadoSlug {
  if (roles.length === 0) return { ok: false, motivo: 'ninguno', slugs: [] }
  if (roles.length > 1) return { ok: false, motivo: 'ambiguo', slugs: roles.map((r) => r.slug) }
  return { ok: true, slug: roles[0]!.slug }
}

// Acceso a datos: busca los roles activos que tienen el permiso (modulo, accion)
// con el client transaccional tx, decide con elegirSlugResolutor, y traduce el
// fallo a un AppError.conflict (409) + logger.warn con contexto (el error
// handler NO loguea AppError, así que se loguea acá explícitamente).
export async function resolverSlugPorPermiso(
  tx: Prisma.TransactionClient,
  modulo: string,
  accion: string,
): Promise<string> {
  const roles = await tx.role.findMany({
    where: {
      activo: true,
      permisos: { some: { permiso: { modulo, accion } } },
    },
    select: { slug: true },
    orderBy: { slug: 'asc' },
  })

  const r = elegirSlugResolutor(roles)

  if (!r.ok) {
    // Con `strict: false` (tsconfig del repo) TS no estrecha uniones discriminadas
    // por el booleano `ok`; se referencia la variante de fallo explícitamente.
    const fallo = r as ResultadoSlugFallo
    if (fallo.motivo === 'ninguno') {
      logger.warn({ modulo, accion }, 'resolverSlugPorPermiso: ningún rol con el permiso')
      throw AppError.conflict(
        `No hay un rol configurado para resolver esta autorización ` +
          `(permiso ${modulo}.${accion}). Revisá la matriz de permisos.`,
      )
    }

    // Los slugs (nombres internos de roles, con hash) quedan SOLO en el log del
    // servidor; el 409 al cliente NO los expone.
    logger.warn(
      { modulo, accion, slugs: fallo.slugs },
      'resolverSlugPorPermiso: más de un rol con el permiso',
    )
    throw AppError.conflict(
      `Hay más de un rol con permiso ${modulo}.${accion}; no se puede determinar el ` +
        `resolutor de forma unívoca. Dejá el permiso en un solo rol. ` +
        `(Revisá los logs del servidor para ver los roles en conflicto.)`,
    )
  }

  return (r as ResultadoSlugOk).slug
}

// ─── Paso 2b: permiso de SGRASV y auto-aprobación ────────────────────────────
// Misma regla que requirePermiso: admin siempre; el resto, por role_permisos.
export async function usuarioPuedeResolverSgrasv(
  tx: Prisma.TransactionClient,
  usuarioId: string,
): Promise<boolean> {
  const u = await tx.usuario.findUnique({
    where:  { id: usuarioId },
    select: { role: { select: { id: true, slug: true } } },
  })
  if (!u?.role) return false
  if (esAdmin(u.role.slug)) return true
  const fila = await tx.rolePermiso.findFirst({
    where: { roleId: u.role.id, permiso: { modulo: 'autorizaciones', accion: 'resolver_sgrasv' } },
  })
  return !!fila
}

