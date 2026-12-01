import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { declararTransferenciaSchema, transferenciasQuerySchema } from './transferencias.schema.js'
import {
  declararTransferenciaService,
  listTransferenciasService,
  confirmarTransferenciaService,
  eliminarTransferenciaService,
} from './transferencias.service.js'

const idParams = z.object({ id: z.string().uuid() })

export async function transferenciasRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/', { preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'ver' }) }, async (request, reply) => {
    const query = transferenciasQuerySchema.parse(request.query)
    return reply.send({ data: await listTransferenciasService(query) })
  })

  app.post('/', { preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }) }, async (request, reply) => {
    const body = declararTransferenciaSchema.parse(request.body)
    const usuarioId = (request.user as { id?: string } | undefined)?.id
    return reply.code(201).send({ data: await declararTransferenciaService(body, usuarioId) })
  })

  app.post('/:id/confirmar', { preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }) }, async (request, reply) => {
    const { id } = idParams.parse(request.params)
    const usuarioId = (request.user as { id?: string } | undefined)?.id
    return reply.send({ data: await confirmarTransferenciaService(id, usuarioId) })
  })

  app.delete('/:id', { preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }) }, async (request, reply) => {
    const { id } = idParams.parse(request.params)
    await eliminarTransferenciaService(id)
    return reply.code(204).send()
  })
}
