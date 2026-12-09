import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { cargosQuerySchema, createCargoSchema, patchCargoSchema, altasQuerySchema, nuevosCargosQuerySchema, cargosExportQuerySchema } from './cargos.schema.js'
import { listCargosService, listPuestosCargosService, getCargoByIdService, createCargoService, listAltasService, exportCargosService } from './cargos.service.js'
import { listNuevosCargosService } from './nuevos-cargos.service.js'
import { catalogosCargosDimService, detalleCargoDimService, exportCargosDimService, resumenCargosDimService } from './cargos-dim.service.js'
import { listDimCargosService } from '../dim-incidencias/dim-incidencias.service.js'
import { dimCargosQuerySchema } from '../dim-incidencias/dim-incidencias.schema.js'

export async function cargosRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── Listado de cargos sobre dim_cargos (pestaña Ver cargos) ───────────────
  const VER_CARGOS = { preHandler: requirePermiso([{ modulo: 'cargos', accion: 'ver' }, { modulo: 'cargos', accion: 'tab:ver-cargos' }]) }
  app.get('/dim', VER_CARGOS, async (request, reply) => {
    const q = dimCargosQuerySchema.parse(request.query)
    return reply.send(await listDimCargosService({ ...q, universo: undefined }))
  })
  app.get('/dim/resumen', VER_CARGOS, async (request, reply) => {
    const q = request.query as { efector?: string; codigoRegistro?: string }
    return reply.send({ data: await resumenCargosDimService({ efector: q.efector || undefined, codigoRegistro: q.codigoRegistro || undefined }) })
  })
  app.get('/dim/catalogos', VER_CARGOS, async (_request, reply) => reply.send({ data: await catalogosCargosDimService() }))
  // Excel con todo el resultado del filtro actual (sin paginar).
  app.get('/dim/export', VER_CARGOS, async (request, reply) => {
    const { page: _p, limit: _l, ...q } = dimCargosQuerySchema.parse(request.query)
    const buffer = await exportCargosDimService(q)
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    reply.header('Content-Disposition', `attachment; filename="cargos_${new Date().toISOString().slice(0, 10)}.xlsx"`)
    return reply.send(buffer)
  })
  app.get<{ Params: { codigo: string } }>('/dim/:codigo', VER_CARGOS, async (request, reply) => {
    const d = await detalleCargoDimService(request.params.codigo)
    if (!d) throw AppError.notFound('Cargo no encontrado')
    return reply.send({ data: d })
  })

  // GET /puestos — catálogo PuestoCargo (con especialidades anidadas) por escalafón
  app.get('/puestos', async (request, reply) => {
    const { escalafonId } = request.query as { escalafonId?: string }
    const data = await listPuestosCargosService(escalafonId)
    return reply.send({ data })
  })

  // GET /altas — S7-4: historial persistente de altas manuales
  app.get('/altas', async (request, reply) => {
    const query = altasQuerySchema.parse(request.query)
    const result = await listAltasService(query)
    return reply.send(result)
  })

  // GET /nuevos — Paso 4 flujo concursos: vista "Nuevos cargos" (concursos de
  // cargo nuevo sin iniciar, agrupados por expediente del alta). Gateado
  // con el mismo permiso que la pestaña UI. Declarado ANTES de GET /:id para
  // que no lo capture la ruta param.
  app.get(
    '/nuevos',
    { preHandler: requirePermiso({ modulo: 'cargos', accion: 'tab:nuevos-cargos' }) },
    async (request, reply) => {
      const query = nuevosCargosQuerySchema.parse(request.query)
      const result = await listNuevosCargosService(query)
      return reply.send(result)
    },
  )

  // GET /export — export de /cargos: universo completo (solo excluye borrados
  // lógicos), SIN filtros de pantalla, con las 9 columnas ya resueltas.
  // Declarado ANTES de GET /:id para que no lo capture la ruta param.
  app.get('/export', async (request, reply) => {
    const query = cargosExportQuerySchema.parse(request.query)
    const result = await exportCargosService(query)
    return reply.send(result)
  })

  // GET / — S3-4 + S3-3: listado paginado con filtros
  app.get('/', async (request, reply) => {
    const query = cargosQuerySchema.parse(request.query)
    const result = await listCargosService(query)
    return reply.send(result)
  })

  // POST / — S5-10 + S7-2: Alta de Cargo manual
  app.post('/', { preHandler: requirePermiso({ modulo: 'cargos', accion: 'crear' }) }, async (request, reply) => {
    const body = createCargoSchema.parse(request.body)
    const data = await createCargoService(body, (request.user as { id?: string })?.id)
    return reply.status(201).send({ data })
  })

  // PATCH /:id — actualizar código SAME del cargo
  app.patch<{ Params: { id: string } }>('/:id', {
    preHandler: requirePermiso({ modulo: 'cargos', accion: 'crear' }),
  }, async (request, reply) => {
    const { id } = request.params
    const { codigoSame } = patchCargoSchema.parse(request.body)
    const cargo = await prisma.cargo.findUnique({ where: { id }, select: { id: true } })
    if (!cargo) throw AppError.notFound('Cargo no encontrado')
    const data = await prisma.cargo.update({
      where: { id },
      data: { idSial: codigoSame },
    })
    return reply.send({ data })
  })

  // GET /:id — S3-5: detalle con ocupación actual
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const cargo = await getCargoByIdService(request.params.id)
    return reply.send({ data: cargo })
  })
}
