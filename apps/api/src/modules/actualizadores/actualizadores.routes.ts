import type { FastifyInstance } from 'fastify'
import multipart from '@fastify/multipart'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import {
  listSesionesQuerySchema, itemsQuerySchema, discrepanciasQuerySchema, sesionParamsSchema, propuestasQuerySchema, propuestaParamsSchema,
} from './actualizadores.schema.js'
import {
  crearSesionConcursos, generarPreview, listarSesiones, getSesion, listarItems, descartarSesion, confirmarSesion,
  listarPropuestas, resolverPropuesta, aceptarTodasPropuestas,
} from './actualizadores.service.js'
import { cargarMapeoCargo, informeDiscrepancias } from './mapeo-cargo.service.js'
import { cargosRoutes } from './cargos/cargos.routes.js'

const VER = { modulo: 'actualizadores', accion: 'ver' }
const SUBIR = { modulo: 'actualizadores', accion: 'subir' }

export async function actualizadoresRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024, files: 3 } })

  /** POST /concursos/upload: campos de archivo 'cph' y 'ceetps' (ambos obligatorios). */
  app.post('/concursos/upload', { preHandler: requirePermiso(SUBIR) }, async (request, reply) => {
    const recibidos = new Map<string, { buffer: Buffer; filename: string }>()
    for await (const part of request.parts()) {
      if (part.type === 'file' && (part.fieldname === 'cph' || part.fieldname === 'ceetps')) {
        recibidos.set(part.fieldname, { buffer: await part.toBuffer(), filename: part.filename })
      } else if (part.type === 'file') {
        await part.toBuffer() // descarta campos de archivo desconocidos
      }
    }
    const cph = recibidos.get('cph')
    const ceetps = recibidos.get('ceetps')
    if (!cph || !ceetps) throw AppError.badRequest('Se requieren los dos archivos: "cph" y "ceetps"')

    const usuarioId = (request as any).user?.id as string | undefined
    const { sesionId } = await crearSesionConcursos({ cph, ceetps, usuarioId })
    setImmediate(() => { void generarPreview(sesionId) })
    return reply.status(202).send({ sesionId })
  })

  await app.register(cargosRoutes)
  app.get('/sesiones', { preHandler: requirePermiso(VER) }, async (request) => {
    return listarSesiones(listSesionesQuerySchema.parse(request.query))
  })

  app.get('/sesiones/:id', { preHandler: requirePermiso(VER) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return getSesion(id)
  })

  app.get('/sesiones/:id/items', { preHandler: requirePermiso(VER) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return listarItems(id, itemsQuerySchema.parse(request.query))
  })

  app.get('/sesiones/:id/propuestas', { preHandler: requirePermiso(VER) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return listarPropuestas(id, propuestasQuerySchema.parse(request.query))
  })
  app.post('/sesiones/:id/propuestas/aceptar-todas', { preHandler: requirePermiso(SUBIR) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return aceptarTodasPropuestas(id)
  })
  app.post('/sesiones/:id/propuestas/:propuestaId/aceptar', { preHandler: requirePermiso(SUBIR) }, async (request) => {
    const { id, propuestaId } = propuestaParamsSchema.parse(request.params)
    return resolverPropuesta(id, propuestaId, 'aceptar')
  })
  app.post('/sesiones/:id/propuestas/:propuestaId/rechazar', { preHandler: requirePermiso(SUBIR) }, async (request) => {
    const { id, propuestaId } = propuestaParamsSchema.parse(request.params)
    return resolverPropuesta(id, propuestaId, 'rechazar')
  })
  app.post('/sesiones/:id/confirmar', { preHandler: requirePermiso(SUBIR) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return confirmarSesion(id, (request as any).user?.id as string | undefined)
  })

  app.delete('/sesiones/:id', { preHandler: requirePermiso(SUBIR) }, async (request, reply) => {
    const { id } = sesionParamsSchema.parse(request.params)
    await descartarSesion(id)
    return reply.status(204).send()
  })

  /** POST /mapeo-cargo: carga el 'Mapeo de Cargos - MSGC.xlsx' (reemplaza dim_mapeo_cargo). */
  app.post('/mapeo-cargo', { preHandler: requirePermiso(SUBIR) }, async (request) => {
    let buffer: Buffer | null = null
    for await (const part of request.parts()) {
      if (part.type === 'file' && !buffer) buffer = await part.toBuffer()
    }
    if (!buffer) throw AppError.badRequest('Se requiere el archivo de mapeo')
    return cargarMapeoCargo(buffer)
  })

  app.get('/mapeo-cargo/discrepancias', { preHandler: requirePermiso(VER) }, async (request) => {
    return informeDiscrepancias(discrepanciasQuerySchema.parse(request.query))
  })
}
