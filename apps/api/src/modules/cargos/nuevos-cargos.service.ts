import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { clasificarGestionablesBulk } from '../carga-semanal/procesadores/gestionables.js'
import type { NuevosCargosQuery } from './cargos.schema.js'

// ─── Pestaña "Nuevos cargos" (sobre dim_*) ──────────────────────────────────
// Concursos que nacen de un alta de cargo (dim_concurso.motivo_origen = 'nuevo_cargo'): el Director aprueba
// el alta, se crean los cargos y su concurso sin iniciar, y el documento de inicio queda en "Documentos de
// inicio de concursos". Acá se sigue el avance de cada grupo de creación: se agrupan por el expediente del
// alta (ee_creacion) y cada concurso muestra estado, etapa y sub-estado. "Caratular" abre el wizard.
// Aparte se listan los cargos creados por un alta que no tienen concurso (CR fuera de CPH / CEETPS).
const MAX_ITEMS = 500

export interface NuevoCargoItem {
  concursoId: string
  /** id del concurso en dim_concurso (para abrir el wizard). */
  detalleId: string
  tipo: 'cph' | 'ceetps'
  expediente: string | null
  hospital: { id: string; sigla: string } | null
  puesto: string | null
  especialidad: string | null
  carrera: string | null
  cargo: { id: string; codigo: string | null; idSial: string | null }
  etiquetas: { id: string; nombre: string; color: string | null }[]
  /** Fecha en que se aprobó el alta (creación automática del concurso). */
  fechaAlta: string
  /** Avance del concurso: estado, etapa (1 a 5) y sub-estado. */
  estado: string
  etapa: number
  subEstado: string | null
  eeConcurso: string | null
}

export interface NuevoCargoGrupo {
  expediente: string | null
  cantidad: number
  fechaAlta: string
  items: NuevoCargoItem[]
}

export interface NuevoCargoSinConcurso {
  cargoId: string
  codigo: string | null
  idSial: string | null
  expediente: string | null
  hospital: { id: string; sigla: string } | null
  puesto: string | null
  especialidad: string | null
  carrera: string | null
  codigoRegistro: string | null
  motivo: 'sin_tipo' | 'sin_concurso'
  fechaAlta: string
}

type Tipo = 'cph' | 'ceetps'
/**
 * PURO: agrupa los items por expediente del alta (varios cargos por alta).
 * Orden: grupos con alta más reciente primero; dentro del grupo, por código.
 * Los items sin expediente van juntos en un grupo `expediente: null`.
 */
export function agruparNuevosCargos(items: NuevoCargoItem[]): NuevoCargoGrupo[] {
  const mapa = new Map<string, NuevoCargoItem[]>()
  for (const it of items) {
    const clave = it.expediente ?? ''
    const lista = mapa.get(clave)
    if (lista) lista.push(it)
    else mapa.set(clave, [it])
  }
  const grupos: NuevoCargoGrupo[] = []
  for (const [clave, lista] of mapa) {
    const ordenados = [...lista].sort((a, b) =>
      (a.cargo.codigo ?? '').localeCompare(b.cargo.codigo ?? ''),
    )
    const fechaAlta = ordenados.reduce(
      (min, it) => (it.fechaAlta < min ? it.fechaAlta : min),
      ordenados[0]!.fechaAlta,
    )
    grupos.push({ expediente: clave === '' ? null : clave, cantidad: ordenados.length, fechaAlta, items: ordenados })
  }
  return grupos.sort((a, b) => (a.fechaAlta < b.fechaAlta ? 1 : a.fechaAlta > b.fechaAlta ? -1 : 0))
}

/**
 * "Nuevos cargos" sobre dim_*: los concursos que nacieron de un alta de cargo (motivo 'nuevo_cargo'),
 * agrupados por el expediente del alta, con el avance de cada uno (estado, etapa, sub-estado) para
 * seguir cómo progresa cada grupo de creación. Aparte, los cargos creados por un alta que no tienen concurso.
 */
export async function listNuevosCargosService(query: NuevosCargosQuery) {
  const { search, efector, tipo } = query
  const where: Prisma.DimConcursoWhereInput = {
    motivoOrigen: 'nuevo_cargo',
    ...(tipo && { tipo }),
    ...(efector && { efector }),
    ...(search && {
      OR: [
        { eeCreacion: { contains: search, mode: 'insensitive' } },
        { eeConcurso: { contains: search, mode: 'insensitive' } },
        { codigoCargo: { contains: search, mode: 'insensitive' } },
        { tipoCargo: { is: { nombre: { contains: search, mode: 'insensitive' } } } },
        { especialidad: { is: { nombre: { contains: search, mode: 'insensitive' } } } },
      ],
    }),
  }
  const [rows, carreras] = await Promise.all([
    prisma.dimConcurso.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: MAX_ITEMS,
      include: {
        efectorRel: { select: { sigla: true } },
        tipoCargo: { select: { nombre: true } },
        especialidad: { select: { nombre: true } },
        cph: { select: { subEstado: true } },
        ceetps: { select: { subEstado: true } },
        etiquetas: { select: { etiqueta: { select: { id: true, nombre: true, color: true } } } },
      },
    }),
    prisma.dimCarreras.findMany({ select: { codigoRegistro: true, litCodReg: true } }),
  ])
  const nombreCarrera = new Map(carreras.map((c) => [c.codigoRegistro, c.litCodReg]))
  const items: NuevoCargoItem[] = rows.map((r) => ({
    concursoId: r.id,
    detalleId: r.id,
    tipo: r.tipo as Tipo,
    expediente: r.eeCreacion ?? null,
    hospital: { id: r.efector, sigla: r.efectorRel.sigla },
    puesto: r.tipoCargo?.nombre ?? null,
    especialidad: r.especialidad?.nombre ?? null,
    carrera: nombreCarrera.get(r.codigoRegistro) ?? r.codigoRegistro ?? null,
    cargo: { id: r.codigoCargo ?? r.id, codigo: r.codigoCargo, idSial: null },
    etiquetas: r.etiquetas.map((e) => e.etiqueta),
    fechaAlta: r.createdAt.toISOString(),
    estado: r.estado,
    etapa: r.etapa ?? 1,
    subEstado: (r.tipo === 'cph' ? r.cph?.subEstado : r.ceetps?.subEstado) ?? null,
    eeConcurso: r.eeConcurso ?? null,
  }))
  // Cargos creados por un alta aprobada que no tienen concurso (informativo).
  const solicitudes = await prisma.dimSolicitudAlta.findMany({
    where: { estado: 'aprobada', NOT: { cargosCreadosCodigos: { isEmpty: true } } },
    select: { expediente: true, createdAt: true, cargosCreadosCodigos: true },
    orderBy: { createdAt: 'desc' },
    take: MAX_ITEMS,
  })
  const codigosAlta = [...new Set(solicitudes.flatMap((s) => s.cargosCreadosCodigos))]
  const conConcurso = new Set(
    codigosAlta.length
      ? (await prisma.dimConcurso.findMany({ where: { codigoCargo: { in: codigosAlta } }, select: { codigoCargo: true } })).map((c) => c.codigoCargo)
      : [],
  )
  const codigosSin = codigosAlta.filter((c) => !conConcurso.has(c))
  const cargosSin = codigosSin.length
    ? await prisma.dimCargos.findMany({
        where: {
          codigoCargo: { in: codigosSin },
          ...(efector && { efector }),
        },
        include: { dimTipoCargo: { select: { nombre: true } }, dimEspecialidad: { select: { nombre: true } } },
      })
    : []
  const altaDe = new Map<string, { expediente: string | null; createdAt: Date }>()
  for (const s of solicitudes) for (const c of s.cargosCreadosCodigos) if (!altaDe.has(c)) altaDe.set(c, { expediente: s.expediente, createdAt: s.createdAt })
  const clasif = await clasificarGestionablesBulk(
    cargosSin.map((c) => ({ id: c.codigoCargo, codigoRegistro: c.codigoRegistro, literalPuesto: c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy })),
  )
  const sinConcurso: NuevoCargoSinConcurso[] = []
  for (const c of cargosSin) {
    const t = clasif.get(c.codigoCargo)
    const tipoCargo = t ? (t.toLowerCase() as Tipo) : null
    if (tipo && tipoCargo !== tipo) continue
    const puesto = c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy ?? null
    const especialidad = c.dimEspecialidad?.nombre ?? c.especialidadLegacy ?? null
    const alta = altaDe.get(c.codigoCargo)
    if (search && ![c.codigoCargo, alta?.expediente, puesto, especialidad].some((v) => v?.toLowerCase().includes(search.toLowerCase()))) continue
    sinConcurso.push({
      cargoId: c.codigoCargo,
      codigo: c.codigoCargo,
      idSial: null,
      expediente: alta?.expediente ?? null,
      hospital: c.efector ? { id: c.efector, sigla: c.efector } : null,
      puesto,
      especialidad,
      carrera: c.codigoRegistro ? nombreCarrera.get(c.codigoRegistro) ?? c.codigoRegistro : null,
      codigoRegistro: c.codigoRegistro,
      motivo: tipoCargo === null ? 'sin_tipo' : 'sin_concurso',
      fechaAlta: (alta?.createdAt ?? new Date()).toISOString(),
    })
  }
  const data = agruparNuevosCargos(items)
  return {
    data,
    sinConcurso,
    meta: { total: items.length, grupos: data.length, sinConcurso: sinConcurso.length },
  }
}
