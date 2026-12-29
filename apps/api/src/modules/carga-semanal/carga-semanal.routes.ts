import type { FastifyInstance } from 'fastify'
import multipart from '@fastify/multipart'
import { authenticate } from '../../shared/middleware/auth.middleware.js'
import { requirePermiso } from '../../shared/middleware/permisos.middleware.js'
import { AppError } from '../../shared/errors/AppError.js'
import { listSesionesQuerySchema, diffsQuerySchema, TIPOS_CON_PREVIEW } from './carga-semanal.schema.js'
import { detectarTipo, type TipoCarga } from '../../dominio/padron/detectarTipo.js'
import {
  calcularSha256,
  crearSesionMultiService,
  marcarSesionError,
  descartarSesionService,
  listSesionesService,
  getSesionService,
  listDiffsService,
  exportarPadronSesionService,
} from './carga-semanal.service.js'
import type { ResolucionesConfirmar } from './carga-semanal.service.js'
import { despacharPreview, despacharConfirmar } from './procesadores/index.js'
import { prisma } from '../../shared/prisma.js'
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// Directorio para persistir buffers entre hot-reloads
const BUFFER_DIR = join(tmpdir(), 'srrhh-carga-buffers')
try { mkdirSync(BUFFER_DIR, { recursive: true }) } catch { /* ignorar */ }

// Fallback en memoria por si el disco falla
const bufferMemoria = new Map<string, Buffer>()

function bufferKey(sesionId: string, tipo: TipoCarga): string {
  return `${sesionId}__${tipo}`
}

function bufferPath(sesionId: string, tipo: TipoCarga): string {
  return join(BUFFER_DIR, `${bufferKey(sesionId, tipo)}.xlsx`)
}

function guardarBuffer(sesionId: string, tipo: TipoCarga, buf: Buffer): void {
  bufferMemoria.set(bufferKey(sesionId, tipo), buf)
  try { writeFileSync(bufferPath(sesionId, tipo), buf) } catch { /* disco opcional */ }
}

function leerBuffers(sesionId: string, tipos: TipoCarga[]): Map<TipoCarga, Buffer> {
  const map = new Map<TipoCarga, Buffer>()
  for (const tipo of tipos) {
    const key = bufferKey(sesionId, tipo)
    if (bufferMemoria.has(key)) {
      map.set(tipo, bufferMemoria.get(key)!)
    } else {
      const p = bufferPath(sesionId, tipo)
      try {
        if (existsSync(p)) map.set(tipo, readFileSync(p))
      } catch { /* ignorar */ }
    }
  }
  return map
}

function limpiarBuffers(sesionId: string): void {
  for (const tipo of ['bajas_salud', 'cargos_salud', 'ocupacion_pou', 'arbol', 'pou_decreto'] as TipoCarga[]) {
    bufferMemoria.delete(bufferKey(sesionId, tipo))
    const p = bufferPath(sesionId, tipo)
    try { if (existsSync(p)) rmSync(p) } catch { /* ignorar */ }
  }
}

function extraerFechaDeNombre(filename: string): Date | null {
  const m = filename.match(/(\d{4})(\d{2})(\d{2})/)
  if (!m) return null
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}`)
  return isNaN(d.getTime()) ? null : d
}

export async function cargaSemanalRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024, files: 10 } })

  /**
   * POST /upload
   * Acepta 1 o más archivos Excel. Detecta el tipo de cada uno por nombre.
   * Crea una sola sesión, lanza todos los previews en paralelo.
   * Para tipos sin preview (arbol, ocupacion_pou, pou_decreto) procesa directo.
   */
  app.post(
    '/upload',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'subir' }) },
    async (request, reply) => {
      const archivosRecibidos: Array<{ buffer: Buffer; filename: string }> = []

      for await (const part of request.parts()) {
        if (part.type === 'file') {
          archivosRecibidos.push({ buffer: await part.toBuffer(), filename: part.filename })
        }
      }

      if (!archivosRecibidos.length) throw AppError.badRequest('Se requiere al menos un archivo')

      // Detectar tipo y validar cada archivo
      const archivosConTipo: Array<{ buffer: Buffer; filename: string; tipo: TipoCarga; sha256: string; fechaArchivo: Date | null }> = []
      const sinTipo: string[] = []

      for (const a of archivosRecibidos) {
        const tipo = detectarTipo(a.filename)
        if (!tipo) { sinTipo.push(a.filename); continue }
        archivosConTipo.push({
          ...a,
          tipo,
          sha256: calcularSha256(a.buffer),
          fechaArchivo: extraerFechaDeNombre(a.filename),
        })
      }

      if (sinTipo.length) {
        throw AppError.badRequest(
          `No se pudo detectar el tipo de: ${sinTipo.join(', ')}. ` +
          'El nombre debe contener: Cargos_salud, Bajas_salud, Arbol_Salud, Ocupacion_POU o POU_Decreto.',
        )
      }

      const usuarioId = (request as any).user?.id as string | undefined
      const tiposEnSesion = archivosConTipo.map((a) => a.tipo)

      const sesion = await crearSesionMultiService({
        archivos: archivosConTipo,
        usuarioId,
      })

      // Mapear tipo → archivoId (para pasarlo al procesador)
      const archivoIdPorTipo = new Map<TipoCarga, string>(
        sesion.archivos
          .map((a) => [detectarTipo(a.filename), a.id] as [TipoCarga | null, string])
          .filter((pair): pair is [TipoCarga, string] => pair[0] !== null)
      )

      // Persistir buffers en disco (sobrevive hot-reloads)
      for (const a of archivosConTipo) {
        if (TIPOS_CON_PREVIEW.has(a.tipo)) guardarBuffer(sesion.id, a.tipo, a.buffer)
      }

      const ORDEN: TipoCarga[] = ['bajas_salud', 'cargos_salud', 'ocupacion_pou', 'arbol', 'pou_decreto']
      const archivosOrdenados = [...archivosConTipo].sort(
        (a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo),
      )

      // Lanzar todos los previews en SERIE (evita saturar el pool de conexiones de Neon)
      setImmediate(async () => {
        for (const a of archivosOrdenados) {
          console.log(`[carga-semanal] iniciando preview ${a.tipo} para sesión ${sesion.id}`)
          try {
            await despacharPreview(sesion.id, a.tipo, a.buffer, tiposEnSesion, archivoIdPorTipo.get(a.tipo))
            console.log(`[carga-semanal] preview ${a.tipo} OK`)
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            const stack = err instanceof Error ? err.stack : ''
            console.error(`[carga-semanal] preview ${a.tipo} falló para sesión ${sesion.id}:`, msg)
            console.error(stack)
          }
        }
      })

      return reply.status(202).send({
        data: {
          sesionId: sesion.id,
          tipos: tiposEnSesion,
          archivos: sesion.archivos.map((a) => a.filename),
          estado: sesion.estado,
          mensaje: `${archivosConTipo.length} archivo(s) recibido(s). Analizando cambios...`,
        },
      })
    },
  )

  /**
   * POST /sesiones/:id/confirmar
   * Aplica los cambios de todos los tipos con preview en la sesión.
   */
  app.post(
    '/sesiones/:id/confirmar',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'subir' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const body = request.body as { resoluciones?: ResolucionesConfirmar } | null

      const sesion = await prisma.dimCargaSesion.findUnique({
        where: { id },
        select: { id: true, tipo: true, estado: true, archivos: { select: { filename: true } } },
      })
      if (!sesion) throw AppError.notFound(`Sesión ${id} no encontrada`)
      if (sesion.estado !== 'pendiente_confirmacion') {
        throw AppError.badRequest(
          `La sesión está en estado "${sesion.estado}", solo se pueden confirmar sesiones en pendiente_confirmacion`,
        )
      }

      // Reconstruir tiposEnSesion desde los archivos guardados en BD
      const tiposEnSesion = sesion.archivos
        .map((a) => detectarTipo(a.filename))
        .filter((t): t is TipoCarga => t !== null)

      const buffersMapa = leerBuffers(id, tiposEnSesion)
      if (buffersMapa.size === 0) {
        await prisma.dimCargaSesion.update({
          where: { id },
          data: { estado: 'error', errorMsg: 'Los archivos ya no están disponibles. Volvé a subir los archivos.' },
        })
        throw new AppError('NOT_FOUND', 'Los archivos ya no están disponibles. Por favor volvé a subir los archivos.', 410)
      }

      const resoluciones: ResolucionesConfirmar = body?.resoluciones ?? {}

      await prisma.dimCargaSesion.update({
        where: { id },
        data: { estado: 'procesando' },
      })

      setImmediate(() => {
        despacharConfirmar(id, tiposEnSesion, buffersMapa, resoluciones)
          .then(() => limpiarBuffers(id))
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err)
            console.error(`[carga-semanal] confirmar falló para sesión ${id}:`, msg)
            limpiarBuffers(id)
          })
      })

      return reply.status(202).send({
        data: { sesionId: id, mensaje: 'Confirmación en proceso. El estado se actualizará en breve.' },
      })
    },
  )

  /**
   * DELETE /sesiones/:id
   */
  app.delete(
    '/sesiones/:id',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'subir' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      await descartarSesionService(id)
      limpiarBuffers(id)
      return reply.send({ data: { ok: true } })
    },
  )

  /**
   * GET /sesiones
   */
  app.get(
    '/sesiones',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'ver' }) },
    async (request, reply) => {
      const query = listSesionesQuerySchema.parse(request.query)
      const result = await listSesionesService(query)
      return reply.send(result)
    },
  )

  /**
   * GET /sesiones/:id
   */
  app.get(
    '/sesiones/:id',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'ver' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const sesion = await getSesionService(id)
      return reply.send({ data: sesion })
    },
  )

  /**
   * GET /sesiones/:id/diffs
   */
  app.get(
    '/sesiones/:id/diffs',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'ver' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const query = diffsQuerySchema.parse(request.query)
      const result = await listDiffsService(id, query)
      return reply.send(result)
    },
  )

  /**
   * GET /sesiones/:id/exportar — Excel del padrón procesado de la sesión
   */
  app.get(
    '/sesiones/:id/exportar',
    { preHandler: requirePermiso({ modulo: 'carga_semanal', accion: 'ver' }) },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const { buffer, fechaCorte } = await exportarPadronSesionService(id)
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      reply.header('Content-Disposition', `attachment; filename="padron_${fechaCorte}.xlsx"`)
      return reply.send(buffer)
    },
  )
}
