// =============================================================================
// Inscriptos de concursos CEETPS (Etapa 3 — pasos del concurso)
// =============================================================================
// Alta manual o por Excel, edición de cualquier paso en cualquier momento del
// concurso. Quién aprobó cada paso y la posición en el orden de mérito final se
// calculan al leer (inscriptos.calc.ts) contra los mínimos del concurso.
//
// Sobre dim_* desde el 11/12/2026 (CEETPS_MODULO_SOBRE_DIM.md): los inscriptos viven en
// dim_inscripto_ceetps. La nota del examen es la columna `nota` de dim (en el módulo se
// sigue llamando notaExamen) y, en la división 1 → 2, los inscriptos son los del principal (D6).

import type { DimInscriptoCeetps, Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { cargarConcursoCeetps, cargarConcursoCeetpsEditable } from './concursoEditable.js'
import { calcularPosiciones, evaluarPasos, type MinimosPasos } from './inscriptos.calc.js'
import { interpretarFila } from './inscriptos.importar.js'
import type {
  ImportarInscriptosBody,
  InscriptoCeetpsBody,
  InscriptoCeetpsPatchBody,
} from './inscriptos.schema.js'

/** Inscripto con la forma del Sprint 27 (notaExamen, concursoCeetpsId). */
type InscriptoCeetps = Omit<DimInscriptoCeetps, 'nota'> & { notaExamen: number | null; concursoCeetpsId: string }

function aInscripto(row: DimInscriptoCeetps): InscriptoCeetps {
  const { nota, ...resto } = row
  return { ...resto, notaExamen: nota, concursoCeetpsId: row.concursoId }
}

/** Cambios del módulo → columnas de dim_inscripto_ceetps (notaExamen se guarda en `nota`). */
function aDatosDim(cambios: object): Prisma.DimInscriptoCeetpsUncheckedUpdateInput {
  const { notaExamen, ...resto } = cambios as Record<string, unknown>
  return (notaExamen === undefined ? resto : { ...resto, nota: notaExamen }) as Prisma.DimInscriptoCeetpsUncheckedUpdateInput
}

type ConcursoConMinimos = {
  puntajeMinimoExamen: number | null
  puntajeMinimoCv: number | null
  puntajeMinimoEntrevista: number | null
}

function minimosDe(c: ConcursoConMinimos): MinimosPasos {
  return {
    examen: c.puntajeMinimoExamen,
    cv: c.puntajeMinimoCv,
    entrevista: c.puntajeMinimoEntrevista,
  }
}

// Agrega a cada inscripto quién aprobó cada paso y, para los finalistas, su
// posición en el orden de mérito (la columna ordenMerito de la base ya no se usa).
function conPasos(inscriptos: InscriptoCeetps[], minimos: MinimosPasos) {
  const evaluados = inscriptos.map((i) => ({ ...i, ...evaluarPasos(i, minimos) }))
  const posiciones = calcularPosiciones(evaluados)
  return evaluados.map((i) => ({
    ...i,
    ordenMerito: posiciones.get(i.id)?.posicion ?? null,
    empate: posiciones.get(i.id)?.empate ?? false,
  }))
}

/** `datosId`: concurso cuyos inscriptos se usan (el propio o el principal, D6). */
async function listarConPasos(datosId: string, minimos: MinimosPasos) {
  const inscriptos = await prisma.dimInscriptoCeetps.findMany({
    where: { concursoId: datosId },
    orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
  })
  return conPasos(inscriptos.map(aInscripto), minimos)
}

async function buscarInscripto(datosId: string, inscriptoId: string) {
  const inscripto = await prisma.dimInscriptoCeetps.findFirst({
    where: { id: inscriptoId, concursoId: datosId },
  })
  if (!inscripto) throw AppError.notFound('Inscripto no encontrado')
  return aInscripto(inscripto)
}

export async function listInscriptosCeetpsService(concursoId: string) {
  const c = await cargarConcursoCeetps(concursoId)
  return listarConPasos(c.datosId, minimosDe(c))
}

export async function createInscriptoCeetpsService(concursoId: string, body: InscriptoCeetpsBody) {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  // apps/api tiene strict:false: Zod tipa apellido/nombre como opcionales aunque
  // el schema los exige; el cast refleja lo que ya validó el parse.
  const data = {
    concursoId: c.datosId,
    ...aDatosDim(body),
  } as Prisma.DimInscriptoCeetpsUncheckedCreateInput
  const creado = await prisma.dimInscriptoCeetps.create({ data })
  const lista = await listarConPasos(c.datosId, minimosDe(c))
  return lista.find((i) => i.id === creado.id)!
}

export async function updateInscriptoCeetpsService(
  concursoId: string,
  inscriptoId: string,
  body: InscriptoCeetpsPatchBody,
) {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  const existente = await buscarInscripto(c.datosId, inscriptoId)
  const minimos = minimosDe(c)
  // Reclamo de la nota de examen: solo puede iniciarlo quien NO aprobó. Si ya
  // había un reclamo, se conserva aunque la nota corregida ahora apruebe.
  if (body.reclamoExamen === true && !existente.reclamoExamen) {
    const resultante = { ...existente, ...body } as InscriptoCeetps
    if (evaluarPasos(resultante, minimos).pasaExamen !== false) {
      throw AppError.conflict('Solo puede reclamar la nota quien no alcanzó el puntaje mínimo del examen.')
    }
  }
  await prisma.dimInscriptoCeetps.update({ where: { id: inscriptoId }, data: aDatosDim(body) })
  const lista = await listarConPasos(c.datosId, minimos)
  return lista.find((i) => i.id === inscriptoId)!
}

export async function deleteInscriptoCeetpsService(concursoId: string, inscriptoId: string) {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  await buscarInscripto(c.datosId, inscriptoId)
  await prisma.dimInscriptoCeetps.delete({ where: { id: inscriptoId } })
}

/** "Todos entregaron documentación": marca (o desmarca) a todos los inscriptos del concurso. */
export async function marcarDocumentacionCeetpsService(concursoId: string, entregoDocumentacion: boolean) {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  const r = await prisma.dimInscriptoCeetps.updateMany({
    where: { concursoId: c.datosId },
    data: { entregoDocumentacion },
  })
  return { actualizados: r.count }
}

export interface ResultadoImportacion {
  creados: number
  actualizados: number
  errores: { fila: number; motivo: string }[]
}

const digitos = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '')

/**
 * Importa un paso desde las filas de un Excel. Cada fila se cruza con los
 * inscriptos del concurso por DNI o CUIL. Solo la Inscripción crea inscriptos
 * nuevos; el resto de los pasos completan a los ya inscriptos. Las filas con
 * error no se aplican y se informan (número de fila del Excel, con encabezado en
 * la 1); las demás sí.
 */
export async function importarInscriptosCeetpsService(
  concursoId: string,
  body: ImportarInscriptosBody,
): Promise<ResultadoImportacion> {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  const existentes = (await prisma.dimInscriptoCeetps.findMany({ where: { concursoId: c.datosId } })).map(aInscripto)
  const porDni = new Map<string, InscriptoCeetps>()
  const porCuil = new Map<string, InscriptoCeetps>()
  const indexar = (i: InscriptoCeetps) => {
    if (digitos(i.dni)) porDni.set(digitos(i.dni), i)
    if (digitos(i.cuil)) porCuil.set(digitos(i.cuil), i)
  }
  existentes.forEach(indexar)

  const resultado: ResultadoImportacion = { creados: 0, actualizados: 0, errores: [] }
  const vistos = new Set<string>()

  await prisma.$transaction(async (tx) => {
    for (const [idx, fila] of body.filas.entries()) {
      const numero = idx + 2
      const interpretada = interpretarFila(body.paso, fila)
      if (interpretada.ok === false) {
        resultado.errores.push({ fila: numero, motivo: interpretada.motivo })
        continue
      }
      const { dni, cuil, cambios } = interpretada.datos
      const clave = dni ?? cuil!
      if (vistos.has(clave)) {
        resultado.errores.push({ fila: numero, motivo: `DNI/CUIL repetido en el archivo (${clave}).` })
        continue
      }
      vistos.add(clave)

      const existente = (dni ? porDni.get(dni) : undefined) ?? (cuil ? porCuil.get(cuil) : undefined)
      if (existente) {
        const actualizado = await tx.dimInscriptoCeetps.update({
          where: { id: existente.id },
          data: aDatosDim(cambios),
        })
        indexar(aInscripto(actualizado))
        resultado.actualizados++
        continue
      }
      if (body.paso !== 'inscripcion') {
        resultado.errores.push({ fila: numero, motivo: `No hay un inscripto con DNI/CUIL ${clave} en este concurso.` })
        continue
      }
      if (!cambios.apellido || !cambios.nombre) {
        resultado.errores.push({ fila: numero, motivo: 'Para inscribir a una persona nueva faltan Apellido y Nombre.' })
        continue
      }
      const creado = await tx.dimInscriptoCeetps.create({
        data: { concursoId: c.datosId, ...aDatosDim(cambios) } as Prisma.DimInscriptoCeetpsUncheckedCreateInput,
      })
      indexar(aInscripto(creado))
      resultado.creados++
    }
  })

  return resultado
}
