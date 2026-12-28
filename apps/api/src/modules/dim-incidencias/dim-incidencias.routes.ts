import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { prisma } from '../../shared/prisma.js'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import {
  dimIncidenciasQuerySchema,
  iniciarConcursoBodySchema,
  descartarBodySchema,
  dimConcursosQuerySchema,
  paginadoQuerySchema,
  bajasSinConcursoQuerySchema,
  bloqueadosQuerySchema,
  retencionesQuerySchema,
  vencimientosQuerySchema,
  alertaVencimientoBodySchema,
  crearCargoBajaBodySchema,
  bajasNoVigenteBodySchema,
  dimCargosQuerySchema,
  borradorAltaPorBajaBodySchema,
  altaPorBajaBodySchema,
} from './dim-incidencias.schema.js'
import {
  listDimIncidenciasService,
  iniciarConcursoService,
  descartarIncidenciaService,
  getDimIncidenciaContextoService,
  getAnalisisCargaService,
  listDimConcursosService,
  listDimConcursosCatalogosService,
  getDimConcursoService,
  getDesaparicionSinBajaService,
  getCamposCambiadosService,
  getBloqueadosService,
  getRetencionesService,
  getPuestosSinCargoService,
  asignarPuestoAConcursoService,
  getBajasSinConcursoService,
  bajasANoVigenteService,
  previewCargoDeBajaService,
  crearCargoDeBajaService,
  guardarBorradorDimService,
  altaPorBajaService,
  listDimCargosService,
} from './dim-incidencias.service.js'
import {
  getVencimientosService,
  listAlertasVencimientoService,
  crearAlertaVencimientoService,
  actualizarAlertaVencimientoService,
  eliminarAlertaVencimientoService,
} from './vencimientos.service.js'

/**
 * Selector de cargos del wizard de /cargos/alta: además de dim_incidencias:ver, lo puede usar quien crea
 * solicitudes de alta, pero solo con universo=pou|estructura. Sin universo sigue pidiendo dim_incidencias:ver.
 */
// Las pestañas de Gestión de Cargos usan estos endpoints sin dar acceso a Incidencias MSGC:
// alcanza con el permiso de la pestaña (o el de dim_incidencias, como antes).
const PERMISO_TAB_COBERTURA = { modulo: 'cargos', accion: 'tab:cobertura-vacantes' }
const PERMISO_TAB_CONCURSO  = { modulo: 'cargos', accion: 'tab:concurso' }
// La lista de concursos dim la usan Gestión de Concursos (/cargos/concurso) y las páginas /concursos/cph y /concursos/ceetps.
export const requirePermisoConcursos = requirePermiso([
  { modulo: 'dim_incidencias', accion: 'ver' }, PERMISO_TAB_CONCURSO,
  { modulo: 'concursos-cph', accion: 'ver' }, { modulo: 'concursos-ceetps', accion: 'ver' },
])
export const requirePermisoGestionAltaPorBaja = requirePermiso([{ modulo: 'dim_incidencias', accion: 'gestionar' }, PERMISO_TAB_COBERTURA])

export function requirePermisoListadoCargos(request: FastifyRequest, reply: FastifyReply) {
  const universo = (request.query as { universo?: string } | undefined)?.universo
  const permisos = [{ modulo: 'dim_incidencias', accion: 'ver' }]
  if (universo === 'pou' || universo === 'estructura') permisos.push({ modulo: 'solicitudes-alta', accion: 'crear' })
  // Sin universo: buscador del asistente de Alta por Baja (pestaña Cobertura de vacantes).
  else permisos.push(PERMISO_TAB_COBERTURA)
  return requirePermiso(permisos)(request, reply)
}

export async function dimIncidenciasRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── Incidencias ────────────────────────────────────────────────────────────

  app.get(
    '/',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = dimIncidenciasQuerySchema.parse(request.query)
      return reply.send(await listDimIncidenciasService(query))
    },
  )

  app.get(
    '/analisis',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const { sesionId } = request.query as { sesionId?: string }
      return reply.send({ data: await getAnalisisCargaService(sesionId) })
    },
  )

  app.get(
    '/:id/contexto',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      if (!id?.trim()) throw AppError.badRequest('id requerido')
      return reply.send({ data: await getDimIncidenciaContextoService(id) })
    },
  )

  app.post(
    '/:id/iniciar-concurso',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      if (!id?.trim()) throw AppError.badRequest('id requerido')
      const body = iniciarConcursoBodySchema.parse(request.body)
      const usuarioId = (request.user as any)?.id as string | undefined
      const concurso = await iniciarConcursoService(id, usuarioId, body.observaciones)
      return reply.code(201).send({ data: concurso })
    },
  )

  app.post(
    '/:id/descartar',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      if (!id?.trim()) throw AppError.badRequest('id requerido')
      const body = descartarBodySchema.parse(request.body)
      const inc = await descartarIncidenciaService(id, body.motivo)
      return reply.send({ data: inc })
    },
  )

  // ── Concursos ──────────────────────────────────────────────────────────────

  // Efectores asignados al usuario (para el botón "Mis efectores" de la bandeja).
  app.get('/mis-efectores', async (request, reply) => {
    const usuarioId = (request.user as { id?: string } | undefined)?.id
    const filas = usuarioId ? await prisma.dimUsuarioEfector.findMany({ where: { usuarioId }, select: { efector: true }, orderBy: { efector: 'asc' } }) : []
    return reply.send({ data: filas.map((f) => f.efector) })
  })
  app.get(
    '/concursos',
    { preHandler: requirePermisoConcursos },
    async (request, reply) => {
      const query = dimConcursosQuerySchema.parse(request.query)
      return reply.send(await listDimConcursosService(query, (request.user as { id?: string } | undefined)?.id))
    },
  )

  app.get(
    '/concursos/catalogos',
    { preHandler: requirePermisoConcursos },
    async (_request, reply) => reply.send({ data: await listDimConcursosCatalogosService() }),
  )
  app.get(
    '/concursos/:id',
    { preHandler: requirePermisoConcursos },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      if (!id?.trim()) throw AppError.badRequest('id requerido')
      return reply.send({ data: await getDimConcursoService(id) })
    },
  )

  // ── B-17: Alta por Baja con concurso (dim_cargos / dim_concurso) ────────────
  app.get(
    '/cargos',
    { preHandler: requirePermisoListadoCargos },
    async (request, reply) => {
      const query = dimCargosQuerySchema.parse(request.query)
      return reply.send(await listDimCargosService(query))
    },
  )
  app.post(
    '/alta-por-baja',
    { preHandler: requirePermisoGestionAltaPorBaja },
    async (request, reply) => {
      const body = altaPorBajaBodySchema.parse(request.body)
      return reply.code(201).send({ data: await altaPorBajaService(body, (request.user as { id: string }).id) })
    },
  )
  // Borrador: crea (sin id) o actualiza (con id) un dim_concurso en estado 'borrador'
  app.put(
    '/alta-por-baja/borrador',
    { preHandler: requirePermisoGestionAltaPorBaja },
    async (request, reply) => {
      const { id } = (request.query as { id?: string })
      const body = borradorAltaPorBajaBodySchema.parse(request.body)
      return reply.send({ data: await guardarBorradorDimService(body, id) })
    },
  )
  // ── I-J3: Desaparición del padrón sin baja SIAL ─────────────────────────────

  app.get(
    '/analisis/desaparicion-sin-baja',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = paginadoQuerySchema.parse(request.query)
      return reply.send({ data: await getDesaparicionSinBajaService(query) })
    },
  )

  // ── I-J4: Cambios en campos del padrón ───────────────────────────────────

  app.get(
    '/analisis/campos-cambiados',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = paginadoQuerySchema.parse(request.query)
      return reply.send({ data: await getCamposCambiadosService(query) })
    },
  )

  // ── Puestos del padrón vigente sin cargo en dim_cargos ──────────────────
  app.get(
    '/analisis/puestos-sin-cargo',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = paginadoQuerySchema.parse(request.query)
      return reply.send({ data: await getPuestosSinCargoService(query) })
    },
  )
  // Puesto nuevo → cargo del concurso sugerido (el designado ya está en el padrón).
  app.post(
    '/analisis/puestos-sin-cargo/:idSialRol/asignar',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { idSialRol } = request.params as { idSialRol: string }
      const { concursoId } = (request.body ?? {}) as { concursoId?: string }
      if (!concursoId || !/^[0-9a-f-]{36}$/i.test(concursoId)) throw AppError.badRequest('concursoId requerido')
      return reply.send({ data: await asignarPuestoAConcursoService(idSialRol, concursoId) })
    },
  )
  // ── Bajas sin concurso (con cargo / sin cargo) ─────────────────────────
  app.get(
    '/analisis/bajas-sin-concurso',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = bajasSinConcursoQuerySchema.parse(request.query)
      return reply.send({ data: await getBajasSinConcursoService(query) })
    },
  )
  // Acción de la pestaña: el cargo de la baja (En validación / vacante, sin concurso) pasa a No vigente.
  app.post(
    '/bajas/no-vigente',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const body = bajasNoVigenteBodySchema.parse(request.body)
      return reply.send({ data: await bajasANoVigenteService(body.ids) })
    },
  )
  // Baja sin cargo: vista previa y creación del cargo (para usarlo en un alta por baja).
  app.get(
    '/bajas/:id/crear-cargo',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      return reply.send({ data: await previewCargoDeBajaService(id) })
    },
  )
  app.post(
    '/bajas/:id/crear-cargo',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const body = crearCargoBajaBodySchema.parse(request.body ?? {})
      return reply.code(201).send({ data: await crearCargoDeBajaService(id, body.especialidadId ?? null) })
    },
  )
  // ── I-J5: Bloqueados ─────────────────────────────────────────────────────

  app.get(
    '/analisis/bloqueados',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = bloqueadosQuerySchema.parse(request.query)
      return reply.send({ data: await getBloqueadosService(query) })
    },
  )
  // ── Vencimientos de conducción y estructura + alertas por rol ────────────
  app.get(
    '/analisis/vencimientos',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = vencimientosQuerySchema.parse(request.query)
      return reply.send({ data: await getVencimientosService(query) })
    },
  )
  app.get(
    '/alertas-vencimiento',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (_request, reply) => reply.send({ data: await listAlertasVencimientoService() }),
  )
  app.post(
    '/alertas-vencimiento',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const body = alertaVencimientoBodySchema.parse(request.body)
      return reply.code(201).send({ data: await crearAlertaVencimientoService(body, (request.user as { id: string }).id) })
    },
  )
  app.patch(
    '/alertas-vencimiento/:id',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const body = alertaVencimientoBodySchema.partial().parse(request.body)
      return reply.send({ data: await actualizarAlertaVencimientoService(id, body) })
    },
  )
  app.delete(
    '/alertas-vencimiento/:id',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'gestionar' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      return reply.send({ data: await eliminarAlertaVencimientoService(id) })
    },
  )
  // ── Retenciones: titular → destino y suplentes ───────────────────────────
  app.get(
    '/analisis/retenciones',
    { preHandler: requirePermiso({ modulo: 'dim_incidencias', accion: 'ver' }) },
    async (request, reply) => {
      const query = retencionesQuerySchema.parse(request.query)
      return reply.send({ data: await getRetencionesService(query) })
    },
  )
}
