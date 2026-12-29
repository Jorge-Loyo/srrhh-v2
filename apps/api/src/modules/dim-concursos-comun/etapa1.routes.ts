import type { FastifyInstance } from 'fastify'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { etapa1BodySchema, suspenderConcursoBodySchema, ifAutorizacionBodySchema } from '../../dominio/concursos/etapa1.schema.js'
import { documentoEditadoParamsSchema, documentoEditadoBodySchema } from '../../dominio/gestiones/dim-gestiones.schema.js'
import type { TipoConcursoDim } from '../../dominio/concursos/etapa1.core.js'
import { exigirEditorEtapa1, puedeEditarEtapa1, rolDeRequest } from './editorEtapa1.js'
import {
  getConcursoDimDetalle,
  getCatalogosEtapa1,
  evaluarEtapa1Service,
  guardarEtapa1Service,
  suspenderConcursoService,
  guardarIfAutorizacionService,
} from '../../dominio/concursos/etapa1.service.js'
import { armarDocumentosDeConcurso, guardarDocumentoEditadoService, borrarDocumentoEditadoService } from '../../dominio/gestiones/documentos.js'

/**
 * Rutas de la etapa 1 del wizard sobre dim_* (mismas para CPH y CEETPS). Se registran en el plugin
 * de cada tipo, que ya tiene el hook `authenticate`. Permisos: los de concursos-cph / concursos-ceetps.
 */
export function registrarRutasEtapa1(app: FastifyInstance, tipo: TipoConcursoDim) {
  const modulo = tipo === 'cph' ? 'concursos-cph' : 'concursos-ceetps'
  // Ver el concurso: el permiso del módulo, la pestaña Concurso de Gestión de Cargos (supervisión) o la
  // de Cobertura de vacantes (quien carga el alta por baja sigue en el concurso que creó).
  const VER = { preHandler: requirePermiso([{ modulo, accion: 'ver' }, { modulo: 'cargos', accion: 'tab:concurso' }, { modulo: 'cargos', accion: 'tab:cobertura-vacantes' }]) }
  // Editar la etapa 1 es de Gestión de Cargos: alcanza con tener la pestaña Concurso (/cargos/concurso), que se
  // asigna por rol en /configuracion/permisos. CPH / CEETPS manejan las etapas posteriores con sus permisos.
  const EDITAR = { preHandler: requirePermiso([{ modulo: 'cargos', accion: 'tab:concurso' }, { modulo: 'cargos', accion: 'concurso:etapa1' }]) }
  // La etapa 1 (incluido el IF de autorización) la editan solo SGRASV y sus roles hijos (Supervisión de Concursos).
  const EDITAR_ETAPA1 = { preHandler: [EDITAR.preHandler, exigirEditorEtapa1] }

  app.get('/catalogos', VER, async (_req, reply) => reply.send({ data: await getCatalogosEtapa1() }))

  app.get<{ Params: { id: string } }>('/:id', VER, async (req, reply) => {
    const detalle = await getConcursoDimDetalle(tipo, req.params.id)
    return reply.send({ data: { ...detalle, puedeEditarEtapa1: await puedeEditarEtapa1(rolDeRequest(req)) } })
  })

  app.post<{ Params: { id: string } }>('/:id/etapa1/evaluar', EDITAR_ETAPA1, async (req, reply) => {
    const body = etapa1BodySchema.parse(req.body)
    const user = (req as unknown as { user?: { id?: string } }).user
    return reply.send({ data: await evaluarEtapa1Service(tipo, req.params.id, body, user?.id) })
  })

  app.put<{ Params: { id: string } }>('/:id/etapa1', EDITAR_ETAPA1, async (req, reply) => {
    const user = (req as unknown as { user?: { id?: string; rolSlug?: string; roleSlug?: string } }).user
    if (!user?.id) throw AppError.unauthorized('Sesion requerida')
    const body = etapa1BodySchema.parse(req.body)
    const r = await guardarEtapa1Service(tipo, req.params.id, body, { id: user.id, roleSlug: user.roleSlug ?? user.rolSlug ?? '' })
    return reply.send({ data: r })
  })

  // Después de la etapa 1 solo se edita el IF de autorización (mismos editores que la etapa 1).
  app.put<{ Params: { id: string } }>('/:id/etapa1/if-autorizacion', EDITAR_ETAPA1, async (req, reply) => {
    const user = (req as unknown as { user?: { id?: string } }).user
    if (!user?.id) throw AppError.unauthorized('Sesion requerida')
    const { ifAutorizacion } = ifAutorizacionBodySchema.parse(req.body)
    return reply.send({ data: await guardarIfAutorizacionService(tipo, req.params.id, ifAutorizacion, user.id) })
  })
  app.get<{ Params: { id: string } }>('/:id/documentos', VER, async (req, reply) => {
    const d = await getConcursoDimDetalle(tipo, req.params.id)
    return reply.send({ data: await armarDocumentosDeConcurso(d.id) })
  })
  // Versión editada de los PDF de validación / autorización: la puede guardar quien ve el concurso (gestión operativa).
  app.put<{ Params: { id: string; documento: string } }>('/:id/documentos/:documento', VER, async (req, reply) => {
    const { documento } = documentoEditadoParamsSchema.parse(req.params)
    const { contenido } = documentoEditadoBodySchema.parse(req.body)
    const user = (req as unknown as { user?: { id?: string } }).user
    if (!user?.id) throw AppError.unauthorized('Sesion requerida')
    const d = await getConcursoDimDetalle(tipo, req.params.id)
    return reply.send({ data: await guardarDocumentoEditadoService(d.id, documento, contenido, user.id) })
  })
  app.delete<{ Params: { id: string; documento: string } }>('/:id/documentos/:documento', VER, async (req, reply) => {
    const { documento } = documentoEditadoParamsSchema.parse(req.params)
    const d = await getConcursoDimDetalle(tipo, req.params.id)
    return reply.send({ data: await borrarDocumentoEditadoService(d.id, documento) })
  })
  // Suspender concurso (botón del wizard; distinto de /:id/suspender, que solo suspende): lo finaliza y pasa su cargo a No vigente (si el cargo no tiene ocupante).
  app.post<{ Params: { id: string } }>('/:id/suspender-y-cerrar', EDITAR, async (req, reply) => {
    const user = (req as unknown as { user?: { id?: string; username?: string } }).user
    if (!user?.id) throw AppError.unauthorized('Sesion requerida')
    const { motivo } = suspenderConcursoBodySchema.parse(req.body)
    return reply.send({ data: await suspenderConcursoService(tipo, req.params.id, motivo, { id: user.id, nombre: user.username }) })
  })
}
