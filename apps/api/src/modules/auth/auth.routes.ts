import type { FastifyInstance, FastifyReply } from 'fastify'
import { loginSchema } from './auth.schema.js'
import { loginService, refreshService } from './auth.service.js'
import { cookieRefreshOpts, esTokenDeRefresh, payloadRefresh, REFRESH_COOKIE } from '../../shared/auth/refresh.js'
import { AppError } from '../../shared/errors/AppError.js'

// Parsea "7d", "30d", "1h", etc. a segundos.
function parseDuration(s: string): number {
  const m = /^(\d+)([dhms])$/.exec(s)
  if (!m) return 7 * 86400
  const v = parseInt(m[1]!)
  return m[2] === 'd' ? v * 86400 : m[2] === 'h' ? v * 3600 : m[2] === 'm' ? v * 60 : v
}

export async function authRoutes(app: FastifyInstance) {
  const isProd = process.env.NODE_ENV === 'production'
  const refreshMaxAge = parseDuration(process.env.JWT_REFRESH_EXPIRES ?? '7d')

  // Entrega (o renueva) la cookie con el token de renovación. Cada uso la extiende: la sesión dura
  // JWT_REFRESH_EXPIRES desde la última vez que se usó.
  function setRefreshCookie(reply: FastifyReply, userId: string) {
    const token = app.jwt.sign(payloadRefresh(userId), { expiresIn: refreshMaxAge })
    reply.setCookie(REFRESH_COOKIE, token, cookieRefreshOpts(refreshMaxAge, isProd))
  }

  app.post('/login', async (request, reply) => {
    const body = loginSchema.parse(request.body)
    const result = await loginService(body, (payload: object) => app.jwt.sign(payload))
    setRefreshCookie(reply, result.user.id)
    return reply.send({ data: result })
  })

  // Renueva la sesión (al recargar la página o al vencer el token de acceso) con la cookie httpOnly.
  app.post('/refresh', async (request, reply) => {
    const token = request.cookies[REFRESH_COOKIE]
    if (!token) throw AppError.unauthorized('Sesión inválida')
    let payload: { id?: string }
    try {
      payload = app.jwt.verify<{ id?: string; tipo?: string }>(token)
    } catch {
      reply.clearCookie(REFRESH_COOKIE, cookieRefreshOpts(0, isProd))
      throw AppError.unauthorized('Sesión inválida')
    }
    if (!esTokenDeRefresh(payload) || !payload.id) throw AppError.unauthorized('Sesión inválida')
    const result = await refreshService(payload.id, (p: object) => app.jwt.sign(p))
    setRefreshCookie(reply, result.user.id)
    return reply.send({ data: result })
  })

  app.post('/logout', async (_request, reply) => {
    reply.clearCookie(REFRESH_COOKIE, cookieRefreshOpts(0, isProd))
    return reply.send({ data: { ok: true } })
  })
}
