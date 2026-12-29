import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import {
  createSolicitudAltaSchema,
  createSolicitudesAltaBatchSchema,
  solicitudesAltaQuerySchema,
  grupoPdfQuerySchema,
  validarSolicitudAltaSchema,
  crearDocumentoAltaSchema,
  actualizarDocumentoAltaSchema,
} from './solicitudes-alta.schema.js'
import {
  actualizarDocumentoService, borrarDocumentoService, crearDocumentoService, documentosExpedienteService,
} from './solicitudes-alta.documentos.js'
import {
  createSolicitudAltaService,
  createSolicitudesAltaBatchService,
  listSolicitudesAltaService,
  getSolicitudAltaService,
  validarSolicitudAltaService,
} from './solicitudes-alta.service.js'
import { generarPdfGrupoSolicitudesAltaService } from '../../dominio/solicitudes/pdf.js'

const docIdParams = z.object({ docId: z.string().uuid() })

export async function solicitudesAltaRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // POST / --- crear solicitud de alta (genera autorizacion pendiente para director)
  app.post('/', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const user = request.user as { id: string }
    const body = createSolicitudAltaSchema.parse(request.body)
    const data = await createSolicitudAltaService(body, user.id)
    return reply.status(201).send({ data })
  })

  // POST /batch --- crear un LOTE de solicitudes de alta en UNA sola transacción
  // (los "Cargos pendientes" se envían a aprobación juntos; evita N requests que
  // compiten por el pool y se pasan del timeout de 5 s contra Neon).
  app.post('/batch', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const user = request.user as { id: string }
    const body = createSolicitudesAltaBatchSchema.parse(request.body)
    const data = await createSolicitudesAltaBatchService(body, user.id)
    return reply.status(201).send({ data })
  })

  // GET / --- listado paginado
  app.get('/', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'ver' }),
  }, async (request, reply) => {
    const query = solicitudesAltaQuerySchema.parse(request.query)
    const result = await listSolicitudesAltaService(query)
    return reply.send(result)
  })

  // GET /grupo/pdf?expediente=... --- PDF del grupo de cargos (unificado por
  // expediente). On-demand del dato actual: lo usa el modal de confirmación al
  // enviar a aprobación y también la vista de Cargos Históricos. Declarado ANTES
  // de GET /:id para que la ruta param no capture "/grupo/pdf".
  app.get('/grupo/pdf', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'ver' }),
  }, async (request, reply) => {
    const { expediente } = grupoPdfQuerySchema.parse(request.query)
    const { buffer, filename } = await generarPdfGrupoSolicitudesAltaService(expediente)
    reply.header('Content-Type', 'application/pdf')
    reply.header('Content-Disposition', `attachment; filename="${filename}"`)
    return reply.send(buffer)
  })

  // Documentos (Informe GEDO) del expediente: se puede dividir en varios. Declarados ANTES de GET /:id.
  app.get('/grupo/documentos', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'ver' }),
  }, async (request, reply) => {
    const { expediente } = grupoPdfQuerySchema.parse(request.query)
    return reply.send({ data: await documentosExpedienteService(expediente) })
  })

  app.post('/grupo/documentos', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const user = request.user as { id: string }
    const body = crearDocumentoAltaSchema.parse(request.body)
    return reply.status(201).send({ data: await crearDocumentoService(body.expediente, body.items, user.id) })
  })

  app.put('/grupo/documentos/:docId', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const user = request.user as { id: string }
    const { docId } = docIdParams.parse(request.params)
    const body = actualizarDocumentoAltaSchema.parse(request.body)
    return reply.send({ data: await actualizarDocumentoService(docId, body, user.id) })
  })

  app.delete('/grupo/documentos/:docId', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const { docId } = docIdParams.parse(request.params)
    await borrarDocumentoService(docId)
    return reply.send({ data: { ok: true } })
  })

  // PATCH /:id/validar --- aprobar directamente con doc respaldatorio
  // Declarado ANTES de GET /:id para que la ruta param no capture "/xxx/validar".
  app.patch('/:id/validar', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'crear' }),
  }, async (request, reply) => {
    const user = request.user as { id: string }
    const { id } = request.params as { id: string }
    const body = validarSolicitudAltaSchema.parse(request.body)
    const data = await validarSolicitudAltaService(id, body.docRespaldatoria, user.id)
    return reply.send({ data })
  })

  // GET /:id --- detalle
  app.get('/:id', {
    preHandler: requirePermiso({ modulo: 'solicitudes-alta', accion: 'ver' }),
  }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const data = await getSolicitudAltaService(id)
    return reply.send({ data })
  })
}
