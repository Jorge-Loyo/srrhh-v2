import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { registrarRutasEtapa1 } from '../dim-concursos-comun/etapa1.routes.js'
import {
  dimConcursosCeetpsQuerySchema,
  dimPatchConcursoCeetpsSchema,
  dimSuspenderConcursoCeetpsSchema,
  dimDeclararDesiertoCeetpsSchema,
  dimDesignarCeetpsSchema,
  dimMiembroJuradoCeetpsSchema,
  dimInscriptoCeetpsSchema,
  dimInscriptoCeePatchSchema,
} from './dim-concursos-ceetps.schema.js'
import {
  listDimConcursosCeetpsService,
  patchDimConcursoCeetpsService,
  suspenderDimConcursoCeetpsService,
  declararDesiertoDimCeetpsService,
  designarDimConcursoCeetpsService,
} from './dim-concursos-ceetps.service.js'
import {
  listDimInscriptosCeetpsService,
  createDimInscriptoCeetpsService,
  updateDimInscriptoCeetpsService,
  deleteDimInscriptoCeetpsService,
  cerrarInscripcionDimCeetpsService,
  reabrirInscripcionDimCeetpsService,
  confirmarOrdenMeritoDimCeetpsService,
  revertirOrdenMeritoDimCeetpsService,
  listDimJuradoCeetpsService,
  addDimMiembroJuradoCeetpsService,
  deleteDimMiembroJuradoCeetpsService,
} from './dim-inscriptos-jurado-ceetps.service.js'

const WRITE = { modulo: 'dim-concursos-ceetps', accion: 'editar' }

export async function dimConcursosCeetpsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // GET / — listado paginado
  app.get('/', async (req, reply) => {
    const query = dimConcursosCeetpsQuerySchema.parse(req.query)
    return reply.send(await listDimConcursosCeetpsService(query))
  })

  // Etapa 1 sobre dim_*: GET /catalogos, GET /:id, POST /:id/etapa1/evaluar, PUT /:id/etapa1, GET /:id/documentos
  registrarRutasEtapa1(app, 'ceetps')

  // PATCH /:id
  app.patch<{ Params: { id: string } }>(
    '/:id',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const usuarioId = (req as any).user?.id as string | undefined
      if (!usuarioId) throw AppError.unauthorized('Sesion requerida')
      const body = dimPatchConcursoCeetpsSchema.parse(req.body)
      return reply.send({ data: await patchDimConcursoCeetpsService(req.params.id, body, usuarioId) })
    },
  )

  // POST /:id/suspender
  app.post<{ Params: { id: string } }>(
    '/:id/suspender',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimSuspenderConcursoCeetpsSchema.parse(req.body ?? {})
      return reply.send({ data: await suspenderDimConcursoCeetpsService(req.params.id, body) })
    },
  )

  // POST /:id/declarar-desierto
  app.post<{ Params: { id: string } }>(
    '/:id/declarar-desierto',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimDeclararDesiertoCeetpsSchema.parse(req.body)
      return reply.send({ data: await declararDesiertoDimCeetpsService(req.params.id, body, (req as any).user.id) })
    },
  )

  // POST /:id/designar
  app.post<{ Params: { id: string } }>(
    '/:id/designar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimDesignarCeetpsSchema.parse(req.body)
      return reply.send({ data: await designarDimConcursoCeetpsService(req.params.id, body) })
    },
  )

  // ── Jurado manual ──────────────────────────────────────────────────────────
  app.get<{ Params: { id: string } }>('/:id/jurado', async (req, reply) => {
    return reply.send({ data: await listDimJuradoCeetpsService(req.params.id) })
  })

  app.post<{ Params: { id: string } }>(
    '/:id/jurado',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimMiembroJuradoCeetpsSchema.parse(req.body)
      return reply.send({ data: await addDimMiembroJuradoCeetpsService(req.params.id, body) })
    },
  )

  app.delete<{ Params: { id: string; miembroId: string } }>(
    '/:id/jurado/:miembroId',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await deleteDimMiembroJuradoCeetpsService(req.params.id, req.params.miembroId) })
    },
  )

  // ── Inscriptos ─────────────────────────────────────────────────────────────
  app.get<{ Params: { id: string } }>('/:id/inscriptos', async (req, reply) => {
    return reply.send({ data: await listDimInscriptosCeetpsService(req.params.id) })
  })

  app.post<{ Params: { id: string } }>(
    '/:id/inscriptos',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimInscriptoCeetpsSchema.parse(req.body)
      return reply.send({ data: await createDimInscriptoCeetpsService(req.params.id, body) })
    },
  )

  app.patch<{ Params: { id: string; inscriptoId: string } }>(
    '/:id/inscriptos/:inscriptoId',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimInscriptoCeePatchSchema.parse(req.body)
      return reply.send({ data: await updateDimInscriptoCeetpsService(req.params.id, req.params.inscriptoId, body) })
    },
  )

  app.delete<{ Params: { id: string; inscriptoId: string } }>(
    '/:id/inscriptos/:inscriptoId',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await deleteDimInscriptoCeetpsService(req.params.id, req.params.inscriptoId) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/inscripciones/cerrar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = (req.body ?? {}) as { fechaInscDesde?: string; fechaInscHasta?: string }
      return reply.send({ data: await cerrarInscripcionDimCeetpsService(req.params.id, body) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/inscripciones/reabrir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await reabrirInscripcionDimCeetpsService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/orden-merito/confirmar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await confirmarOrdenMeritoDimCeetpsService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/orden-merito/revertir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await revertirOrdenMeritoDimCeetpsService(req.params.id) })
    },
  )
}
