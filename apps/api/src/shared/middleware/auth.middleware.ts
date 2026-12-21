import type { FastifyReply, FastifyRequest } from 'fastify'
import { AppError } from '../errors/AppError.js'
import { esTokenDeRefresh } from '../../modules/auth/auth.refresh.js'

export async function authenticate(request: FastifyRequest, _reply: FastifyReply) {
  try {
    await request.jwtVerify()
  } catch {
    throw AppError.unauthorized()
  }
  // El token de renovación (cookie) no es un token de acceso: solo sirve en /auth/refresh.
  if (esTokenDeRefresh(request.user)) throw AppError.unauthorized()
}
