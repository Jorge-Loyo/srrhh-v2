import type { FastifyInstance } from 'fastify'
import { requirePermiso } from '../../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { sesionParamsSchema } from '../actualizadores.schema.js'
import { exportCargosQuerySchema, itemsCargosQuerySchema, listarCargosQuerySchema } from './cargos.schema.js'
import {
  crearSesionCargos, descartarSesionCargos, exportarItemsCsv, generarReporteCargos, getSesionCargos,
  listarItemsCargos, listarSesionesCargos,
} from './cargos.service.js'

const VER = { modulo: 'actualizadores', accion: 'ver' }
const SUBIR = { modulo: 'actualizadores', accion: 'subir' }

/** Verificación de cargos (solo lectura). Hereda authenticate y multipart de actualizadoresRoutes. */
export async function cargosRoutes(app: FastifyInstance) {
  /** POST /cargos/upload: campo 'archivo' (.xlsx). */
  app.post('/cargos/upload', { preHandler: requirePermiso(SUBIR) }, async (request, reply) => {
    let recibido: { buffer: Buffer; filename: string } | null = null
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer()
        if (part.fieldname === 'archivo' && !recibido) recibido = { buffer, filename: part.filename }
      }
    }
    if (!recibido) throw AppError.badRequest('Se requiere el archivo "archivo" (.xlsx)')
    if (!/\.xlsx$/i.test(recibido.filename)) throw AppError.badRequest('El archivo debe ser .xlsx')
    const usuarioId = (request as any).user?.id as string | undefined
    const { sesionId } = await crearSesionCargos({ buffer: recibido.buffer, filename: recibido.filename, usuarioId })
    const buffer = recibido.buffer
    setImmediate(() => { void generarReporteCargos(sesionId, buffer) })
    return reply.status(202).send({ sesionId })
  })

  app.get('/cargos/sesiones', { preHandler: requirePermiso(VER) }, async (request) => {
    return listarSesionesCargos(listarCargosQuerySchema.parse(request.query))
  })

  app.get('/cargos/sesiones/:id', { preHandler: requirePermiso(VER) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return getSesionCargos(id)
  })

  app.get('/cargos/sesiones/:id/items', { preHandler: requirePermiso(VER) }, async (request) => {
    const { id } = sesionParamsSchema.parse(request.params)
    return listarItemsCargos(id, itemsCargosQuerySchema.parse(request.query))
  })

  app.get('/cargos/sesiones/:id/export', { preHandler: requirePermiso(VER) }, async (request, reply) => {
    const { id } = sesionParamsSchema.parse(request.params)
    const csv = await exportarItemsCsv(id, exportCargosQuerySchema.parse(request.query))
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="verificacion-cargos-${id.slice(0, 8)}.csv"`)
      .send(csv)
  })

  app.delete('/cargos/sesiones/:id', { preHandler: requirePermiso(SUBIR) }, async (request, reply) => {
    const { id } = sesionParamsSchema.parse(request.params)
    await descartarSesionCargos(id)
    return reply.status(204).send()
  })
}
