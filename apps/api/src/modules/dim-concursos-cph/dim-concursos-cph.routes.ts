import type { FastifyInstance } from 'fastify'
import multipart from '@fastify/multipart'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { registrarRutasEtapa1 } from '../dim-concursos-comun/etapa1.routes.js'
import {
  dimConcursosCphQuerySchema,
  dimPatchConcursoCphSchema,
  dimSuspenderConcursoCphSchema,
  dimDeclararDesiertoSchema,
  dimDesignarCphSchema,
  dimAsignarDesignadoCphSchema,
  dimGenerarSorteoJuradoSchema,
  dimReutilizarJuradoSchema,
  dimDesignarDesdeOmSchema,
  dimInscriptoSchema,
  dimInscriptoPatchSchema,
  dimPublicarInscripcionSchema,
  dimPublicarExamenSchema,
} from '../../dominio/concursos/dim-concursos-cph.schema.js'
import {
  listDimConcursosCphService,
  patchDimConcursoCphService,
  suspenderDimConcursoCphService,
  declararDesiertoDimCphService,
  designarDimConcursoCphService,
  asignarDesignadoDimCphService,
} from './dim-concursos-cph.service.js'
import {
  listDimInscriptosCphService,
  createDimInscriptoCphService,
  updateDimInscriptoCphService,
  deleteDimInscriptoCphService,
  cerrarInscripcionDimCphService,
  reabrirInscripcionDimCphService,
  publicarExamenDimCphService,
  despublicarExamenDimCphService,
  importarDimInscriptosCphService,
  confirmarPresentadosDimCphService,
  revertirPresentadosDimCphService,
  confirmarOrdenMeritoDimCphService,
  revertirOrdenMeritoDimCphService,
} from './dim-inscriptos-cph.service.js'
import {
  getDimJuradoVigenteService,
  generarDimSorteoJuradoService,
  confirmarDimSorteoService,
  revertirConfirmacionDimSorteoService,
  cancelarDimSorteoService,
  reutilizarDimJuradoService,
  listDimJuradosVigentesService,
} from './dim-sorteoJurado.service.js'
import { getDimDesignacionEstadoService, getDimPersonaDesignadaService } from './dim-designacion.service.js'
import { listDimOmDisponiblesService, listDimOrdenesMeritoVigentesService, designarDimDesdeOmService } from './dim-omSalto.service.js'

// Mismo permiso real que el wizard viejo (concursos-cph.routes.ts): 'dim-concursos-cph/editar' no existe en la tabla permisos.
const WRITE = { modulo: 'concursos-cph', accion: 'editar' }
// Etapa 2 (autorización / jurado / salto por OM): igual que PERMISO_ETAPA_2 del legacy.
const PERMISO_ETAPA_2 = { modulo: 'concursos-cph', accion: 'tab:autorizacion-jurado' }

export async function dimConcursosCphRoutes(app: FastifyInstance) {
  await app.register(multipart, { limits: { fileSize: 20 * 1024 * 1024 } })
  app.addHook('preHandler', authenticate)

  // GET / — listado paginado
  app.get('/', async (req, reply) => {
    const query = dimConcursosCphQuerySchema.parse(req.query)
    return reply.send(await listDimConcursosCphService(query, { soloEtapa1Superada: true }))
  })

  // GET /jurados-vigentes — actas confirmadas reutilizables (declarada antes de GET /:id de etapa 1)
  app.get('/jurados-vigentes', async (_req, reply) => {
    return reply.send({ data: await listDimJuradosVigentesService() })
  })
  // GET /ordenes-merito-vigentes (declarada antes de GET /:id de etapa 1)
  app.get('/ordenes-merito-vigentes', async (_req, reply) => {
    return reply.send({ data: await listDimOrdenesMeritoVigentesService() })
  })
  // Etapa 1 sobre dim_*: GET /catalogos, GET /:id, POST /:id/etapa1/evaluar, PUT /:id/etapa1, GET /:id/documentos
  registrarRutasEtapa1(app, 'cph')

  // PATCH /:id
  app.patch<{ Params: { id: string } }>(
    '/:id',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const usuarioId = (req as any).user?.id as string | undefined
      if (!usuarioId) throw AppError.unauthorized('Sesion requerida')
      const body = dimPatchConcursoCphSchema.parse(req.body)
      return reply.send({ data: await patchDimConcursoCphService(req.params.id, body, usuarioId) })
    },
  )

  // POST /:id/suspender
  app.post<{ Params: { id: string } }>(
    '/:id/suspender',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimSuspenderConcursoCphSchema.parse(req.body ?? {})
      return reply.send({ data: await suspenderDimConcursoCphService(req.params.id, body) })
    },
  )

  // POST /:id/declarar-desierto
  app.post<{ Params: { id: string } }>(
    '/:id/declarar-desierto',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimDeclararDesiertoSchema.parse(req.body)
      return reply.send({ data: await declararDesiertoDimCphService(req.params.id, body, (req as any).user.id) })
    },
  )

  // POST /:id/designar
  app.post<{ Params: { id: string } }>(
    '/:id/designar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimDesignarCphSchema.parse(req.body)
      return reply.send({ data: await designarDimConcursoCphService(req.params.id, body) })
    },
  )

  // POST /:id/asignar-designado
  app.post<{ Params: { id: string } }>(
    '/:id/asignar-designado',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimAsignarDesignadoCphSchema.parse(req.body)
      return reply.send({ data: await asignarDesignadoDimCphService(req.params.id, body) })
    },
  )

  // GET /:id/designacion-estado — validación contra el padrón (marca validado una sola vez)
  app.get<{ Params: { id: string } }>('/:id/designacion-estado', async (req, reply) => {
    return reply.send({ data: await getDimDesignacionEstadoService(req.params.id) })
  })
  // GET /:id/persona-designada — persona / cargo SIAL / OM
  app.get<{ Params: { id: string } }>('/:id/persona-designada', async (req, reply) => {
    return reply.send({ data: await getDimPersonaDesignadaService(req.params.id) })
  })
  // ── Jurado ────────────────────────────────────────────────────────────────
  app.get<{ Params: { id: string } }>('/:id/jurado', async (req, reply) => {
    return reply.send({ data: await getDimJuradoVigenteService(req.params.id) })
  })

  app.post<{ Params: { id: string } }>(
    '/:id/generar-sorteo',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimGenerarSorteoJuradoSchema.parse(req.body)
      return reply.send({ data: await generarDimSorteoJuradoService(req.params.id, body, (req as any).user?.id ?? null) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/jurado/confirmar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await confirmarDimSorteoService(req.params.id, (req as any).user?.id ?? null) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/jurado/revertir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await revertirConfirmacionDimSorteoService(req.params.id) })
    },
  )

  app.delete<{ Params: { id: string } }>(
    '/:id/jurado',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await cancelarDimSorteoService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/jurado/reutilizar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimReutilizarJuradoSchema.parse(req.body)
      return reply.send({ data: await reutilizarDimJuradoService(req.params.id, body.sorteoOrigenId, (req as any).user?.id ?? null) })
    },
  )
  // ── Salto por orden de mérito (Etapa 2) ───────────────────────────────────
  app.get<{ Params: { id: string } }>(
    '/:id/om-disponibles',
    { preHandler: requirePermiso(PERMISO_ETAPA_2) },
    async (req, reply) => {
      return reply.send({ data: await listDimOmDisponiblesService(req.params.id) })
    },
  )
  app.post<{ Params: { id: string } }>(
    '/:id/om/designar',
    { preHandler: requirePermiso(PERMISO_ETAPA_2) },
    async (req, reply) => {
      const body = dimDesignarDesdeOmSchema.parse(req.body)
      return reply.send({
        data: await designarDimDesdeOmService(req.params.id, body.integranteId, body.motivo, (req as any).user?.id ?? null),
      })
    },
  )
  // ── Inscriptos ────────────────────────────────────────────────────────────
  app.get<{ Params: { id: string } }>('/:id/inscriptos', async (req, reply) => {
    return reply.send({ data: await listDimInscriptosCphService(req.params.id) })
  })

  app.post<{ Params: { id: string } }>(
    '/:id/inscriptos',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimInscriptoSchema.parse(req.body)
      return reply.send({ data: await createDimInscriptoCphService(req.params.id, body) })
    },
  )

  app.patch<{ Params: { id: string; inscriptoId: string } }>(
    '/:id/inscriptos/:inscriptoId',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimInscriptoPatchSchema.parse(req.body)
      return reply.send({ data: await updateDimInscriptoCphService(req.params.id, req.params.inscriptoId, body) })
    },
  )

  app.delete<{ Params: { id: string; inscriptoId: string } }>(
    '/:id/inscriptos/:inscriptoId',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await deleteDimInscriptoCphService(req.params.id, req.params.inscriptoId) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/inscripciones/cerrar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimPublicarInscripcionSchema.parse(req.body ?? {})
      return reply.send({ data: await cerrarInscripcionDimCphService(req.params.id, body) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/inscripciones/reabrir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await reabrirInscripcionDimCphService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/examen/publicar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const body = dimPublicarExamenSchema.parse(req.body ?? {})
      return reply.send({ data: await publicarExamenDimCphService(req.params.id, body.fechaExamen) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/examen/despublicar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await despublicarExamenDimCphService(req.params.id) })
    },
  )
  // POST /:id/inscriptos/importar — multipart con un .xlsx/.xls/.csv
  app.post<{ Params: { id: string } }>(
    '/:id/inscriptos/importar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      const file = await req.file()
      if (!file) throw AppError.badRequest('Adjuntá un archivo Excel o CSV')
      const buffer = await file.toBuffer()
      return reply.send({ data: await importarDimInscriptosCphService(req.params.id, buffer) })
    },
  )
  app.post<{ Params: { id: string } }>(
    '/:id/presentados/confirmar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await confirmarPresentadosDimCphService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/presentados/revertir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await revertirPresentadosDimCphService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/orden-merito/confirmar',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await confirmarOrdenMeritoDimCphService(req.params.id) })
    },
  )

  app.post<{ Params: { id: string } }>(
    '/:id/orden-merito/revertir',
    { preHandler: requirePermiso(WRITE) },
    async (req, reply) => {
      return reply.send({ data: await revertirOrdenMeritoDimCphService(req.params.id) })
    },
  )
}
