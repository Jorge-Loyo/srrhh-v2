import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { registrarRetencionSchema, titularCesaSchema, renovarPeriodoSchema } from './retenciones.schema.js'
import {
  listValidacionRetencionesDimService,
  listRetenidosDimService,
  registrarRetencionService,
  getCadenaRetencionService,
  getCargoConRemplazanteService,
  titularCesaService,
  listValidacionRetencionesService,
  listRetenidosService,
  listVencimientosService,
  renovarPeriodoService,
} from './retenciones.service.js'

const WRITE_PERMISO = { modulo: 'retenciones', accion: 'crear' }
const READ_PERMISO = { modulo: 'retenciones', accion: 'ver' }

export async function retencionesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // POST / — S18-4: registrar retención + generar cargo R/TTR
  app.post(
    '/',
    { preHandler: requirePermiso(WRITE_PERMISO) },
    async (request, reply) => {
      const body = registrarRetencionSchema.parse(request.body)
      const data = await registrarRetencionService(body)
      return reply.send({ data })
    }
  )

  // GET /validacion — personas con 2+ cargos activos sin retención/comisión formalizada
  // B-16: por defecto se calcula desde el padrón real (dim_*); ?fuente=legacy usa las tablas viejas (comparación).
  app.get('/validacion', { preHandler: requirePermiso(READ_PERMISO) }, async (request, reply) => {
    const legacy = (request.query as { fuente?: string }).fuente === 'legacy'
    const data = legacy ? await listValidacionRetencionesService() : await listValidacionRetencionesDimService()
    return reply.send({ data })
  })

  // GET /retenidos — cargos ya retenidos (situacionRevista = 'retencion de cargo')
  app.get('/retenidos', { preHandler: requirePermiso(READ_PERMISO) }, async (request, reply) => {
    const legacy = (request.query as { fuente?: string }).fuente === 'legacy'
    const data = legacy ? await listRetenidosService() : await listRetenidosDimService()
    return reply.send({ data })
  })

  // GET /vencimientos — S19-9: cargos TTR con período por vencer (para SGRASV)
  app.get('/vencimientos', { preHandler: requirePermiso(READ_PERMISO) }, async (_request, reply) => {
    const data = await listVencimientosService()
    return reply.send({ data })
  })

  // GET /cadena/:codigoCargo — S18-4: cadena completa desde el base
  app.get<{ Params: { codigoCargo: string } }>(
    '/cadena/:codigoCargo',
    { preHandler: requirePermiso(READ_PERMISO) },
    async (request, reply) => {
      const data = await getCadenaRetencionService(request.params.codigoCargo)
      return reply.send({ data })
    }
  )

  // GET /cargo/:codigoCargo — S18-4: detalle del cargo + su remplazante directo
  app.get<{ Params: { codigoCargo: string } }>(
    '/cargo/:codigoCargo',
    { preHandler: requirePermiso(READ_PERMISO) },
    async (request, reply) => {
      const data = await getCargoConRemplazanteService(request.params.codigoCargo)
      return reply.send({ data })
    }
  )

  // POST /titular-cesa — S18-9: ocupante del R hereda el cargo titular
  app.post(
    '/titular-cesa',
    { preHandler: requirePermiso(WRITE_PERMISO) },
    async (request, reply) => {
      const body = titularCesaSchema.parse(request.body)
      const data = await titularCesaService(body)
      return reply.send({ data })
    }
  )

  // PATCH /:codigoCargo/renovar — S19-5: renovar el período de un cargo TTR
  app.patch<{ Params: { codigoCargo: string } }>(
    '/:codigoCargo/renovar',
    { preHandler: requirePermiso(WRITE_PERMISO) },
    async (request, reply) => {
      const body = renovarPeriodoSchema.parse(request.body)
      const data = await renovarPeriodoService(request.params.codigoCargo, body)
      return reply.send({ data })
    }
  )
}
