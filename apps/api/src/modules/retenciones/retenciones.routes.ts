import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { registrarRetencionSchema, titularCesaSchema, renovarPeriodoSchema } from './retenciones.schema.js'
import {
  registrarRetencionService,
  getCadenaRetencionService,
  getCargoConRemplazanteService,
  titularCesaService,
  renovarPeriodoService,
} from './retenciones.service.js'

// La retención se registra desde Gestión de Cargos (Cobertura de vacantes / Baja de cargo); la cadena se consulta
// también desde el detalle del cargo. Ya no hay permisos propios de 'retenciones' (pantallas eliminadas, 14/12/2026).
const WRITE_PERMISO = [{ modulo: 'cargos', accion: 'tab:cobertura-vacantes' }, { modulo: 'cargos', accion: 'tab:baja-cargo' }]
const READ_PERMISO = [{ modulo: 'cargos', accion: 'ver' }, { modulo: 'cargos', accion: 'tab:ver-cargos' }, { modulo: 'cargos', accion: 'tab:cobertura-vacantes' }]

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
