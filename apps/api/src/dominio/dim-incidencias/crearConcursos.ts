import { Prisma, type TipoConcurso } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { esCargoNoConcursable, egFueraDeAnexoII } from '../jefaturaBase.js'
import { ESTADOS_CONCURSO_ABIERTO } from '../../shared/concursoAbierto.js'

// ─── Puente baja → concurso dim_* ────────────────────────────────────────────
// `dim_concurso` guarda el puesto y la especialidad por id (tipoCargoid / especialidadId),
// no como texto. Se resuelven por nombre dentro de la carrera.
export type Db = Prisma.TransactionClient | typeof prisma

export async function resolverTipoCargoEspecialidad(
  db: Db,
  codigoRegistro: string,
  literalPuesto?: string | null,
  especialidad?: string | null,
): Promise<{ tipoCargoid: number | null; especialidadId: number | null }> {
  const nombre = literalPuesto?.trim()
  if (!nombre) return { tipoCargoid: null, especialidadId: null }
  const tipo = await db.dimTiposCargos.findFirst({
    where:  { codigoRegistro, nombre: { equals: nombre, mode: 'insensitive' } },
    select: { id: true },
  })
  if (!tipo) return { tipoCargoid: null, especialidadId: null }
  const esp = especialidad?.trim()
    ? await db.dimEspecialidades.findFirst({
        where:  { tipoCargoid: tipo.id, nombre: { equals: especialidad.trim(), mode: 'insensitive' } },
        select: { id: true },
      })
    : null
  return { tipoCargoid: tipo.id, especialidadId: esp?.id ?? null }
}

/**
 * B-17: al registrar una baja que genera concurso, el flujo legacy crea `concursos` pero nada
 * en `dim_concurso`, así que el concurso no aparecía en la pestaña Concurso (modelo dim_*).
 * Crea el DimConcurso (+ hijo CPH/CEETPS según `dim_gestionables`) en la misma transacción.
 * Devuelve null si la carrera no es gestionable o si ya hay un concurso abierto del cargo.
 */
export interface DatosConcursoDesdeBaja {
  cargoId: string
  cargoCodigo: string | null
  codigoRegistroId: string | null
  hospitalSigla: string
  eeBaja?: string | null
  fechaBaja?: Date | null
  especialidad?: string | null
  literalPuesto?: string | null
  observaciones?: string | null
  /** 'baja' (default) o 'nuevo_cargo' para altas aprobadas */
  motivoOrigen?: string
}

/** Carrera efectiva (CR 22 → 37) y tipo de concurso de un CR; null si no es gestionable. */
export async function resolverCarreraGestionable(tx: Prisma.TransactionClient, codigoRegistroId: string | null) {
  if (!codigoRegistroId) return null
  const cr = await tx.codigoRegistro.findUnique({ where: { id: codigoRegistroId }, select: { codigo: true } })
  if (!cr) return null
  const codigoRegistro = cr.codigo === '22' ? '37' : cr.codigo // CR 22 es duplicado del 37
  const gestionable = await tx.dimGestionables.findUnique({ where: { codigoRegistro } })
  if (!gestionable?.tipoConcurso) return null
  return { codigoRegistro, tipo: gestionable.tipoConcurso.toLowerCase() as TipoConcurso }
}

/**
 * Versión por lote de `crearDimConcursoDesdeBaja` para altas aprobadas con N cargos: resuelve carrera,
 * tipo, cargos gemelos y concursos abiertos UNA vez y escribe en 2 consultas (padre + hijos), sin importar N.
 * Llamar la versión individual por cada cargo hacía ~8 idas y vueltas por cargo dentro de la transacción
 * (el N+1 que ya produjo "Transaction not found" contra Neon). Devuelve la cantidad de concursos creados.
 */
export async function crearDimConcursosParaCargosTx(
  tx: Prisma.TransactionClient,
  cargos: { cargoId: string; cargoCodigo: string | null }[],
  datos: Omit<DatosConcursoDesdeBaja, 'cargoId' | 'cargoCodigo'>,
): Promise<number> {
  // Jefaturas ENF-J/TEC-J/SGAII-J/EG-J se designan; los EG de ejecución solo se concursan si el puesto está en el Anexo II.
  cargos = cargos.filter((c) => !esCargoNoConcursable(c.cargoCodigo) && !egFueraDeAnexoII(c.cargoCodigo, datos.literalPuesto))
  if (cargos.length === 0) return 0
  const carrera = await resolverCarreraGestionable(tx, datos.codigoRegistroId)
  if (!carrera) return 0
  const { codigoRegistro, tipo } = carrera

  const codigos = cargos.map((c) => c.cargoCodigo).filter((c): c is string => !!c)
  const gemelos = await tx.dimCargos.findMany({
    where: { OR: [{ cargoIdSistema: { in: cargos.map((c) => c.cargoId) } }, ...(codigos.length ? [{ codigoCargo: { in: codigos } }] : [])] },
    select: { cargoIdSistema: true, codigoCargo: true, tipoCargoid: true, especialidadId: true },
  })
  const gemeloDe = (c: { cargoId: string; cargoCodigo: string | null }) =>
    gemelos.find((g) => g.cargoIdSistema === c.cargoId) ?? (c.cargoCodigo ? gemelos.find((g) => g.codigoCargo === c.cargoCodigo) : undefined)

  const codigosCargo = cargos.map((c) => gemeloDe(c)?.codigoCargo ?? c.cargoCodigo).filter((c): c is string => !!c)
  const abiertos = new Set(
    codigosCargo.length
      ? (await tx.dimConcurso.findMany({
          where: { codigoCargo: { in: codigosCargo }, estado: { in: [...ESTADOS_CONCURSO_ABIERTO] } },
          select: { codigoCargo: true },
        })).map((a) => a.codigoCargo)
      : [],
  )

  // Puesto/especialidad por nombre: solo se resuelven (una vez) si algún cargo no tiene gemelo con tipo.
  let idsPorNombre: { tipoCargoid: number | null; especialidadId: number | null } | null = null
  const filas: Prisma.DimConcursoCreateManyInput[] = []
  const yaEnLote = new Set<string>()
  for (const c of cargos) {
    const gemelo = gemeloDe(c)
    const codigoCargo = gemelo?.codigoCargo ?? c.cargoCodigo ?? null
    if (codigoCargo) {
      if (abiertos.has(codigoCargo) || yaEnLote.has(codigoCargo)) continue
      yaEnLote.add(codigoCargo)
    }
    if (!gemelo?.tipoCargoid && !idsPorNombre) {
      idsPorNombre = await resolverTipoCargoEspecialidad(tx, codigoRegistro, datos.literalPuesto, datos.especialidad)
    }
    const ids = gemelo?.tipoCargoid ? { tipoCargoid: gemelo.tipoCargoid, especialidadId: gemelo.especialidadId } : idsPorNombre!
    filas.push({
      tipo,
      motivoOrigen:   datos.motivoOrigen ?? 'baja',
      efector:        datos.hospitalSigla,
      codigoRegistro,
      tipoCargoid:    ids.tipoCargoid,
      especialidadId: ids.especialidadId,
      codigoCargo,
      eeBaja:         datos.eeBaja ?? null,
      observaciones:  datos.observaciones ?? null,
      estado:         'no_iniciado',
    })
  }
  if (filas.length === 0) return 0

  const creados = await tx.dimConcurso.createManyAndReturn({ data: filas, select: { id: true } })
  const hijos = creados.map((r) => ({ concursoId: r.id, fechaBaja: datos.fechaBaja ?? null }))
  if (tipo === 'cph') await tx.dimConcursoCph.createMany({ data: hijos })
  else await tx.dimConcursoCeetps.createMany({ data: hijos })
  return creados.length
}

