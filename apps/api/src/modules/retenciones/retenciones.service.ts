import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import {
  esConduccionPorPrefijo,
  esConduccionPorLiteral,
} from '../../shared/codigoCargo.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import { esSituacionRetencion, esSituacionComision } from '../../shared/situacionRevista.js'
import { diasRestantesHasta } from '../../shared/diasRestantes.js'
import { codigoReemplazo, tipoOrigenReemplazo } from '../../shared/codigoReemplazo.js'
import type { RegistrarRetencionBody, TitularCesaBody, RenovarPeriodoBody } from './retenciones.schema.js'

// B-16: todo sobre dim_cargos (PK codigo_cargo), dim_actividad_hechos (fecha_hasta null = abierta),
// dim_puestos (por id_sial_rol) y dim_personas (por cuil). Sin tablas legacy (cargos/ocupaciones/personas).

type TxClient = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>

const LOTE = 5000
const SITUACION_RETENCION = 'retencion de cargo'

const include = {
  dimCarrera: true,
  dimTipoCargo: true,
  dimEspecialidad: true,
  dimEfector: true,
} satisfies Prisma.DimCargosInclude

type CargoDim = Prisma.DimCargosGetPayload<{ include: typeof include }>

async function enLotes<T, R>(items: T[], fn: (lote: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += LOTE) out.push(...(await fn(items.slice(i, i + LOTE))))
  return out
}

const literalDe = (c: { dimTipoCargo?: { nombre: string } | null; literalPuestoLegacy: string | null }): string | null =>
  c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy ?? null

function esCargoDeConduccion(cargo: { codigoCargo: string; dimTipoCargo?: { nombre: string } | null; literalPuestoLegacy: string | null }): boolean {
  if (esConduccionPorPrefijo(cargo.codigoCargo)) return true
  return esConduccionPorLiteral(literalDe(cargo))
}

// Estado de dim_cargos -> vocabulario EstadoCargo que consume el front.
function estadoFront(estado: string | null): 'vigente' | 'no_vigente' | 'validacion_vacante' {
  if (estado === DIM_CARGO_ESTADO.VIGENTE) return 'vigente'
  if (estado === DIM_CARGO_ESTADO.EN_VALIDACION) return 'validacion_vacante'
  return 'no_vigente'
}

const tipoOrigenFront = (t: string | null): 'R' | 'TTR' | null => (t === 'R' || t === 'TTR' ? t : null)

// Prefijo del código YA asignado al cargo (sin el número final).

async function cargosPorCodigo(tx: TxClient, codigos: string[]): Promise<CargoDim[]> {
  const unicos = [...new Set(codigos)]
  return enLotes(unicos, (lote) => tx.dimCargos.findMany({ where: { codigoCargo: { in: lote } }, include }))
}

async function personasPorCuil(tx: TxClient, cuils: string[]): Promise<Map<string, string | null>> {
  const unicos = [...new Set(cuils)]
  const rows = await enLotes(unicos, (lote) =>
    tx.dimPersonas.findMany({ where: { cuil: { in: lote } }, select: { cuil: true, apellidoNombre: true } }),
  )
  return new Map(rows.map((p) => [p.cuil, p.apellidoNombre]))
}

async function puestosPorRol(tx: TxClient, roles: string[]) {
  const unicos = [...new Set(roles)]
  const rows = await enLotes(unicos, (lote) =>
    tx.dimPuestos.findMany({
      where: { idSialRol: { in: lote } },
      select: { idSialRol: true, descRep: true, codRep: true, jcat: true, puestoHasta: true },
    }),
  )
  return new Map(rows.map((p) => [p.idSialRol, p]))
}

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null)

// R-01: cargo de ejecución distinto del que se quiere retener (el que impide retener ejecución).
const otraEjecucion = (codigoCargo: string, otros: CargoDim[]): CargoDim | undefined =>
  otros.find((c) => c.codigoCargo !== codigoCargo && !esCargoDeConduccion(c))

// ─── S18-4: registrar retención — genera el cargo remplazante (R) ───────────
// Núcleo reutilizable dentro de una transacción (lo usa también el alta por baja
// con motivo retencion_de_cargo).
export async function registrarRetencionTx(tx: TxClient, body: RegistrarRetencionBody) {
  const cargo = await tx.dimCargos.findUnique({ where: { codigoCargo: body.codigoCargo }, include })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')

  const actividad = await tx.dimActividadHechos.findFirst({
    where: { codigoCargo: cargo.codigoCargo, fechaHasta: null },
  })
  if (!actividad) throw AppError.conflict('El cargo no tiene una ocupación activa para retener')

  const conduccion = esCargoDeConduccion(cargo)
  // Remplazante: TTR (…-TTR) en conducción, R (R-…) en el resto. La conducción se identifica por el prefijo/literal del cargo.
  const tipoOrigen = tipoOrigenReemplazo(cargo.codigoCargo, conduccion)
  if (conduccion && (!body.periodoDesde || !body.periodoHasta)) {
    throw AppError.badRequest('periodoDesde y periodoHasta son obligatorios para retener un cargo de conducción')
  }
  const cargoBaseCodigo = cargo.cargoBaseCodigo ?? cargo.codigoCargo

  // Revalidar dentro de la transacción para achicar la ventana de carrera entre dos POST simultáneos.
  // Un remplazante vigente y OCUPADO impide retener de nuevo. Si está vacante (p. ej. lo creó la Carga Semanal al ver
  // la retención en el padrón) se reusa: la retención se registra y el concurso va sobre ese mismo cargo.
  const remplazanteExistente = await tx.dimCargos.findFirst({
    where: { cargoRetenidoCodigo: cargo.codigoCargo, estado: DIM_CARGO_ESTADO.VIGENTE },
    select: { codigoCargo: true },
  })
  if (remplazanteExistente) {
    const ocupado = await tx.dimActividadHechos.findFirst({ where: { codigoCargo: remplazanteExistente.codigoCargo, fechaHasta: null }, select: { id: true } })
    if (ocupado) throw AppError.conflict(`El cargo ya tiene un remplazante ocupado (${remplazanteExistente.codigoCargo}) — no se puede retener dos veces`)
  }

  // R-01: no se retiene ejecución si la persona ya tiene otra ejecución activa (corresponde una baja).
  if (!conduccion && actividad.cuil) {
    const otras = await tx.dimActividadHechos.findMany({
      where: { cuil: actividad.cuil, fechaHasta: null, codigoCargo: { not: cargo.codigoCargo } },
      select: { codigoCargo: true },
    })
    const codigos = otras.map((o) => o.codigoCargo).filter((c): c is string => !!c)
    if (codigos.length > 0) {
      const cargosOtros = await cargosPorCodigo(tx, codigos)
      if (otraEjecucion(cargo.codigoCargo, cargosOtros)) {
        throw AppError.conflict(
          'La persona ya tiene otro cargo de ejecución activo — no puede retener ejecución con ejecución, corresponde una baja',
        )
      }
    }
  }

  await tx.dimActividadHechos.update({
    where: { id: actividad.id },
    data: {
      situacionRevista: SITUACION_RETENCION,
      srDocRespaldo: body.srDocRespaldo,
      srComentario: body.srComentario ?? null,
    },
  })

  // El remplazante lleva el mismo código del cargo retenido con R- adelante (CPH-P-04500 -> R-CPH-P-04500),
  // decisión de Jorge del 10/12/2026. Si ese R- ya existe de una retención anterior y quedó sin ocupante, se reusa.
  const codigoCargo = remplazanteExistente?.codigoCargo ?? codigoRemplazante(cargo.codigoCargo, conduccion)
  const datosRemplazante = {
      codigoRegistro: cargo.codigoRegistro,
      tipoCargoid: cargo.tipoCargoid,
      especialidadId: cargo.especialidadId,
      efector: cargo.efector,
      modalidad: cargo.modalidad,
      jornadaEnfermeria: cargo.jornadaEnfermeria,
      literalPuestoLegacy: cargo.literalPuestoLegacy,
      especialidadLegacy: cargo.especialidadLegacy,
      estado: DIM_CARGO_ESTADO.VIGENTE,
      // Remplazante recién creado, vigente sin ocupante ni concurso todavía.
      subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
      tipoOrigen,
      cargoRetenidoCodigo: cargo.codigoCargo,
      cargoBaseCodigo,
      ...(conduccion && {
        periodoDesde: new Date(body.periodoDesde!),
        periodoHasta: new Date(body.periodoHasta!),
      }),
  }
  const previo = await tx.dimCargos.findUnique({ where: { codigoCargo } })
  if (previo) {
    // En uso = tiene ocupante o es el remplazante de OTRO cargo. Vacante y del mismo cargo retenido, se reusa.
    const ocupado = await tx.dimActividadHechos.findFirst({ where: { codigoCargo, fechaHasta: null }, select: { id: true } })
    if (ocupado || (previo.cargoRetenidoCodigo && previo.cargoRetenidoCodigo !== cargo.codigoCargo)) {
      throw AppError.conflict(`Ya existe el cargo de remplazo ${codigoCargo} y está en uso`)
    }
  }
  const remplazante = previo
    ? await tx.dimCargos.update({ where: { codigoCargo }, data: datosRemplazante, include })
    : await tx.dimCargos.create({ data: { codigoCargo, ...datosRemplazante }, include })
  return { remplazante, cadena: await getCadenaRetencionTx(tx, cargoBaseCodigo) }
}

export async function registrarRetencionService(body: RegistrarRetencionBody) {
  return prisma.$transaction((tx) => registrarRetencionTx(tx as TxClient, body), { timeout: 20000 })
}

// ─── S18-4: consultar la cadena completa de un cargo ────────────────────────
export async function getCadenaRetencionService(codigoCargo: string) {
  const cargo = await prisma.dimCargos.findUnique({ where: { codigoCargo } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  return getCadenaRetencionTx(prisma, cargo.cargoBaseCodigo ?? cargo.codigoCargo)
}

async function getCadenaRetencionTx(tx: TxClient, cargoBaseCodigo: string) {
  const cargos = await tx.dimCargos.findMany({
    where: { OR: [{ codigoCargo: cargoBaseCodigo }, { cargoBaseCodigo }] },
    include: { dimTipoCargo: true },
  })
  const abiertas = await tx.dimActividadHechos.findMany({
    where: { codigoCargo: { in: cargos.map((c) => c.codigoCargo) }, fechaHasta: null },
    select: { codigoCargo: true, cuil: true },
  })
  const ocupante = new Map<string, string>()
  for (const a of abiertas) if (a.codigoCargo && a.cuil && !ocupante.has(a.codigoCargo)) ocupante.set(a.codigoCargo, a.cuil)
  const nombres = await personasPorCuil(tx, [...ocupante.values()])

  const nodos = []
  // visitados: guarda contra ciclos (no deberían existir).
  const visitados = new Set<string>()
  let actual = cargos.find((c) => c.codigoCargo === cargoBaseCodigo)
  while (actual && !visitados.has(actual.codigoCargo)) {
    visitados.add(actual.codigoCargo)
    const cuil = ocupante.get(actual.codigoCargo)
    nodos.push({
      codigoCargo: actual.codigoCargo,
      codigo: actual.codigoCargo,
      literalPuesto: literalDe(actual),
      tipoOrigen: tipoOrigenFront(actual.tipoOrigen),
      estado: estadoFront(actual.estado),
      estaOcupado: !!cuil,
      ocupanteNombre: cuil ? (nombres.get(cuil) ?? undefined) : undefined,
      ocupanteCuil: cuil,
      periodoDesde: iso(actual.periodoDesde),
      periodoHasta: iso(actual.periodoHasta),
      cargoRetenidoCodigo: actual.cargoRetenidoCodigo,
    })
    // Si hubiera más de un remplazante para el mismo nodo, preferir el vigente.
    const siguientes = cargos.filter((c) => c.cargoRetenidoCodigo === actual!.codigoCargo)
    actual = siguientes.find((c) => c.estado === DIM_CARGO_ESTADO.VIGENTE) ?? siguientes[0]
  }
  return { cargoBaseCodigo, nodos }
}

// ─── Validación de retenciones: personas con 2+ cargos activos simultáneos
// sin que ninguno esté ya formalizado como retención ni comisión ─────────────
// Escalafones que NO entran en la lógica de retención: DOCENCIAS y RESIDENCIAS.
// Una persona puede tener su cargo asistencial + docencias y/o una residencia
// en paralelo sin que sea una retención. Se excluyen del conteo de "cargos
// simultáneos" y de lo que se muestra.
const esEscalafonNoRetenible = (nombre: string | null | undefined): boolean => {
  const n = (nombre ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  return n.includes('docente') || n.includes('residente')
}

// Suplente de guardia: NO es un cargo activo retenible. Se identifica por la
// repartición del cargo (descripcion_repa) que termina en "SUP. GUARDIA" /
// "SUP. DE GUARDIA" (con variantes de mayúsculas/guiones/acentos).
const esSuplenteDeGuardia = (descripcionRepa: string | null | undefined): boolean => {
  const d = (descripcionRepa ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  // Mismo criterio que el LIKE '%sup%guardia%' de la query de conteo.
  return /sup.*guardia/.test(d)
}

// Una actividad NO cuenta para retención si su cargo es de carrera docente/residente
// (07 Docentes, 24 Residencias) o es un suplente de guardia (dim_puestos.desc_rep).
const cargoNoRetenible = (
  cargo: { codigoRegistro: string | null; dimCarrera?: { escalafon: string | null } | null },
  descRep: string | null | undefined,
): boolean =>
  cargo.codigoRegistro === '07' ||
  cargo.codigoRegistro === '24' ||
  esEscalafonNoRetenible(cargo.dimCarrera?.escalafon) ||
  esSuplenteDeGuardia(descRep)

export async function listValidacionRetencionesService() {
  // Precandidatos: cuils con 2+ actividades abiertas (de cualquier tipo). El filtrado real
  // (excluir no-retenibles + deduplicar) se hace en JS para que el conteo y lo que se muestra
  // usen EXACTAMENTE el mismo criterio.
  const rows = await prisma.$queryRaw<{ cuil: string }[]>`
    SELECT cuil
    FROM dim_actividad_hechos
    WHERE fecha_hasta IS NULL AND cuil IS NOT NULL AND codigo_cargo IS NOT NULL
    GROUP BY cuil
    HAVING count(*) > 1
  `
  const cuils = rows.map((r) => r.cuil)
  if (cuils.length === 0) return []

  const actividades = await enLotes(cuils, (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { cuil: { in: lote }, fechaHasta: null, codigoCargo: { not: null } },
      select: { id: true, cuil: true, codigoCargo: true, situacionRevista: true, idSialRol: true },
    }),
  )
  const cargos = new Map((await cargosPorCodigo(prisma, actividades.map((a) => a.codigoCargo!))).map((c) => [c.codigoCargo, c]))
  const puestos = await puestosPorRol(prisma, actividades.map((a) => a.idSialRol))
  const nombres = await personasPorCuil(prisma, cuils)

  const porCuil = new Map<string, typeof actividades>()
  for (const a of actividades) {
    const arr = porCuil.get(a.cuil!) ?? []
    arr.push(a)
    porCuil.set(a.cuil!, arr)
  }

  const resultado = []
  for (const [cuil, acts] of porCuil) {
    // 1) Excluir actividades no retenibles (docente/residente/suplente guardia).
    const retenibles = acts.filter((a) => {
      const cargo = cargos.get(a.codigoCargo!)
      if (!cargo) return false
      return !cargoNoRetenible(cargo, puestos.get(a.idSialRol)?.descRep)
    })
    // 2) Deduplicar: en la misma repartición + mismo puesto, un registro CON jefatura y otro SIN
    //    jefatura son el MISMO cargo (dos ids SIAL, uno lleva la jefatura). Se descarta el sin-jefatura.
    const tieneJefatura = (a: (typeof acts)[number]) => {
      const j = puestos.get(a.idSialRol)?.jcat?.trim()
      return !!j && j !== '0'
    }
    const porGrupo = new Map<string, typeof retenibles>()
    for (const a of retenibles) {
      const key = `${puestos.get(a.idSialRol)?.codRep ?? ''}|${literalDe(cargos.get(a.codigoCargo!)!) ?? ''}`
      const arr = porGrupo.get(key) ?? []
      arr.push(a)
      porGrupo.set(key, arr)
    }
    const ocultar = new Set<number>()
    for (const grupo of porGrupo.values()) {
      if (grupo.length < 2) continue
      const sinJefatura = grupo.filter((a) => !tieneJefatura(a))
      if (grupo.some(tieneJefatura) && sinJefatura.length > 0) for (const a of sinJefatura) ocultar.add(a.id)
    }
    const unicos = retenibles.filter((a) => !ocultar.has(a.id))
    // 3) Caso de retención: quedan 2+ cargos retenibles únicos y ninguno ya formalizado como retención/comisión.
    const yaFormalizado = unicos.some((a) => esSituacionRetencion(a.situacionRevista) || esSituacionComision(a.situacionRevista))
    if (unicos.length < 2 || yaFormalizado) continue
    // R-01 mira TODAS las actividades abiertas, incluidas las que este listado oculta.
    const todos = acts.flatMap((a) => cargos.get(a.codigoCargo!) ?? [])
    resultado.push({
      persona: { id: cuil, apellidoNombre: nombres.get(cuil) ?? null, cuil },
      cargos: unicos.map((a) => {
        const c = cargos.get(a.codigoCargo!)!
        const otro = esCargoDeConduccion(c) ? undefined : otraEjecucion(c.codigoCargo, todos)
        return {
          motivoBloqueo: otro
            ? `Tiene otro cargo de ejecución activo (${otro.codigoCargo}): corresponde una baja`
            : null,
          codigoCargo: c.codigoCargo,
          codigo: c.codigoCargo,
          literalPuesto: literalDe(c),
          tipoOrigen: tipoOrigenFront(c.tipoOrigen),
          estado: estadoFront(c.estado),
          hospital: { sigla: c.efector ?? '', nombre: c.dimEfector?.nombre ?? c.efector ?? '' },
          escalafon: { nombre: c.dimCarrera?.escalafon ?? '' },
          situacionRevista: a.situacionRevista,
        }
      }),
    })
  }
  return resultado.sort((x, y) => (x.persona.apellidoNombre ?? '').localeCompare(y.persona.apellidoNombre ?? ''))
}

// Fecha de vencimiento (fin) de un cargo, según la regla de negocio:
//  - Cargos de JEFATURA/CONDUCCIÓN (CPH y demás): vencen a los 4 AÑOS de la
//    fecha de inicio (renovable, pero esa es la fecha final). El CARGO_HASTA
//    del SIAL para estos suele venir con el centinela 01/01/4000, que no sirve.
//  - Cargos que NO son jefatura: se usa el CARGO_HASTA genuino del padrón
//    (cargoHastaFecha) — salvo que sea el centinela año >= 3000 → no vence.
// El SIAL usa 01/01/4000 (año >= 3000) como "permanente / sin fin".
const ISO = (d: Date): string => d.toISOString().slice(0, 10)
const esCentinela = (d: Date | null | undefined): boolean => !!d && d.getUTCFullYear() >= 3000
const normLit = (s: string | null | undefined): string =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()

// Puestos que NO vencen aunque sean de conducción: Director, Director General,
// Sub-Director, Vicedirector (cargos de dirección permanentes). Los cargos de
// PLANTA tampoco vencen, pero eso ya se cubre porque no son conducción.
function esCargoSinVencimiento(literalPuesto: string | null | undefined): boolean {
  const lit = normLit(literalPuesto)
  return (
    lit.includes('DIRECTOR') || // DIRECTOR (01), DIRECTOR GENERAL, SUB-DIRECTOR
    lit.includes('VICEDIRECTOR') ||
    lit.includes('DE PLANTA') || // "... DE PLANTA" (por si se marcara conducción)
    lit.includes('PLANTA')
  )
}

function fechaVencimiento(args: {
  esConduccion: boolean
  literalPuesto: string | null
  cargoDesdeFecha: Date | null
  cargoHastaFecha: Date | null
  periodoHasta: Date | null
}): string | null {
  const { esConduccion, literalPuesto, cargoDesdeFecha, cargoHastaFecha, periodoHasta } = args

  // Excepción de negocio: Director/Subdirector/Vicedirector y cargos de planta
  // no vencen, aunque la detección los tome como conducción.
  if (esCargoSinVencimiento(literalPuesto)) return null

  // Jefatura/conducción: prioridad al período ya cargado (TTR renovado); si no,
  // inicio + 4 años. Si no hay fecha de inicio, no se puede calcular.
  if (esConduccion) {
    if (periodoHasta && !esCentinela(periodoHasta)) return ISO(periodoHasta)
    if (cargoDesdeFecha) {
      const fin = new Date(cargoDesdeFecha)
      fin.setUTCFullYear(fin.getUTCFullYear() + 4)
      return ISO(fin)
    }
    return null
  }

  // No jefatura: CARGO_HASTA genuino (descartando el centinela).
  if (cargoHastaFecha && !esCentinela(cargoHastaFecha)) return ISO(cargoHastaFecha)
  if (periodoHasta && !esCentinela(periodoHasta)) return ISO(periodoHasta)
  return null
}

// ─── Listado de cargos RETENIDOS (situación de revista = 'retencion de cargo') ──
// Una fila por persona con al menos una actividad abierta en retención: los cargos que retiene y
// el/los cargo(s) que ejerce actualmente.
export async function listRetenidosService() {
  const rows = await prisma.$queryRaw<{ cuil: string }[]>`
    SELECT DISTINCT cuil
    FROM dim_actividad_hechos
    -- Casing mezclado en la BD ('Retencion de Cargo' / 'retencion de cargo'): lower(unaccent(...)).
    WHERE fecha_hasta IS NULL AND cuil IS NOT NULL AND lower(unaccent(trim(situacion_revista))) = 'retencion de cargo'
  `
  const cuils = rows.map((r) => r.cuil)
  if (cuils.length === 0) return []

  const actividades = await enLotes(cuils, (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { cuil: { in: lote }, fechaHasta: null, codigoCargo: { not: null } },
      select: { id: true, cuil: true, codigoCargo: true, situacionRevista: true, srDocRespaldo: true, idSialRol: true, fechaDesde: true },
    }),
  )
  const cargos = new Map((await cargosPorCodigo(prisma, actividades.map((a) => a.codigoCargo!))).map((c) => [c.codigoCargo, c]))
  const puestos = await puestosPorRol(prisma, actividades.map((a) => a.idSialRol))
  const nombres = await personasPorCuil(prisma, cuils)

  const porCuil = new Map<string, typeof actividades>()
  for (const a of actividades) {
    if (!cargos.has(a.codigoCargo!)) continue
    const arr = porCuil.get(a.cuil!) ?? []
    arr.push(a)
    porCuil.set(a.cuil!, arr)
  }

  const resultado = []
  for (const [cuil, acts] of porCuil) {
    const retenidos = acts
      .filter((a) => esSituacionRetencion(a.situacionRevista))
      .map((a) => {
        const c = cargos.get(a.codigoCargo!)!
        return {
          ocupacionId: String(a.id),
          codigoCargo: c.codigoCargo,
          codigo: c.codigoCargo,
          literalPuesto: literalDe(c),
          tipoOrigen: tipoOrigenFront(c.tipoOrigen),
          hospitalSigla: c.efector ?? '',
          escalafon: c.dimCarrera?.escalafon ?? '',
          srDocRespaldo: a.srDocRespaldo,
        }
      })
    // Cargo(s) actual(es): actividades abiertas que NO están en retención.
    const cargosActuales = acts
      .filter((a) => !esSituacionRetencion(a.situacionRevista))
      .map((a) => {
        const c = cargos.get(a.codigoCargo!)!
        // Para la regla de vencimiento (jefatura → inicio + 4 años) se detecta conducción por prefijo
        // del código O por el literal del puesto.
        const esConduccion = esConduccionPorPrefijo(c.codigoCargo) || esConduccionPorLiteral(literalDe(c))
        return {
          codigoCargo: c.codigoCargo,
          codigo: c.codigoCargo,
          literalPuesto: literalDe(c),
          tipoOrigen: tipoOrigenFront(c.tipoOrigen),
          situacionRevista: a.situacionRevista,
          hospitalSigla: c.efector ?? '',
          escalafon: c.dimCarrera?.escalafon ?? '',
          esConduccion,
          venceEl: fechaVencimiento({
            esConduccion,
            literalPuesto: literalDe(c),
            cargoDesdeFecha: a.fechaDesde,
            cargoHastaFecha: puestos.get(a.idSialRol)?.puestoHasta ?? null,
            periodoHasta: c.periodoHasta,
          }),
        }
      })
    resultado.push({
      persona: { id: cuil, apellidoNombre: nombres.get(cuil) ?? null, cuil },
      retenidos,
      cargosActuales,
    })
  }
  return resultado.sort((x, y) => (x.persona.apellidoNombre ?? '').localeCompare(y.persona.apellidoNombre ?? ''))
}

// ─── S18-5: cargo + su remplazante directo, si existe ───────────────────────
export async function getCargoConRemplazanteService(codigoCargo: string) {
  const cargo = await prisma.dimCargos.findUnique({ where: { codigoCargo }, include })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  const remplazantes = await prisma.dimCargos.findMany({
    where: { cargoRetenidoCodigo: codigoCargo, estado: DIM_CARGO_ESTADO.VIGENTE },
    include,
  })
  const cargoRetenido = cargo.cargoRetenidoCodigo
    ? await prisma.dimCargos.findUnique({ where: { codigoCargo: cargo.cargoRetenidoCodigo }, include })
    : null
  return { ...cargo, remplazantes, cargoRetenido }
}

// ─── S18-9: titular cesa — el ocupante del cargo R hereda el cargo titular ──
export async function titularCesaService(body: TitularCesaBody) {
  const cargo = await prisma.dimCargos.findUnique({ where: { codigoCargo: body.codigoCargo } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  const hoy = new Date()

  return prisma.$transaction(async (tx) => {
    // Revalidar todo dentro de la transacción (misma razón que registrarRetencionTx).
    const titular = await tx.dimActividadHechos.findFirst({ where: { codigoCargo: cargo.codigoCargo, fechaHasta: null } })
    if (!titular) throw AppError.conflict('El cargo no tiene titular activo')

    // estado Vigente: si hubo un ciclo anterior puede haber un R viejo (No vigente) además del actual.
    const cargoR = await tx.dimCargos.findFirst({
      where: { cargoRetenidoCodigo: cargo.codigoCargo, tipoOrigen: { in: ['R', 'TTR'] }, estado: DIM_CARGO_ESTADO.VIGENTE },
    })
    if (!cargoR) throw AppError.notFound('El cargo no tiene un cargo R asociado')

    const ocupanteR = await tx.dimActividadHechos.findFirst({ where: { codigoCargo: cargoR.codigoCargo, fechaHasta: null } })
    if (!ocupanteR || ocupanteR.cuil !== body.ocupanteCuil) {
      throw AppError.conflict('El ocupante indicado no coincide con el ocupante activo del cargo R')
    }

    await tx.dimActividadHechos.update({ where: { id: titular.id }, data: { fechaHasta: hoy } })
    await tx.dimActividadHechos.update({ where: { id: ocupanteR.id }, data: { fechaHasta: hoy } })
    await tx.dimActividadHechos.create({
      data: {
        cuil: body.ocupanteCuil,
        codigoCargo: cargo.codigoCargo,
        // random: dos ciclos de titular-cesa el mismo día no deben repetir id_sial_rol
        idSialRol: `SISTEMA-${randomUUID().slice(0, 8)}`,
        fechaDesde: hoy,
        fechaHasta: null,
        situacionRevista: 'activo',
        srComentario: `Titular cesa — respaldo: ${body.docRespaldo}`,
      },
    })
    const cargoRActualizado = await tx.dimCargos.update({
      where: { codigoCargo: cargoR.codigoCargo },
      data: { estado: 'No vigente', subEstado: null },
    })
    // El cargo titular sigue vigente con el ex-ocupante R como ocupante vivo.
    await tx.dimCargos.update({ where: { codigoCargo: cargo.codigoCargo }, data: { subEstado: DIM_CARGO_SUB_ESTADO.OCUPADO } })
    const cargoActualizado = await tx.dimCargos.findUnique({ where: { codigoCargo: cargo.codigoCargo }, include })
    return { cargo: cargoActualizado, cargoR: cargoRActualizado }
  })
}

// ─── S19-4: renovar el período de un cargo de conducción ────────────────────
// Extiende periodo_hasta, marca periodo_renovado y fecha_renovacion, e invalida (marca como leídas)
// las notificaciones de vencimiento previas del cargo (origen_key `vencimiento_ttr:<codigo>:...`).
export async function renovarPeriodoService(codigoCargo: string, body: RenovarPeriodoBody) {
  const cargo = await prisma.dimCargos.findUnique({ where: { codigoCargo }, include })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  if (cargo.tipoOrigen !== 'R' && cargo.tipoOrigen !== 'TTR') {
    throw AppError.badRequest('Solo se puede renovar el período de un cargo remplazante (R / TTR)')
  }
  if (!esCargoDeConduccion(cargo)) {
    throw AppError.badRequest('Solo se puede renovar el período de un cargo de conducción')
  }
  if (cargo.estado !== DIM_CARGO_ESTADO.VIGENTE) {
    throw AppError.conflict('Solo se puede renovar un cargo vigente')
  }
  const nuevaFecha = new Date(body.periodoHasta)
  if (cargo.periodoHasta && nuevaFecha <= cargo.periodoHasta) {
    throw AppError.badRequest('La nueva fecha de vencimiento debe ser posterior al período actual')
  }

  return prisma.$transaction(async (tx) => {
    const actualizado = await tx.dimCargos.update({
      where: { codigoCargo },
      data: {
        periodoHasta: nuevaFecha,
        periodoRenovado: true,
        fechaRenovacion: new Date(),
        docRenovacion: body.docRespaldo,
      },
      include,
    })
    // notificaciones.origen_id es uuid y no admite un codigo_cargo: se invalida por origen_key.
    await tx.notificacion.updateMany({
      where: {
        tipo: 'vencimiento_conduccion',
        origenKey: { startsWith: `vencimiento_ttr:${codigoCargo}:` },
        leida: false,
      },
      data: { leida: true, leidaAt: new Date() },
    })
    return actualizado
  })
}

// ─── S19-9: listado de vencimientos de conducción (para la vista SGRASV) ────
// Cargos TTR vigentes con período asignado, con su ocupante, días restantes y
// nivel de urgencia. Devuelve TODOS (no solo los ≤90 días) para que el front
// pueda filtrar por urgencia; el orden es por fecha de vencimiento ascendente
// (lo más urgente primero). La urgencia usa los mismos umbrales que las
// notificaciones automáticas (materializarAlertasVencimiento).
function urgenciaDeDias(dias: number): 'ok' | 'aviso' | 'recordatorio' | 'critico' | 'vencido' {
  if (dias < 0) return 'vencido'
  if (dias <= 0) return 'critico'
  if (dias <= 30) return 'recordatorio'
  if (dias <= 90) return 'aviso'
  return 'ok'
}

export async function listVencimientosService() {
  // Vigila los remplazantes R de conducción con período asignado.
  const cargos = await prisma.dimCargos.findMany({
    where: { estado: DIM_CARGO_ESTADO.VIGENTE, tipoOrigen: { in: ['R', 'TTR'] }, periodoHasta: { not: null } },
    include,
    orderBy: { periodoHasta: 'asc' },
  })
  const abiertas = await enLotes(cargos.map((c) => c.codigoCargo), (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { codigoCargo: { in: lote }, fechaHasta: null },
      select: { codigoCargo: true, cuil: true },
    }),
  )
  const ocupante = new Map<string, string>()
  for (const a of abiertas) if (a.codigoCargo && a.cuil && !ocupante.has(a.codigoCargo)) ocupante.set(a.codigoCargo, a.cuil)
  const nombres = await personasPorCuil(prisma, [...ocupante.values()])

  const hoy = new Date()
  return cargos.map((c) => {
    const diasRestantes = diasRestantesHasta(c.periodoHasta!, hoy)
    const cuil = ocupante.get(c.codigoCargo)
    return {
      codigoCargo: c.codigoCargo,
      codigo: c.codigoCargo,
      literalPuesto: literalDe(c),
      hospitalSigla: c.efector ?? '',
      ocupanteNombre: cuil ? (nombres.get(cuil) ?? undefined) : undefined,
      ocupanteCuil: cuil,
      periodoHasta: iso(c.periodoHasta)!,
      diasRestantes,
      urgencia: urgenciaDeDias(diasRestantes),
      periodoRenovado: c.periodoRenovado,
    }
  })
}

/** Código del cargo de remplazo: R-<código> (CPH-P-04500 -> R-CPH-P-04500), o <código>-TTR en conducción. */
export function codigoRemplazante(codigoRetenido: string, conduccion?: boolean): string {
  return codigoReemplazo(codigoRetenido, conduccion)
}
