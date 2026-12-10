import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { asignarDimConcursoSchema, gestionEfectorSchema, crearTareaDimSchema } from './dim-kanban.schema.js'
import {
  getKanbanDimSgrasvService,
  getKanbanDimPropioService,
  asignarDimConcursoService,
  getMisEfectoresService,
  asignarEfectorService,
  quitarEfectorService,
  crearTareaDimService,
} from './dim-kanban.service.js'

const PERM_VER     = { modulo: 'dim_kanban', accion: 'ver' }
const PERM_GESTIONAR = { modulo: 'dim_kanban', accion: 'gestionar' }

export async function dimKanbanRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // GET /kanban-sgrasv — vista completa para sgrasv (todos los supervisores)
  app.get('/kanban-sgrasv', { preHandler: requirePermiso(PERM_VER) }, async (request, reply) => {
    const user = request.user as { rolSlug: string }
    return reply.send({ data: await getKanbanDimSgrasvService(user.rolSlug) })
  })

  // GET /kanban-propio — vista del supervisor: solo sus concursos
  // Sin permiso extra: cada usuario ve solo lo suyo (los supervisores lo ven en Tareas).
  app.get('/kanban-propio', async (request, reply) => {
    const user = request.user as { id: string }
    return reply.send({ data: await getKanbanDimPropioService(user.id) })
  })

  // POST /asignar — asignar concurso dim a usuario
  app.post('/asignar', { preHandler: requirePermiso(PERM_GESTIONAR) }, async (request, reply) => {
    const user = request.user as { id: string; rolSlug: string }
    const body = asignarDimConcursoSchema.parse(request.body)
    const data = await asignarDimConcursoService(body, user.id, user.rolSlug)
    return reply.send({ data })
  })

  // GET /mis-efectores — efectores dim asignados al usuario logueado
  app.get('/mis-efectores', async (request, reply) => {
    const user = request.user as { id: string }
    return reply.send({ data: await getMisEfectoresService(user.id) })
  })

  // POST /efectores — asignar efector a un usuario (sgrasv/admin)
  app.post('/efectores', { preHandler: requirePermiso(PERM_GESTIONAR) }, async (request, reply) => {
    const user = request.user as { rolSlug: string }
    const body = gestionEfectorSchema.parse(request.body)
    const data = await asignarEfectorService(body, user.rolSlug)
    return reply.code(201).send({ data })
  })

  // DELETE /efectores — quitar efector de un usuario (sgrasv/admin)
  app.delete('/efectores', { preHandler: requirePermiso(PERM_GESTIONAR) }, async (request, reply) => {
    const user = request.user as { rolSlug: string }
    const body = gestionEfectorSchema.parse(request.body)
    await quitarEfectorService(body, user.rolSlug)
    return reply.code(204).send()
  })

  // POST /tareas — crear tarea dim para un usuario destinatario
  app.post('/tareas', { preHandler: requirePermiso(PERM_GESTIONAR) }, async (request, reply) => {
    const user = request.user as { id: string }
    const body = crearTareaDimSchema.parse(request.body)
    const data = await crearTareaDimService(body, user.id)
    return reply.code(201).send({ data })
  })
}
