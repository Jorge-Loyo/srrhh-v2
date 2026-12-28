// Norma POU por versiones (dim_pou_norma_*). La versión vigente es la norma (ley); la norma semanal
// (dim_pou_ocupacion) es informativa: lo que Hacienda declara y paga.
// Diseño: Doc/Planificacion/Sprints/PLAN_MODIFICACION_NORMA_POU.md
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { comparacionPouService, SQL_CARGOS_POU_DIM, type ComparacionPouRow } from '../pou/pou.service.js'
import {
  claveFila, construirNormaNueva, resumirModificacion,
  type AccionResuelta, type FilaNorma, type ResumenModificacion,
} from './pou-norma.calc.js'
import type { GuardarModificacionBody } from './pou-norma.schema.js'

const SELECT_FILA = {
  sigla: true, grupo: true, nombreHospital: true, ordenHospital: true, perfil: true, especialidad: true,
  perfilPou: true, especialidadPou: true, dotacionDiaria: true, dotacionSemanal: true, orden: true,
} as const

export interface SistemaFila {
  total: number
  ocupado: number
  retenido: number
  vacante: number
  concurso: number
  validacion: number
  ocupadosPorDia: number[]
  ocupadosSinDia: number
}

const SISTEMA_VACIO: SistemaFila = {
  total: 0, ocupado: 0, retenido: 0, vacante: 0, concurso: 0, validacion: 0, ocupadosPorDia: [0, 0, 0, 0, 0, 0, 0], ocupadosSinDia: 0,
}

function sistemaDe(r: ComparacionPouRow | undefined): SistemaFila {
  if (!r) return SISTEMA_VACIO
  return {
    total: r.sistemaTotal, ocupado: r.sistemaOcupado, retenido: r.sistemaRetenido, vacante: r.sistemaVacante,
    concurso: r.sistemaConcurso, validacion: r.sistemaValidacion, ocupadosPorDia: r.ocupadosPorDia, ocupadosSinDia: r.ocupadosSinDia,
  }
}

async function versionVigente() {
  const v = await prisma.dimPouNormaVersion.findFirst({
    where: { estado: 'vigente' },
    include: { filas: { select: SELECT_FILA, orderBy: [{ ordenHospital: 'asc' }, { orden: 'asc' }] } },
  })
  if (!v) throw AppError.notFound('No hay una norma POU vigente cargada')
  return v
}

/** Norma vigente con, por fila, los cargos del sistema y la norma semanal (informativa). */
export async function normaVigenteService() {
  const v = await versionVigente()
  const comparacion = await comparacionPouService()
  const porClave = new Map(comparacion.map((r) => [claveFila(r.sigla, r.perfil, r.especialidad), r]))
  const usadas = new Set<string>()
  const filas = v.filas.map((f) => {
    const k = claveFila(f.sigla, f.perfilPou, f.especialidadPou)
    usadas.add(k)
    const r = porClave.get(k)
    return {
      ...f,
      clave: k,
      sistema: sistemaDe(r),
      semanal: r && r.semanalDotacion != null ? { diaria: r.semanalDiaria ?? 0, semanal: r.semanalSemanal ?? 0 } : null,
    }
  })
  // Cargos POU del sistema en filas que la norma no tiene (se muestran para poder darlos de baja o moverlos).
  const sinNorma = comparacion
    .filter((r) => !usadas.has(claveFila(r.sigla, r.perfil, r.especialidad)) && r.sistemaTotal + r.sistemaRetenido > 0)
    .map((r) => ({ clave: claveFila(r.sigla, r.perfil, r.especialidad), sigla: r.sigla, perfilPou: r.perfil, especialidadPou: r.especialidad, sistema: sistemaDe(r) }))
  const enProceso = await prisma.dimPouNormaVersion.findFirst({
    where: { estado: 'en_autorizacion' },
    select: { id: true, numero: true, expediente: true, createdAt: true },
  })
  const { filas: _f, ...version } = v
  return { version, filas, sinNorma, enProceso }
}

interface CargoPou { codigo: string; sigla: string; perfil: string; especialidad: string; estado: string; sub_estado: string }

async function cargosPou(codigos: string[]): Promise<Map<string, CargoPou>> {
  if (codigos.length === 0) return new Map()
  const rows = await prisma.$queryRawUnsafe<CargoPou[]>(
    `SELECT g.codigo, g.sigla, g.perfil, g.especialidad, g.estado, g.sub_estado FROM (${SQL_CARGOS_POU_DIM}) g WHERE g.codigo = ANY($1)`,
    codigos,
  )
  return new Map(rows.map((r) => [r.codigo, r]))
}

/** Valida y resuelve las acciones contra los cargos del sistema y la norma nueva. */
async function resolverAcciones(acciones: GuardarModificacionBody['acciones'], nueva: FilaNorma[]): Promise<AccionResuelta[]> {
  const enNueva = new Set(nueva.map((f) => claveFila(f.sigla, f.perfilPou, f.especialidadPou)))
  const codigos = acciones.flatMap((a) => ('codigoCargo' in a ? [a.codigoCargo] : []))
  const repetidos = codigos.filter((c, i) => codigos.indexOf(c) !== i)
  if (repetidos.length) throw AppError.badRequest(`Cargos con más de una acción: ${[...new Set(repetidos)].join(', ')}`)
  const cargos = await cargosPou(codigos)
  const faltan = codigos.filter((c) => !cargos.has(c))
  if (faltan.length) throw AppError.badRequest(`No son cargos POU vigentes: ${faltan.join(', ')}`)

  return acciones.map((a): AccionResuelta => {
    const destino = 'destino' in a ? a.destino : undefined
    if (destino && !enNueva.has(claveFila(destino.sigla, destino.perfilPou, destino.especialidadPou))) {
      throw AppError.badRequest(`La fila destino ${destino.sigla} · ${destino.perfilPou} · ${destino.especialidadPou} no está en la norma nueva`)
    }
    if (a.tipo === 'alta') return { tipo: 'alta', destino, cantidad: a.cantidad, cuentaEnTotal: true }
    const c = cargos.get(a.codigoCargo)!
    const origen = { sigla: c.sigla, perfilPou: c.perfil, especialidadPou: c.especialidad }
    if (a.tipo === 'transferencia' && claveFila(origen.sigla, origen.perfilPou, origen.especialidadPou) === claveFila(destino!.sigla, destino!.perfilPou, destino!.especialidadPou)) {
      throw AppError.badRequest(`El cargo ${a.codigoCargo} ya está en la fila destino`)
    }
    return { tipo: a.tipo, codigoCargo: a.codigoCargo, origen, destino, cantidad: 1, cuentaEnTotal: c.sub_estado !== 'retenido' }
  })
}

async function prepararModificacion(body: GuardarModificacionBody) {
  const v = await versionVigente()
  let nueva: FilaNorma[]
  try { nueva = construirNormaNueva(v.filas, body.filas) } catch (e) { throw AppError.badRequest((e as Error).message) }
  const siglas = new Set(nueva.map((f) => f.sigla))
  const existentes = await prisma.dimEfectores.findMany({ where: { sigla: { in: [...siglas] } }, select: { sigla: true } })
  const desconocidas = [...siglas].filter((s) => !existentes.some((e) => e.sigla === s))
  if (desconocidas.length) throw AppError.badRequest(`Siglas desconocidas: ${desconocidas.join(', ')}`)
  const acciones = await resolverAcciones(body.acciones, nueva)
  const comparacion = await comparacionPouService()
  const sistema = new Map(comparacion.map((r) => [claveFila(r.sigla, r.perfil, r.especialidad), r.sistemaTotal]))
  const resumen = resumirModificacion(v.filas, nueva, acciones, sistema)
  return { vigente: v, nueva, acciones, resumen }
}

/** Resumen de la modificación sin guardar (para el modal de confirmación). */
export async function previsualizarModificacionService(body: GuardarModificacionBody): Promise<ResumenModificacion> {
  return (await prepararModificacion(body)).resumen
}

/** Guarda la modificación como versión nueva «En proceso de autorización». No toca cargos. */
export async function guardarModificacionService(body: GuardarModificacionBody, usuarioId: string | undefined) {
  const enProceso = await prisma.dimPouNormaVersion.findFirst({ where: { estado: 'en_autorizacion' }, select: { numero: true, expediente: true } })
  if (enProceso) {
    throw AppError.conflict(`Ya hay una modificación de la norma en proceso de autorización (versión ${enProceso.numero}, ${enProceso.expediente ?? 'sin expediente'})`)
  }
  const { vigente, nueva, acciones, resumen } = await prepararModificacion(body)
  const version = await prisma.$transaction(async (tx) => {
    const ultimo = await tx.dimPouNormaVersion.aggregate({ _max: { numero: true } })
    const v = await tx.dimPouNormaVersion.create({
      data: {
        numero: (ultimo._max.numero ?? 0) + 1, estado: 'en_autorizacion', expediente: body.expediente,
        observaciones: body.observaciones ?? null, baseVersionId: vigente.id, creadoPorId: usuarioId ?? null,
      },
    })
    await tx.dimPouNormaFila.createMany({ data: nueva.map((f) => ({ ...f, versionId: v.id })) })
    if (acciones.length) {
      await tx.dimPouNormaAccion.createMany({
        data: acciones.map((a) => ({
          versionId: v.id, tipo: a.tipo, codigoCargo: a.codigoCargo ?? null, cantidad: a.cantidad,
          siglaOrigen: a.origen?.sigla ?? null, perfilPouOrigen: a.origen?.perfilPou ?? null, especialidadPouOrigen: a.origen?.especialidadPou ?? null,
          siglaDestino: a.destino?.sigla ?? null, perfilPouDestino: a.destino?.perfilPou ?? null, especialidadPouDestino: a.destino?.especialidadPou ?? null,
        })),
      })
    }
    return v
  }, { timeout: 60_000 })
  return { version, resumen }
}

export async function listVersionesService() {
  const rows = await prisma.dimPouNormaVersion.findMany({
    orderBy: { numero: 'desc' },
    include: { _count: { select: { filas: true, acciones: true } } },
  })
  return rows.map(({ _count, ...v }) => ({ ...v, filas: _count.filas, acciones: _count.acciones }))
}

export async function getVersionService(id: string) {
  const v = await prisma.dimPouNormaVersion.findUnique({
    where: { id },
    include: {
      filas: { select: SELECT_FILA, orderBy: [{ ordenHospital: 'asc' }, { orden: 'asc' }] },
      acciones: { orderBy: { createdAt: 'asc' } },
    },
  })
  if (!v) throw AppError.notFound('Versión de la norma POU no encontrada')
  return v
}

/** Anula una modificación en proceso de autorización (no se aplicó nada). */
export async function anularVersionService(id: string) {
  const v = await prisma.dimPouNormaVersion.findUnique({ where: { id }, select: { estado: true } })
  if (!v) throw AppError.notFound('Versión de la norma POU no encontrada')
  if (v.estado !== 'en_autorizacion') throw AppError.badRequest('Solo se puede anular una modificación en proceso de autorización')
  await prisma.dimPouNormaVersion.update({ where: { id }, data: { estado: 'anulada' } })
}
