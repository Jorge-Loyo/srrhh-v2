import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { corregirTipoSchema } from '../../dominio/concursos/corregirTipo.schema.js'
import { corregirTipoConcursoService } from './corregirTipo.service.js'

// POST /:id/corregir-tipo — Paso 5a: CPH -> CEETPS, solo quien autoriza (se valida en el service).
// Vive en el módulo concursos, pero se registra con el prefijo de concursos-cph (misma URL).
export async function corregirTipoCphRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.post<{ Params: { id: string } }>('/:id/corregir-tipo', async (request, reply) => {
    const usuarioId = (request as any).user?.id as string | undefined
    if (!usuarioId) throw AppError.unauthorized('Sesion requerida')
    const body = corregirTipoSchema.parse(request.body)
    const data = await corregirTipoConcursoService('cph', request.params.id, body, usuarioId)
    return reply.send({ data })
  })
}
