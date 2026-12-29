// Quién edita la etapa 1 (caratulación): solo SGRASV y sus roles hijos (Supervisión de Concursos), más el admin
// (decisión de Jorge, 12/2026). El rol SGRASV se resuelve por el permiso autorizaciones.resolver_sgrasv.
import type { FastifyReply, FastifyRequest } from 'fastify'
import { esAdmin } from '../../shared/esAdmin.js'
import { AppError } from '../../shared/errors/AppError.js'
import { slugsDestinatariosSgrasv } from '../../dominio/notificaciones/notificarSgrasv.js'

let cache: { slugs: Set<string>; at: number } | null = null
async function rolesEditoresEtapa1(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.slugs
  cache = { slugs: new Set(await slugsDestinatariosSgrasv()), at: Date.now() }
  return cache.slugs
}

export function rolDeRequest(req: FastifyRequest): string | null {
  const u = (req as unknown as { user?: { rolSlug?: string; roleSlug?: string } }).user
  return u?.roleSlug ?? u?.rolSlug ?? null
}

export async function puedeEditarEtapa1(rolSlug: string | null | undefined): Promise<boolean> {
  if (!rolSlug) return false
  if (esAdmin(rolSlug)) return true
  return (await rolesEditoresEtapa1()).has(rolSlug)
}

/** preHandler: corta con 403 si el rol no es SGRASV ni un rol hijo suyo. */
export async function exigirEditorEtapa1(req: FastifyRequest, _reply: FastifyReply) {
  if (!(await puedeEditarEtapa1(rolDeRequest(req)))) {
    throw AppError.forbidden('Solo SGRASV y Supervisión de Concursos pueden editar la etapa 1')
  }
}
