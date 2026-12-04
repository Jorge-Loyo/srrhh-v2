import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { gestionesConcursoQuerySchema, gestionIdParamsSchema } from './dim-gestiones-concurso.schema.js'
import {
  listGestionesConcursoService,
  getGestionDocumentosService,
  getGestionDocumentoSolicitudService,
} from './dim-gestiones-concurso.service.js'

const PERM = { modulo: 'cargos', accion: 'tab:cobertura-vacantes' }

export async function dimGestionesConcursoRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // GET / --- historial paginado de gestiones que iniciaron un concurso
  app.get('/', { preHandler: requirePermiso(PERM) }, async (request, reply) => {
    const query = gestionesConcursoQuerySchema.parse(request.query)
    return reply.send(await listGestionesConcursoService(query))
  })

  // GET /:id/documentos --- datos para armar los PDF de gestión/autorización (no ampliación)
  app.get('/:id/documentos', { preHandler: requirePermiso(PERM) }, async (request, reply) => {
    const { id } = gestionIdParamsSchema.parse(request.params)
    return reply.send({ data: await getGestionDocumentosService(id) })
  })

  // GET /:id/documento-solicitud --- PDF de la solicitud de alta (solo ampliación)
  app.get('/:id/documento-solicitud', { preHandler: requirePermiso(PERM) }, async (request, reply) => {
    const { id } = gestionIdParamsSchema.parse(request.params)
    const { buffer, filename } = await getGestionDocumentoSolicitudService(id)
    reply.header('Content-Type', 'application/pdf')
    reply.header('Content-Disposition', `attachment; filename="${filename}"`)
    return reply.send(buffer)
  })
}
