// Carga del 'Mapeo de Cargos - MSGC.xlsx' en dim_mapeo_cargo e informe de discrepancias.
// Columnas leídas (verificadas contra Doc/Referencias/Mapeo de Cargos - MSGC.xlsx):
//  - Hoja 'NOMINAL DE CARGOS' (encabezado en fila 2): 'Código de Cargo' (col A) e 'ID SIAL Rol' (col N).
//  - Hoja 'Traza concursos' (encabezado en fila 1): 'Expediente' y 'Código de cargo' (col O).
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { leerHoja, celda } from './concursos/hojas.js'
import { normExpediente, normTexto } from '../../dominio/actualizadores/normalizar.js'

const LOTE = 1000

export const HOJA_NOMINAL = 'NOMINAL DE CARGOS'
export const HOJA_TRAZA = 'Traza concursos'

export interface FilaMapeo {
  codigoCargo: string
  idSialRol: string | null
  expediente: string | null
  fuente: string
}

/** Puro: lee las filas de mapeo del workbook. La hoja de traza es opcional. */
export function leerMapeoCargo(buffer: Buffer): FilaMapeo[] {
  const filas: FilaMapeo[] = []
  const vistos = new Set<string>()
  const agregar = (f: FilaMapeo): void => {
    const k = `${f.codigoCargo}|${f.idSialRol ?? ''}|${f.expediente ?? ''}|${f.fuente}`
    if (vistos.has(k)) return
    vistos.add(k)
    filas.push(f)
  }

  let nominal
  try {
    nominal = leerHoja(buffer, [HOJA_NOMINAL], 2, [['Código de Cargo'], ['ID SIAL Rol']]).get(HOJA_NOMINAL)!
  } catch (e) {
    throw AppError.badRequest(e instanceof Error ? e.message : 'No se pudo leer el archivo de mapeo')
  }
  const cCod = nominal.col('Código de Cargo')
  const cSial = nominal.col('ID SIAL Rol')
  for (const f of nominal.filas) {
    const codigo = normTexto(celda(f, cCod))
    const idSial = normTexto(celda(f, cSial))
    if (!codigo || !idSial) continue
    agregar({ codigoCargo: codigo.slice(0, 30), idSialRol: idSial.slice(0, 50), expediente: null, fuente: 'nominal' })
  }

  try {
    const traza = leerHoja(buffer, [HOJA_TRAZA], 1, [['Expediente'], ['Código de cargo']]).get(HOJA_TRAZA)!
    const tExp = traza.col('Expediente')
    const tCod = traza.col('Código de cargo')
    for (const f of traza.filas) {
      const codigo = normTexto(celda(f, tCod))
      const exp = normExpediente(celda(f, tExp))
      if (!codigo || !exp) continue
      agregar({ codigoCargo: codigo.slice(0, 30), idSialRol: null, expediente: exp.slice(0, 150), fuente: 'traza' })
    }
  } catch (e) {
    // La traza es opcional: solo se ignora si la hoja no existe.
    if (!(e instanceof Error && e.message.includes('no tiene la hoja'))) throw AppError.badRequest((e as Error).message)
  }
  return filas
}

/** Reemplaza todo el contenido de dim_mapeo_cargo (una transacción). */
export async function cargarMapeoCargo(buffer: Buffer): Promise<{ filas: number; nominal: number; traza: number }> {
  const filas = leerMapeoCargo(buffer)
  if (filas.length === 0) throw AppError.badRequest('El archivo de mapeo no tiene filas con código de cargo')
  await prisma.$transaction(async (tx: any) => {
    await tx.dimMapeoCargo.deleteMany({})
    for (let i = 0; i < filas.length; i += LOTE) {
      await tx.dimMapeoCargo.createMany({ data: filas.slice(i, i + LOTE) })
    }
  }, { timeout: 120_000 })
  const nominal = filas.filter((f) => f.fuente === 'nominal').length
  return { filas: filas.length, nominal, traza: filas.length - nominal }
}

/** Filas donde el código de cargo del mapeo difiere del de la actividad abierta. No corrige nada. */
export async function informeDiscrepancias(q: { limit: number; offset: number }) {
  const [filas, totalRows] = await Promise.all([
    prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT m.id_sial_rol AS "idSialRol", m.codigo_cargo AS "codigoMapeo",
             a.codigo_cargo AS "codigoActividad", a.cuil AS "cuil"
      FROM dim_mapeo_cargo m
      JOIN dim_actividad_hechos a ON a.id_sial_rol = m.id_sial_rol AND a.fecha_hasta IS NULL
      WHERE m.id_sial_rol IS NOT NULL AND a.codigo_cargo IS DISTINCT FROM m.codigo_cargo
      ORDER BY m.id_sial_rol, m.codigo_cargo
      LIMIT ${q.limit} OFFSET ${q.offset}`,
    prisma.$queryRaw<Array<{ total: bigint | number }>>`
      SELECT COUNT(*) AS total
      FROM dim_mapeo_cargo m
      JOIN dim_actividad_hechos a ON a.id_sial_rol = m.id_sial_rol AND a.fecha_hasta IS NULL
      WHERE m.id_sial_rol IS NOT NULL AND a.codigo_cargo IS DISTINCT FROM m.codigo_cargo`,
  ])
  return { total: Number(totalRows[0]?.total ?? 0), data: filas }
}
