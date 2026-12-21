import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { type TipoCarga, type listSesionesQuerySchema, type diffsQuerySchema } from './carga-semanal.schema.js'
import type { z } from 'zod'
// xlsx es CJS — createRequire en ESM.
const requireXlsx = createRequire(import.meta.url)
const XLSX = requireXlsx('xlsx') as any

export type ResolucionesConfirmar = {
  modificados?: Record<string, 'nuevo' | 'actual'>  // clave → qué valor usar
  eliminados?:  Record<string, 'eliminar' | 'mantener'>
}

type ListSesionesQuery = z.infer<typeof listSesionesQuerySchema>
type DiffsQuery = z.infer<typeof diffsQuerySchema>

export function calcularSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Verifica si ya existe una sesión completada con el mismo sha256.
 * Lanza 409 si el archivo ya fue procesado.
 */
export async function verificarDuplicado(sha256: string): Promise<void> {
  const existente = await prisma.dimCargaArchivo.findFirst({
    where: { sha256, sesion: { estado: 'completado' } },
    select: { sesionId: true },
  })
  if (existente) {
    throw AppError.conflict(`Este archivo ya fue procesado (sesión ${existente.sesionId})`)
  }
}

/**
 * Crea la sesión y el registro de archivo. Devuelve la sesión creada.
 * El procesamiento real lo dispara el caller de forma async.
 */
/**
 * Crea la sesión y N registros de archivo (uno por tipo detectado).
 * Devuelve la sesión creada con todos sus archivos.
 */
export async function crearSesionMultiService(params: {
  archivos: Array<{ tipo: TipoCarga; filename: string; sha256: string; fechaArchivo: Date | null }>
  usuarioId: string | undefined
}) {
  const { archivos, usuarioId } = params

  // Tipo de la sesión = primer tipo con preview; si no hay ninguno, el primero
  const tipoSesion = archivos.find((a) => ['cargos_salud', 'bajas_salud'].includes(a.tipo))?.tipo
    ?? archivos[0]!.tipo

  const sesion = await prisma.dimCargaSesion.create({
    data: {
      tipo: tipoSesion,
      fechaArchivo: archivos[0]?.fechaArchivo ?? null,
      estado: 'procesando',
      usuarioId: usuarioId ?? null,
      archivos: {
        create: archivos.map((a) => ({ filename: a.filename, filas: 0, sha256: a.sha256 })),
      },
    },
    select: {
      id: true,
      tipo: true,
      fechaArchivo: true,
      estado: true,
      createdAt: true,
      archivos: { select: { id: true, filename: true, filas: true, sha256: true } },
    },
  })

  return sesion
}

/**
 * Agrega el resumen de un procesador al informe JSON de la sesión (merge parcial).
 * Cuando todos los tipos con preview terminaron, marca la sesión como pendiente_confirmacion.
 * Los tipos sin preview (arbol, ocupacion_pou, pou_decreto) no bloquean la confirmación.
 */
export async function registrarResumenParcial(
  sesionId: string,
  tipo: TipoCarga,
  resumen: Record<string, unknown>,
  tiposEnSesion: TipoCarga[] = [],
): Promise<void> {
  // UPDATE atómico: merge de la sub-clave sin race condition
  await prisma.$executeRaw`
    UPDATE dim_carga_sesiones
    SET informe = COALESCE(informe, '{}'::jsonb) || jsonb_build_object(${tipo}::text, ${JSON.stringify(resumen)}::jsonb)
    WHERE id = ${sesionId}::uuid
  `

  // Leer el informe actualizado para decidir si marcar pendiente_confirmacion
  const sesion = await prisma.dimCargaSesion.findUnique({
    where: { id: sesionId },
    select: { informe: true, estado: true },
  })
  if (!sesion) return

  const informeActual = (sesion.informe as Record<string, unknown>) ?? {}
  const tiposConPreviewEnSesion = tiposEnSesion.filter((t) =>
    ['cargos_salud', 'bajas_salud', 'arbol', 'ocupacion_pou'].includes(t),
  )
  const todosListos = tiposConPreviewEnSesion.every((t) => informeActual[t] !== undefined)

  if (todosListos && sesion.estado === 'procesando') {
    await prisma.dimCargaSesion.update({
      where: { id: sesionId },
      data: { estado: 'pendiente_confirmacion' },
    })
  }
}

export async function crearSesionService(params: {
  tipo: TipoCarga
  filename: string
  filas: number
  sha256: string
  fechaArchivo: Date | null
  usuarioId: string | undefined
}) {
  const { tipo, filename, filas, sha256, fechaArchivo, usuarioId } = params

  const sesion = await prisma.dimCargaSesion.create({
    data: {
      tipo,
      fechaArchivo,
      estado: 'procesando',
      usuarioId: usuarioId ?? null,
      archivos: {
        create: { filename, filas, sha256 },
      },
    },
    select: {
      id: true,
      tipo: true,
      fechaArchivo: true,
      estado: true,
      createdAt: true,
      archivos: { select: { id: true, filename: true, filas: true } },
    },
  })

  return sesion
}

export async function marcarSesionPendiente(
  sesionId: string,
  informe: Record<string, unknown>,
): Promise<void> {
  await prisma.dimCargaSesion.update({
    where: { id: sesionId },
    data: { estado: 'pendiente_confirmacion', informe: informe as any },
  })
}

export async function marcarSesionError(sesionId: string, errorMsg: string): Promise<void> {
  await prisma.dimCargaSesion.update({
    where: { id: sesionId },
    data: { estado: 'error', errorMsg, finalizadoAt: new Date() },
  })
}

export async function descartarSesionService(sesionId: string): Promise<void> {
  const sesion = await prisma.dimCargaSesion.findUnique({
    where: { id: sesionId },
    select: { estado: true },
  })
  if (!sesion) throw AppError.notFound(`Sesión ${sesionId} no encontrada`)
  if (!['pendiente_confirmacion', 'error', 'procesando'].includes(sesion.estado)) {
    throw AppError.badRequest(`No se puede descartar una sesión en estado ${sesion.estado}`)
  }
  // Eliminar tablas con FK RESTRICT que no están en cascada del schema
  await prisma.dimPouDecretoCarga.deleteMany({ where: { sesionId } })
  // Eliminar en cascada (diffs, archivos, snapshots, kpis)
  await prisma.dimCargaSesion.delete({ where: { id: sesionId } })
}

export async function marcarSesionCompletada(
  sesionId: string,
  informe: Record<string, unknown>,
): Promise<void> {
  await prisma.dimCargaSesion.update({
    where: { id: sesionId },
    data: { estado: 'completado', informe: informe as any, finalizadoAt: new Date() },
  })
}

export async function listSesionesService(query: ListSesionesQuery) {
  const { tipo, estado, limit, offset } = query

  const [sesiones, total] = await Promise.all([
    prisma.dimCargaSesion.findMany({
      where: {
        ...(tipo   && { tipo }),
        ...(estado && { estado }),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      select: {
        id: true,
        tipo: true,
        fechaArchivo: true,
        estado: true,
        errorMsg: true,
        informe: true,
        createdAt: true,
        finalizadoAt: true,
        usuario: { select: { username: true } },
        archivos: { select: { id: true, filename: true, filas: true, sha256: true } },
      },
    }),
    prisma.dimCargaSesion.count({
      where: {
        ...(tipo   && { tipo }),
        ...(estado && { estado }),
      },
    }),
  ])

  return { data: sesiones, total, limit, offset }
}

export async function getSesionService(id: string) {
  const sesion = await prisma.dimCargaSesion.findUnique({
    where: { id },
    select: {
      id: true,
      tipo: true,
      fechaArchivo: true,
      estado: true,
      errorMsg: true,
      informe: true,
      createdAt: true,
      finalizadoAt: true,
      usuario: { select: { username: true } },
      archivos: { select: { id: true, filename: true, filas: true, sha256: true, createdAt: true } },
    },
  })
  if (!sesion) throw AppError.notFound(`Sesión ${id} no encontrada`)
  return sesion
}

export async function listDiffsService(sesionId: string, query: DiffsQuery) {
  const { tabla, tipo, limit, offset } = query

  // Verificar que la sesión existe
  const existe = await prisma.dimCargaSesion.findUnique({
    where: { id: sesionId },
    select: { id: true },
  })
  if (!existe) throw AppError.notFound(`Sesión ${sesionId} no encontrada`)

  const [diffs, total] = await Promise.all([
    prisma.dimCargaDiff.findMany({
      where: {
        sesionId,
        ...(tabla && { tablaAfectada: tabla }),
        ...(tipo  && { tipoDiff: tipo }),
      },
      orderBy: [{ tablaAfectada: 'asc' }, { tipoDiff: 'asc' }, { clave: 'asc' }, { id: 'asc' }],
      take: limit,
      skip: offset,
      select: {
        id: true,
        tablaAfectada: true,
        tipoDiff: true,
        clave: true,
        campo: true,
        valorAnterior: true,
        valorNuevo: true,
        archivoCargaId: true,
      },
    }),
    prisma.dimCargaDiff.count({
      where: {
        sesionId,
        ...(tabla && { tablaAfectada: tabla }),
        ...(tipo  && { tipoDiff: tipo }),
      },
    }),
  ])

  return { data: diffs, total, limit, offset }
}

/**
 * Excel del padrón procesado de una sesión (filas de dim_carga_padron_snapshot).
 * Reemplaza la exportación del Padrón Semanal legacy. El snapshot se escribe al
 * confirmar, así que solo existe para sesiones completadas con Cargos o Bajas.
 */
/** `origen` limita el Excel a las filas de un archivo (p. ej. 'cargos_salud'); sin él salen todas (cargos y bajas). */
export async function exportarPadronSesionService(sesionId: string, origen?: string): Promise<{ buffer: Buffer; fechaCorte: string }> {
  const sesion = await prisma.dimCargaSesion.findUnique({ where: { id: sesionId }, select: { estado: true } })
  if (!sesion) throw AppError.notFound(`Sesión ${sesionId} no encontrada`)
  if (sesion.estado !== 'completado') {
    throw AppError.badRequest('El Excel del padrón está disponible cuando la carga está confirmada')
  }
  const filas = await prisma.dimCargaPadronSnapshot.findMany({
    where: { sesionId, ...(origen ? { origen } : {}) },
    orderBy: [{ codigoRegistro: 'asc' }, { idSialRol: 'asc' }, { id: 'asc' }],
  })
  if (!filas.length) {
    throw AppError.notFound('Esta carga no generó padrón (solo las cargas con Cargos o Bajas lo generan)')
  }
  const fecha = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')
  const data = filas.map((f) => ({
    'FECHA CORTE': fecha(f.fechaCorte),
    'ID SIAL ROL': f.idSialRol,
    CUIL: f.cuil ?? '',
    'APELLIDO Y NOMBRE': f.apellidoNombre ?? '',
    'CODIGO DE REGISTRO': f.codigoRegistro ?? '',
    'LIT COD REG': f.litCodReg ?? '',
    'COD REP': f.codRep ?? '',
    'DESC REP': f.descRep ?? '',
    'LITERAL PUESTO': f.literalPuesto ?? '',
    ESPECIALIDAD: f.especialidad ?? '',
    'SITUACION DE REVISTA': f.situacionRevista ?? '',
    JCAT: f.jcat ?? '',
    'CARGO DESDE': fecha(f.cargoDesde),
    'CARGO HASTA': fecha(f.cargoHasta),
  }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data), 'Padrón')
  const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer
  return { buffer, fechaCorte: fecha(filas[0]!.fechaCorte) }
}
