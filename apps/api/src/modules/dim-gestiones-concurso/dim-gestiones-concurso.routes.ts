import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { gestionesConcursoQuerySchema, gestionIdParamsSchema, documentoEditadoParamsSchema, documentoEditadoBodySchema } from '../../dominio/gestiones/dim-gestiones.schema.js'
import { listGestionesConcursoService, getGestionDocumentosService, getGestionDocumentoSolicitudService, concursoDeGestion } from './dim-gestiones-concurso.service.js'
import { guardarDocumentoEditadoService, borrarDocumentoEditadoService } from '../../dominio/gestiones/documentos.js'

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
  // PUT /:id/documentos/:documento --- guarda la versión editada del PDF de validación / autorización
  app.put('/:id/documentos/:documento', { preHandler: requirePermiso(PERM) }, async (request, reply) => {
    const { id, documento } = documentoEditadoParamsSchema.parse(request.params)
    const { contenido } = documentoEditadoBodySchema.parse(request.body)
    const user = (request as unknown as { user?: { id?: string } }).user
    if (!user?.id) throw AppError.unauthorized('Sesion requerida')
    return reply.send({ data: await guardarDocumentoEditadoService(await concursoDeGestion(id), documento, contenido, user.id) })
  })
  // DELETE /:id/documentos/:documento --- vuelve al documento generado con los datos del concurso
  app.delete('/:id/documentos/:documento', { preHandler: requirePermiso(PERM) }, async (request, reply) => {
    const { id, documento } = documentoEditadoParamsSchema.parse(request.params)
    return reply.send({ data: await borrarDocumentoEditadoService(await concursoDeGestion(id), documento) })
  })
}
