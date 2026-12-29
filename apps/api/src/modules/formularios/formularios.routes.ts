import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import {
  archivoRespuestaService, enviarRespuestaService, formularioPublicoService,
  linkFormularioService, listRespuestasService,
} from './formularios.service.js'
import { enviarRespuestaSchema } from './formularios.schema.js'

const slugParams = z.object({ slug: z.string().trim().min(1).max(80) })
const tokenQuery = z.object({ t: z.string().trim().min(1).max(100) })
const VER = { modulo: 'actualizadores', accion: 'ver' }

/** Rutas públicas: se entra con el link (slug + token), sin login. */
async function publicas(app: FastifyInstance) {
  app.get('/:slug', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { slug } = slugParams.parse(request.params)
    const { t } = tokenQuery.parse(request.query)
    return reply.send({ data: await formularioPublicoService(slug, t) })
  })
  app.post('/:slug', {
    bodyLimit: 16 * 1024 * 1024,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const { slug } = slugParams.parse(request.params)
    const { t } = tokenQuery.parse(request.query)
    const body = enviarRespuestaSchema.parse(request.body)
    return reply.status(201).send({ data: await enviarRespuestaService(slug, t, body, request.ip) })
  })
}

/** Rutas internas: ver el link y las respuestas. */
async function internas(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  app.get('/:slug/link', { preHandler: requirePermiso(VER) }, async (request, reply) => {
    const { slug } = slugParams.parse(request.params)
    return reply.send({ data: await linkFormularioService(slug) })
  })
  app.get('/:slug/respuestas', { preHandler: requirePermiso(VER) }, async (request, reply) => {
    const { slug } = slugParams.parse(request.params)
    return reply.send({ data: await listRespuestasService(slug) })
  })
  app.get('/respuestas/:id/archivo', { preHandler: requirePermiso(VER) }, async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const a = await archivoRespuestaService(id)
    return reply
      .header('Content-Type', a.tipo || 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`)
      .send(a.datos)
  })
}

export async function formulariosRoutes(app: FastifyInstance) {
  await app.register(publicas, { prefix: '/publico' })
  await app.register(internas)
}
