import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { cargarResolucionSchema, guardarModificacionSchema } from './pou-norma.schema.js'
import { cargarResolucionService } from './pou-norma.aplicar.js'
import {
  anularVersionService, getVersionService, guardarModificacionService, listVersionesService,
  normaVigenteService, previsualizarModificacionService,
} from './pou-norma.service.js'

const VER = { modulo: 'pou', accion: 'ver' }
const EDITAR = { modulo: 'pou', accion: 'editar_norma' }
const idParams = z.object({ id: z.string().uuid() })

export async function pouNormaRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/vigente', { preHandler: requirePermiso(VER) }, async (_request, reply) => {
    return reply.send({ data: await normaVigenteService() })
  })

  app.get('/versiones', { preHandler: requirePermiso(VER) }, async (_request, reply) => {
    return reply.send({ data: await listVersionesService() })
  })

  app.get('/versiones/:id', { preHandler: requirePermiso(VER) }, async (request, reply) => {
    const { id } = idParams.parse(request.params)
    return reply.send({ data: await getVersionService(id) })
  })

  app.post('/modificaciones/previsualizar', { preHandler: requirePermiso(EDITAR) }, async (request, reply) => {
    const body = guardarModificacionSchema.parse(request.body)
    return reply.send({ data: await previsualizarModificacionService(body) })
  })

  app.post('/modificaciones', { preHandler: requirePermiso(EDITAR) }, async (request, reply) => {
    const body = guardarModificacionSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    return reply.status(201).send({ data: await guardarModificacionService(body, user?.id) })
  })

  // Carga la resolución: aplica las acciones sobre los cargos y deja la versión vigente.
  app.post('/versiones/:id/resolucion', { preHandler: requirePermiso(EDITAR) }, async (request, reply) => {
    const { id } = idParams.parse(request.params)
    const body = cargarResolucionSchema.parse(request.body)
    const user = request.user as { id: string }
    return reply.send({ data: await cargarResolucionService(id, body, user.id) })
  })

  app.post('/versiones/:id/anular', { preHandler: requirePermiso(EDITAR) }, async (request, reply) => {
    const { id } = idParams.parse(request.params)
    await anularVersionService(id)
    return reply.send({ data: { ok: true } })
  })
}
