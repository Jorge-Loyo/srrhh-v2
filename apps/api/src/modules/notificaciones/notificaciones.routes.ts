import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { notificacionesQuerySchema } from './notificaciones.schema.js'
import {
  listNotificacionesService,
  countNoLeidasService,
  countNoLeidasPorTipoService,
  marcarLeidaService,
  marcarTodasLeidasService,
  materializarAlertasEstancamiento,
  obtenerDetalleService,
} from './notificaciones.service.js'
import { materializarAlertasVencimientoPuestos } from '../dim-incidencias/vencimientos.service.js'

// Las alertas de vencimiento por rol se materializan a lo sumo cada 10 minutos (el badge consulta seguido).
let ultimaMaterializacion = 0
async function materializarVencimientos() {
  if (Date.now() - ultimaMaterializacion < 10 * 60_000) return
  ultimaMaterializacion = Date.now()
  await materializarAlertasVencimientoPuestos().catch(() => { ultimaMaterializacion = 0 })
}

export async function notificacionesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // GET / — listado paginado de notificaciones del rol del usuario
  // S10-5: materializa alertas de estancamiento on-demand antes de listar
  app.get('/', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    const query = notificacionesQuerySchema.parse(request.query)
    await materializarAlertasEstancamiento()
    await materializarVencimientos()
    const result = await listNotificacionesService(user.rolSlug, query, user.id)
    return reply.send(result)
  })

  // GET /no-leidas — contador para el badge del header
  app.get('/no-leidas', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    await materializarVencimientos()
    const count = await countNoLeidasService(user.rolSlug, user.id)
    return reply.send({ count })
  })

  // GET /no-leidas/por-tipo — no leídas por tipo (badges de las pestañas)
  app.get('/no-leidas/por-tipo', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    const data = await countNoLeidasPorTipoService(user.rolSlug, user.id)
    return reply.send({ data })
  })

  // PATCH /leer-todas — marcar todas las del rol como leídas
  // IMPORTANTE: debe registrarse ANTES de /:id/leer para que Fastify no
  // interprete "leer-todas" como un :id
  app.patch('/leer-todas', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    const result = await marcarTodasLeidasService(user.rolSlug, user.id)
    return reply.send(result)
  })

  // PATCH /:id/leer — marcar una notificación como leída
  app.patch('/:id/leer', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    const { id } = request.params as { id: string }
    const data = await marcarLeidaService(id, user.rolSlug, user.id)
    return reply.send({ data })
  })

  // GET /:id/detalle — resuelve el origen de la notificación para el modal
  // ("qué pasó" concretamente: cargos creados, concurso, baja, etc.)
  app.get('/:id/detalle', async (request, reply) => {
    const user = request.user as { rolSlug: string; id: string }
    const { id } = request.params as { id: string }
    const data = await obtenerDetalleService(id, user.rolSlug, user.id)
    return reply.send({ data })
  })
}
