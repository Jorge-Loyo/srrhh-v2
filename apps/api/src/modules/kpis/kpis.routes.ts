import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { cargosIndicadoresQuerySchema } from './cargos-indicadores.schema.js'
import { getCargosIndicadoresDimService } from './cargos-indicadores.dim.service.js'
import {
  kpisConcursosCphQuerySchema,
  kpisConcursosCeetpsQuerySchema,
  kpisDotacionQuerySchema,
  kpisConcursosQuerySchema,
  kpisAlertasQuerySchema,
  kpisDotacionHistoricaQuerySchema,
  kpisBajasQuerySchema,
  dotacionEvolucionQuerySchema,
  dotacionEvolucionOpcionesQuerySchema,
} from './kpis.schema.js'
import {
  getKpisConcursosCphService,
  getKpisConcursosCeetpsService,
  getKpisDotacionService,
  getKpisConcursosService,
  getKpisAlertasService,
  getKpisDotacionHistoricaService,
  getKpisBajasService,
  getDotacionEvolucionOpcionesService,
  getDotacionEvolucionService,
  exportDotacionEvolucionService,
} from './kpis.service.js'
import { getDistribucionCargosService } from './distribucion-cargos.service.js'

export async function kpisRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // GET /cargos-indicadores — indicadores de cargos (Reportes): mes actual vs anterior, solo lectura
  app.get(
    '/cargos-indicadores',
    { preHandler: requirePermiso({ modulo: 'reportes', accion: 'ver' }) },
    async (request, reply) => {
      const query = cargosIndicadoresQuerySchema.parse(request.query)
      const data = await getCargosIndicadoresDimService(query, request.log)
      return reply.send({ data })
    },
  )
  // GET /dotacion — S6-1
  app.get('/dotacion', async (request, reply) => {
    const query = kpisDotacionQuerySchema.parse(request.query)
    const data = await getKpisDotacionService(query)
    return reply.send({ data })
  })

  // GET /concursos — S6-3: vista consolidada CPH+CEETPS + tiempo promedio por etapa (CPH)
  app.get('/concursos', async (request, reply) => {
    const query = kpisConcursosQuerySchema.parse(request.query)
    const data = await getKpisConcursosService(query)
    return reply.send({ data })
  })

  // GET /concursos-cph — S4-11
  app.get('/concursos-cph', async (request, reply) => {
    const { hospitalId } = kpisConcursosCphQuerySchema.parse(request.query)
    const data = await getKpisConcursosCphService(hospitalId)
    return reply.send({ data })
  })

  // GET /alertas — S6-6: concursos vencidos + bajas sin concurso
  app.get('/alertas', async (request, reply) => {
    const query = kpisAlertasQuerySchema.parse(request.query)
    const data = await getKpisAlertasService(query)
    return reply.send({ data })
  })

  // GET /dotacion-historica — S6-5: evolución de PadronHistorico
  app.get('/dotacion-historica', async (request, reply) => {
    const query = kpisDotacionHistoricaQuerySchema.parse(request.query)
    const data = await getKpisDotacionHistoricaService(query)
    return reply.send({ data })
  })

  // GET /concursos-ceetps — S5-8
  app.get('/concursos-ceetps', async (request, reply) => {
    const query = kpisConcursosCeetpsQuerySchema.parse(request.query)
    const data = await getKpisConcursosCeetpsService(query)
    return reply.send({ data })
  })

  // GET /bajas — KPIs del último snapshot SIAL aprobado
  app.get('/bajas', async (request, reply) => {
    const query = kpisBajasQuerySchema.parse(request.query)
    const data = await getKpisBajasService(query)
    return reply.send({ data })
  })

  // GET /dotacion-evolucion/opciones — opciones facetadas (según filtros ya elegidos)
  app.get('/dotacion-evolucion/opciones', async (request, reply) => {
    const query = dotacionEvolucionOpcionesQuerySchema.parse(request.query)
    const data = await getDotacionEvolucionOpcionesService(query)
    return reply.send({ data })
  })

  // GET /dotacion-evolucion — serie mensual de stock (una línea agregada, filtros múltiples)
  app.get('/dotacion-evolucion', async (request, reply) => {
    const query = dotacionEvolucionQuerySchema.parse(request.query)
    const data = await getDotacionEvolucionService(query)
    return reply.send({ data })
  })

  // GET /distribucion-cargos — tabla de cargos por escalafón y sub_estado
  app.get(
    '/distribucion-cargos',
    { preHandler: requirePermiso({ modulo: 'reportes', accion: 'ver' }) },
    async (_request, reply) => {
      const data = await getDistribucionCargosService()
      return reply.send({ data })
    },
  )

  // GET /dotacion-evolucion/export — Excel con el detalle que respalda el gráfico
  app.get('/dotacion-evolucion/export', async (request, reply) => {
    const query = dotacionEvolucionQuerySchema.parse(request.query)
    const { buffer, mesFoto } = await exportDotacionEvolucionService(query)
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    reply.header('Content-Disposition', `attachment; filename="dotacion_${mesFoto}.xlsx"`)
    return reply.send(buffer)
  })
}
