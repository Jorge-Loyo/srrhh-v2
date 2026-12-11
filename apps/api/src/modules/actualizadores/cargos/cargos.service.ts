// Sesiones de verificación de cargos. Único tipo de escritura: tablas dim_actualizador_*.
import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { parsearSeguimientoCargos } from './parse-excel.js'
import { cargarSistema } from './cargar-sistema.js'
import { compararCargos } from './comparar.js'
import { GRAVES, type CategoriaCargos } from './tipos.js'
import type { ExportCargosQuery, ItemsCargosQuery } from './cargos.schema.js'

const TIPO = 'cargos'
const LOTE_ITEMS = 1000
const PAGINA_EXPORT = 5000

// Semáforo de 1: un solo análisis a la vez (el parseo del Excel usa ~350 MB).
let cola: Promise<void> = Promise.resolve()
function enSemaforo<T>(fn: () => Promise<T>): Promise<T> {
  const r = cola.then(fn, fn)
  cola = r.then(() => undefined, () => undefined)
  return r
}

export async function crearSesionCargos(input: { buffer: Buffer; filename: string; usuarioId?: string }): Promise<{ sesionId: string }> {
  const sesion = await prisma.dimActualizadorSesion.create({
    data: {
      tipo: TIPO,
      estado: 'procesando',
      usuarioId: input.usuarioId ?? null,
      archivos: {
        create: [{
          origen: 'cargos',
          filename: input.filename.slice(0, 255),
          sha256: createHash('sha256').update(input.buffer).digest('hex'),
          estado: 'procesando',
        }],
      },
    },
    select: { id: true },
  })
  return { sesionId: sesion.id }
}

export function generarReporteCargos(sesionId: string, buffer: Buffer): Promise<void> {
  return enSemaforo(async () => {
    try {
      const archivo = await prisma.dimActualizadorArchivo.findFirstOrThrow({ where: { sesionId }, select: { id: true } })
      const { cargos, retenciones, traza, avisos } = parsearSeguimientoCargos(buffer)
      const sistema = await cargarSistema(prisma)
      const { informe, items } = compararCargos({ excel: cargos, retenciones, traza, sistema, avisos })
      await prisma.dimActualizadorItem.deleteMany({ where: { sesionId } })
      for (let i = 0; i < items.length; i += LOTE_ITEMS) {
        await prisma.dimActualizadorItem.createMany({
          data: items.slice(i, i + LOTE_ITEMS).map((it) => ({
            sesionId, archivoId: archivo.id, categoria: it.categoria, clave: it.clave,
            filaOrigen: it.filaOrigen ?? null, motivo: it.motivo, payload: it.payload as Prisma.InputJsonValue,
          })),
        })
      }
      await prisma.dimActualizadorArchivo.update({ where: { id: archivo.id }, data: { filas: cargos.length, estado: 'completado' } })
      await prisma.dimActualizadorSesion.update({
        where: { id: sesionId },
        data: { estado: 'completado', informe: informe as Prisma.InputJsonValue, finalizadoAt: new Date() },
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await prisma.dimActualizadorSesion.update({
        where: { id: sesionId },
        data: { estado: 'error', errorMsg: msg.slice(0, 2000), finalizadoAt: new Date() },
      }).catch(() => undefined)
    }
  })
}

export async function listarSesionesCargos(q: { limit: number; offset: number }) {
  const [total, sesiones] = await Promise.all([
    prisma.dimActualizadorSesion.count({ where: { tipo: TIPO } }),
    prisma.dimActualizadorSesion.findMany({
      where: { tipo: TIPO }, orderBy: { createdAt: 'desc' }, take: q.limit, skip: q.offset,
      select: {
        id: true, estado: true, errorMsg: true, createdAt: true, finalizadoAt: true,
        archivos: { select: { filename: true, filas: true } },
      },
    }),
  ])
  return { total, sesiones }
}

export async function getSesionCargos(id: string) {
  const s = await prisma.dimActualizadorSesion.findFirst({
    where: { id, tipo: TIPO },
    select: {
      id: true, estado: true, informe: true, errorMsg: true, usuarioId: true, createdAt: true, finalizadoAt: true,
      archivos: { select: { id: true, filename: true, sha256: true, filas: true, estado: true } },
    },
  })
  if (!s) throw AppError.notFound('Sesión de cargos no encontrada')
  return s
}

function whereItems(sesionId: string, f: { categoria?: string; sigla?: string; acronimo?: string; q?: string }): Prisma.DimActualizadorItemWhereInput {
  const and: Prisma.DimActualizadorItemWhereInput[] = []
  if (f.sigla) and.push({ payload: { path: ['sigla'], equals: f.sigla } })
  if (f.acronimo) and.push({ payload: { path: ['acronimo'], equals: f.acronimo } })
  if (f.q) {
    and.push({
      OR: [
        { clave: { contains: f.q, mode: 'insensitive' } },
        { motivo: { contains: f.q, mode: 'insensitive' } },
        { payload: { path: ['nombre'], string_contains: f.q } },
        { payload: { path: ['cuil'], string_contains: f.q } },
      ],
    })
  }
  return { sesionId, ...(f.categoria ? { categoria: f.categoria } : {}), ...(and.length ? { AND: and } : {}) }
}

export async function listarItemsCargos(sesionId: string, q: ItemsCargosQuery) {
  await getSesionCargos(sesionId)
  const where = whereItems(sesionId, q)
  const [total, items] = await Promise.all([
    prisma.dimActualizadorItem.count({ where }),
    prisma.dimActualizadorItem.findMany({
      where, orderBy: [{ categoria: 'asc' }, { clave: 'asc' }], take: q.limit, skip: q.offset,
      select: { id: true, categoria: true, clave: true, motivo: true, filaOrigen: true, payload: true },
    }),
  ])
  return { total, items: items.map((i) => ({ ...i, grave: GRAVES.has(i.categoria as CategoriaCargos) })) }
}

export async function descartarSesionCargos(id: string): Promise<void> {
  await getSesionCargos(id)
  await prisma.dimActualizadorSesion.delete({ where: { id } })
}

// ─── CSV ───────────────────────────────────────────────────────────────────────

function celdaCsv(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}` // evita inyección de fórmulas al abrir en Excel
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const COLUMNAS_CSV = ['categoria', 'grave', 'clave', 'motivo', 'sigla', 'acronimo', 'idSialRol', 'cuil', 'nombre', 'codigoExcel', 'codigoSistema', 'excel', 'sistema'] as const

export async function exportarItemsCsv(sesionId: string, q: ExportCargosQuery): Promise<string> {
  await getSesionCargos(sesionId)
  const where = whereItems(sesionId, q)
  const lineas: string[] = [COLUMNAS_CSV.join(';')]
  for (let offset = 0; ; offset += PAGINA_EXPORT) {
    const pagina = await prisma.dimActualizadorItem.findMany({
      where, orderBy: [{ categoria: 'asc' }, { clave: 'asc' }, { id: 'asc' }], take: PAGINA_EXPORT, skip: offset,
      select: { categoria: true, clave: true, motivo: true, payload: true },
    })
    for (const it of pagina) {
      const p = (it.payload ?? {}) as Record<string, unknown>
      lineas.push([
        it.categoria, GRAVES.has(it.categoria as CategoriaCargos) ? 'SI' : 'NO', it.clave, it.motivo,
        p.sigla, p.acronimo, p.idSialRol, p.cuil, p.nombre, p.codigoExcel ?? p.codigosExcel, p.codigoSistema, p.excel, p.sistema,
      ].map(celdaCsv).join(';'))
    }
    if (pagina.length < PAGINA_EXPORT) break
  }
  return '\uFEFF' + lineas.join('\r\n') + '\r\n'
}
