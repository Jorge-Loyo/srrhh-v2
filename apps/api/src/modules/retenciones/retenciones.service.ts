import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import {
  esConduccionPorPrefijo,
  esConduccionPorLiteral,
  prefijoDeCargo,
  prefijoRemplazante,
  siguienteCodigoCargo,
} from '../../shared/codigoCargo.js'
import { esSituacionRetencion, esSituacionComision } from '../../shared/situacionRevista.js'
import { diasRestantesHasta } from '../../shared/diasRestantes.js'
import type { RegistrarRetencionBody, TitularCesaBody, RenovarPeriodoBody } from './retenciones.schema.js'

const include = {
  hospital: true,
  escalafon: true,
  codigoRegistro: true,
} satisfies Prisma.CargoInclude

function esCargoDeConduccion(cargo: { codigo: string | null; literalPuesto: string | null }): boolean {
  if (cargo.codigo) return esConduccionPorPrefijo(cargo.codigo)
  return esConduccionPorLiteral(cargo.literalPuesto)
}

// Prefiere el prefijo del código YA asignado al cargo (misma lógica que usa
// scripts/backfill_cadenas_retencion.mjs) en vez de recalcularlo desde
// escalafón/unificador/agrupador — esos campos pueden haberse editado o
// mapeado distinto históricamente y dar un prefijo distinto al que el cargo
// realmente tiene en su código (ej. remplazante CPH-POF-R-… sobre un cargo
// cuyo código real es CPH-J-POF-…). Solo cae al cálculo si no hay código
// (cargos legacy sin codificar).
function prefijoDelCargo(cargo: {
  codigo: string | null
  escalafon: { nombre: string }
}): string {
  if (cargo.codigo) return cargo.codigo.replace(/-\d{6}$/, '')
  return prefijoDeCargo({
    escalafon: cargo.escalafon.nombre,
  })
}

// ─── S18-4: registrar retención — genera el cargo remplazante (R o TTR) ─────
export async function registrarRetencionService(body: RegistrarRetencionBody) {
  const cargo = await prisma.cargo.findUnique({ where: { id: body.cargoId }, include })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')

  const ocupacionActiva = await prisma.ocupacion.findFirst({
    where: { cargoId: cargo.id, hasta: null },
    include: { persona: true },
  })
  if (!ocupacionActiva) throw AppError.conflict('El cargo no tiene una ocupación activa para retener')

  const conduccion = esCargoDeConduccion(cargo)
  // TTR ya no existe — todo remplazante es R. La conducción se identifica
  // por el prefijo/literal del cargo (R-CPH-J-*, ENF-J-*, etc.).
  const tipoOrigen = 'R'

  if (conduccion && (!body.periodoDesde || !body.periodoHasta)) {
    throw AppError.badRequest('periodoDesde y periodoHasta son obligatorios para retener un cargo de conducción')
  }

  const cargoBaseId = cargo.cargoBaseId ?? cargo.id

  return prisma.$transaction(async (tx) => {
    // Revalidar dentro de la transacción (no solo antes) para achicar la
    // ventana de carrera entre dos POST simultáneos sobre el mismo cargo.
    const remplazanteExistente = await tx.cargo.findFirst({
      where: { cargoRetenidoId: cargo.id, estado: 'vigente' },
    })
    if (remplazanteExistente) {
      throw AppError.conflict('El cargo ya tiene un remplazante vigente — no se puede retener dos veces')
    }

    // R-01: no se puede retener un cargo de ejecución si la persona ya tiene
    // otro cargo de ejecución activo simultáneamente — en ese caso
    // corresponde una baja del cargo anterior, no una retención.
    if (!conduccion) {
      const otrasActivas = await tx.ocupacion.findMany({
        where: { personaId: ocupacionActiva.personaId, hasta: null, cargoId: { not: cargo.id } },
        include: { cargo: true },
      })
      const otraEjecucion = otrasActivas.find((o) => !esCargoDeConduccion(o.cargo))
      if (otraEjecucion) {
        throw AppError.conflict(
          'La persona ya tiene otro cargo de ejecución activo — no puede retener ejecución con ejecución, corresponde una baja'
        )
      }
    }

    await tx.ocupacion.update({
      where: { id: ocupacionActiva.id },
      data: {
        situacionRevista: 'retencion de cargo',
        srDocRespaldo: body.srDocRespaldo,
        srComentario: body.srComentario ?? null,
      },
    })

    const prefijo = prefijoRemplazante(prefijoDelCargo(cargo), tipoOrigen)
    const codigo = await siguienteCodigoCargo(prefijo, tx)

    const remplazante = await tx.cargo.create({
      data: {
        idSial: `SISTEMA-${randomUUID().slice(0, 8)}`,
        codigo,
        hospitalId: cargo.hospitalId,
        escalafonId: cargo.escalafonId,
        puestoCargoId: cargo.puestoCargoId,
        especialidadPuestoId: cargo.especialidadPuestoId,
        codigoRegistroId: cargo.codigoRegistroId,
        literalPuesto: cargo.literalPuesto,
        regimen: cargo.regimen,
        codigoRepa: cargo.codigoRepa,
        estado: 'vigente',
        estadoDesde: new Date(),
        // Cargo remplazante recién creado, vigente sin ocupante ni concurso
        // todavía (lo concursa/designa el flujo siguiente) -> 'vacante'.
        subEstado: 'vacante',
        tipoOrigen,
        cargoRetenidoId: cargo.id,
        cargoBaseId,
        ...(conduccion && {
          periodoDesde: new Date(body.periodoDesde!),
          periodoHasta: new Date(body.periodoHasta!),
        }),
      },
      include,
    })

    return { remplazante, cadena: await getCadenaRetencionTx(tx, cargoBaseId) }
  })
}

// ─── S18-4: consultar la cadena completa de un cargo ────────────────────────
export async function getCadenaRetencionService(cargoId: string) {
  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')

  const cargoBaseId = cargo.cargoBaseId ?? cargo.id
  return getCadenaRetencionTx(prisma, cargoBaseId)
}

type TxClient = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>

async function getCadenaRetencionTx(tx: TxClient, cargoBaseId: string) {
  const cargos = await tx.cargo.findMany({
    where: { OR: [{ id: cargoBaseId }, { cargoBaseId }] },
    include: { ocupaciones: { where: { hasta: null }, include: { persona: true } } },
  })

  const nodos = []
  // visitados: guarda contra ciclos (no deberían existir, pero un recorrido
  // sin protección puede colgar el proceso — Node es single-threaded y este
  // while no tiene ningún await adentro).
  const visitados = new Set<string>()
  let actual = cargos.find((c) => c.id === cargoBaseId)
  while (actual && !visitados.has(actual.id)) {
    visitados.add(actual.id)
    const ocup = actual.ocupaciones[0]
    nodos.push({
      id: actual.id,
      codigo: actual.codigo,
      literalPuesto: actual.literalPuesto,
      tipoOrigen: actual.tipoOrigen as 'R' | 'TTR' | null,
      estado: actual.estado,
      estaOcupado: actual.ocupaciones.length > 0,
      ocupanteNombre: ocup?.persona.apellidoNombre,
      ocupanteCuil: ocup?.persona.cuil,
      periodoDesde: actual.periodoDesde?.toISOString().slice(0, 10) ?? null,
      periodoHasta: actual.periodoHasta?.toISOString().slice(0, 10) ?? null,
      cargoRetenidoId: actual.cargoRetenidoId,
    })
    // Si por algún motivo hay más de un remplazante para el mismo nodo
    // (no debería, registrarRetencionService lo previene), preferir el
    // vigente en vez de uno viejo elegido arbitrariamente.
    const siguientes = cargos.filter((c) => c.cargoRetenidoId === actual!.id)
    actual = siguientes.find((c) => c.estado === 'vigente') ?? siguientes[0]
  }

  return { cargoBaseId, nodos }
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

// Una ocupación NO cuenta para retención si su cargo es de escalafón no
// retenible (docente/residente) o es un suplente de guardia.
const ocupacionNoRetenible = (cargo: {
  escalafon: { nombre: string }
  descripcionRepa?: string | null
}): boolean =>
  esEscalafonNoRetenible(cargo.escalafon.nombre) || esSuplenteDeGuardia(cargo.descripcionRepa)

export async function listValidacionRetencionesService() {
  // Precandidatos: personas con 2+ ocupaciones activas (de cualquier tipo).
  // El filtrado real (excluir no-retenibles + deduplicar) se hace en JS para
  // que el conteo y lo que se muestra usen EXACTAMENTE el mismo criterio.
  const rows = await prisma.$queryRaw<{ persona_id: string }[]>`
    SELECT persona_id
    FROM ocupaciones
    WHERE hasta IS NULL
    GROUP BY persona_id
    HAVING count(*) > 1
  `
  const personaIds = rows.map((r) => r.persona_id)
  if (personaIds.length === 0) return []

  const personas = await prisma.persona.findMany({
    where: { id: { in: personaIds } },
    select: {
      id: true,
      apellidoNombre: true,
      cuil: true,
      ocupaciones: {
        where: { hasta: null },
        include: {
          cargo: {
            include: {
              hospital: { select: { sigla: true, nombre: true } },
              escalafon: { select: { nombre: true } },
            },
          },
        },
      },
    },
    orderBy: { apellidoNombre: 'asc' },
  })

  const resultado = personas
    .map((p) => {
      // 1) Excluir ocupaciones no retenibles (docente/residente/suplente guardia).
      const retenibles = p.ocupaciones.filter((o) => !ocupacionNoRetenible(o.cargo))

      // 2) Deduplicar: en la misma repartición + mismo puesto, un registro CON
      //    jefatura y otro SIN jefatura son el MISMO cargo (dos ids SIAL, uno
      //    lleva el código de jefatura). Se descarta el sin-jefatura. Mismo
      //    criterio que filtrarDuplicados del detalle de persona.
      const porGrupo = new Map<string, typeof retenibles>()
      for (const o of retenibles) {
        const key = `${o.cargo.codigoRepa ?? ''}|${o.cargo.literalPuesto ?? ''}`
        const arr = porGrupo.get(key) ?? []
        arr.push(o)
        porGrupo.set(key, arr)
      }
      const ocultar = new Set<string>()
      for (const grupo of porGrupo.values()) {
        if (grupo.length < 2) continue
        const conJefatura = grupo.some((o) => o.codigoJefaturas)
        const sinJefatura = grupo.filter((o) => !o.codigoJefaturas)
        if (conJefatura && sinJefatura.length > 0) {
          for (const o of sinJefatura) ocultar.add(o.id)
        }
      }
      const cargosUnicos = retenibles.filter((o) => !ocultar.has(o.id))

      // 3) Es caso de retención solo si quedan 2+ cargos retenibles únicos y
      //    ninguno ya está formalizado como retención/comisión.
      const yaFormalizado = cargosUnicos.some(
        (o) => esSituacionRetencion(o.situacionRevista) || esSituacionComision(o.situacionRevista),
      )
      if (cargosUnicos.length < 2 || yaFormalizado) return null

      return {
        persona: { id: p.id, apellidoNombre: p.apellidoNombre, cuil: p.cuil },
        cargos: cargosUnicos.map((o) => ({
          id: o.cargo.id,
          codigo: o.cargo.codigo,
          literalPuesto: o.cargo.literalPuesto,
          tipoOrigen: o.cargo.tipoOrigen as 'R' | 'TTR' | null,
          estado: o.cargo.estado,
          hospital: o.cargo.hospital,
          escalafon: o.cargo.escalafon,
          situacionRevista: o.situacionRevista,
        })),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  return resultado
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

// ─── Listado de cargos RETENIDOS (situacionRevista = 'retencion de cargo') ──
// Una fila por ocupación activa en retención — el cargo que la persona retiene,
// con su remplazante (R/TTR) vigente si ya se generó.
export async function listRetenidosService() {
  // Traigo las personas que tienen AL MENOS una ocupación activa en retención,
  // con TODAS sus ocupaciones activas — así puedo separar los cargos retenidos
  // (pueden ser más de uno) del/los cargo(s) actual(es) que ejerce.
  const rows = await prisma.$queryRaw<{ persona_id: string }[]>`
    SELECT DISTINCT persona_id
    FROM ocupaciones
    -- Casing mezclado en la BD: el grueso del padrón quedó en 'Retencion de
    -- Cargo' (mayúscula) y solo los registros nuevos del Dotaneitor v2 en
    -- minúscula. lower(unaccent(...)) para no perder el 99% ni los acentos.
    WHERE hasta IS NULL AND lower(unaccent(situacion_revista)) = 'retencion de cargo'
  `
  const personaIds = rows.map((r) => r.persona_id)
  if (personaIds.length === 0) return []

  const personas = await prisma.persona.findMany({
    where: { id: { in: personaIds } },
    select: {
      id: true,
      apellidoNombre: true,
      cuil: true,
      ocupaciones: {
        where: { hasta: null },
        select: {
          id: true,
          situacionRevista: true,
          srDocRespaldo: true,
          // CARGO_HASTA del padrón/SIAL — fecha de vencimiento del cargo en la
          // ocupación (fuente principal del "vence" del cargo actual).
          cargoHastaFecha: true,
          cargoDesdeFecha: true,
          cargo: {
            select: {
              id: true,
              codigo: true,
              literalPuesto: true,
              tipoOrigen: true,
              periodoDesde: true,
              periodoHasta: true,
              hospital: { select: { sigla: true, nombre: true } },
              escalafon: { select: { nombre: true } },
            },
          },
        },
      },
    },
    orderBy: { apellidoNombre: 'asc' },
  })

  return personas.map((p) => {
    const retenidos = p.ocupaciones
      .filter((o) => esSituacionRetencion(o.situacionRevista))
      .map((o) => ({
        ocupacionId: o.id,
        id: o.cargo.id,
        codigo: o.cargo.codigo,
        literalPuesto: o.cargo.literalPuesto,
        tipoOrigen: o.cargo.tipoOrigen as 'R' | 'TTR' | null,
        hospitalSigla: o.cargo.hospital.sigla,
        escalafon: o.cargo.escalafon.nombre,
        srDocRespaldo: o.srDocRespaldo,
      }))
    // Cargo(s) actual(es): ocupaciones activas que NO están en retención.
    const cargosActuales = p.ocupaciones
      .filter((o) => !esSituacionRetencion(o.situacionRevista))
      .map((o) => {
        // Para la regla de vencimiento (jefatura → inicio + 4 años) se detecta
        // conducción por prefijo del código O por el literal del puesto — un
        // cargo legacy puede tener código de ejecución (CPH-POF) pero literal
        // "Jefe de Sección". (No se usa esCargoDeConduccion, que prioriza el
        // prefijo a propósito para decidir R vs TTR al registrar la retención.)
        const esConduccion =
          esConduccionPorPrefijo(o.cargo.codigo) || esConduccionPorLiteral(o.cargo.literalPuesto)
        return {
          id: o.cargo.id,
          codigo: o.cargo.codigo,
          literalPuesto: o.cargo.literalPuesto,
          tipoOrigen: o.cargo.tipoOrigen as 'R' | 'TTR' | null,
          situacionRevista: o.situacionRevista,
          hospitalSigla: o.cargo.hospital.sigla,
          escalafon: o.cargo.escalafon.nombre,
          esConduccion,
          // Vencimiento: jefatura → inicio + 4 años; Director/Subdirector y
          // planta no vencen; si no, CARGO_HASTA genuino.
          venceEl: fechaVencimiento({
            esConduccion,
            literalPuesto: o.cargo.literalPuesto,
            cargoDesdeFecha: o.cargoDesdeFecha,
            cargoHastaFecha: o.cargoHastaFecha,
            periodoHasta: o.cargo.periodoHasta,
          }),
        }
      })
    return {
      persona: { id: p.id, apellidoNombre: p.apellidoNombre, cuil: p.cuil },
      retenidos,
      cargosActuales,
    }
  })
}

// ─── B-16: listados Validación y Retenidos desde dim_* ───────────────────────
// Las tablas legacy (cargos/ocupaciones) ya no se actualizan: la Carga Semanal solo
// escribe en dim_*. Los listados se calculan desde dim_actividad_hechos + dim_puestos
// (padrón real) con las mismas reglas de negocio que la versión legacy. Las acciones
// (confirmar retención, renovar) siguen operando sobre `cargos`, por eso cada cargo se
// enriquece con su id legacy (cruce por id_sial = id_sial_rol); si no existe, la fila se
// muestra pero con `accionable: false`.
const LOTE_DIM = 10_000
function enLotesDim<T>(arr: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += LOTE_DIM) out.push(arr.slice(i, i + LOTE_DIM))
  return out
}

interface FilaActivaDim {
  cuil: string
  idSialRol: string
  situacionRevista: string | null
  desde: Date | null
  literalPuesto: string | null
  codRep: string | null
  descRep: string | null
  jcat: string | null
  sigla: string
  hospitalNombre: string
  escalafonNombre: string
  legacy: { id: string; codigo: string | null; tipoOrigen: string | null; estado: string; periodoHasta: Date | null } | null
}

async function cargarActivasDim(cuils: string[]): Promise<{ filas: FilaActivaDim[]; nombres: Map<string, string | null> }> {
  const actividades: { cuil: string; idSialRol: string; situacionRevista: string | null; fechaDesde: Date }[] = []
  for (const lote of enLotesDim(cuils)) {
    const rows = await prisma.dimActividadHechos.findMany({
      where: { cuil: { in: lote }, fechaHasta: null },
      select: { cuil: true, idSialRol: true, situacionRevista: true, fechaDesde: true },
    })
    for (const r of rows) if (r.cuil) actividades.push({ ...r, cuil: r.cuil })
  }
  const ids = [...new Set(actividades.map((a) => a.idSialRol))]
  const puestoPorId = new Map<string, Awaited<ReturnType<typeof prisma.dimPuestos.findMany>>[number]>()
  const legacyPorId = new Map<string, FilaActivaDim['legacy']>()
  for (const lote of enLotesDim(ids)) {
    for (const p of await prisma.dimPuestos.findMany({ where: { idSialRol: { in: lote } } })) puestoPorId.set(p.idSialRol, p)
    for (const c of await prisma.cargo.findMany({
      where: { idSial: { in: lote } },
      select: { id: true, idSial: true, codigo: true, tipoOrigen: true, estado: true, periodoHasta: true },
    })) {
      if (c.idSial) legacyPorId.set(c.idSial, { id: c.id, codigo: c.codigo, tipoOrigen: c.tipoOrigen, estado: c.estado, periodoHasta: c.periodoHasta })
    }
  }
  const [crs, efectores] = await Promise.all([
    prisma.codigoRegistro.findMany({ select: { codigo: true, escalafon: { select: { nombre: true } } } }),
    prisma.dimEfectores.findMany({ select: { sigla: true, nombre: true } }),
  ])
  const escalafonPorCr = new Map(crs.map((c) => [c.codigo, c.escalafon.nombre]))
  const nombreEfector = new Map(efectores.map((e) => [e.sigla, e.nombre]))
  const nombres = new Map<string, string | null>()
  for (const lote of enLotesDim(cuils)) {
    for (const p of await prisma.dimPersonas.findMany({ where: { cuil: { in: lote } }, select: { cuil: true, apellidoNombre: true } })) {
      nombres.set(p.cuil, p.apellidoNombre)
    }
  }
  // Retenciones confirmadas desde el sistema DESPUÉS de la última carga: el padrón (dim_*) todavía
  // dice "activo", pero en legacy el cargo ya tiene un remplazante vigente. Se toma como retenido
  // para que Validación/Retenidos reflejen la acción al instante.
  const yaRetenidosLegacy = new Set<string>()
  const idsLegacy = [...legacyPorId.values()].filter((v): v is NonNullable<typeof v> => !!v).map((v) => v.id)
  for (const lote of enLotesDim(idsLegacy)) {
    const remps = await prisma.cargo.findMany({
      where: { cargoRetenidoId: { in: lote }, estado: 'vigente' },
      select: { cargoRetenidoId: true },
    })
    for (const r of remps) if (r.cargoRetenidoId) yaRetenidosLegacy.add(r.cargoRetenidoId)
  }

  const filas: FilaActivaDim[] = []
  for (const a of actividades) {
    const pu = puestoPorId.get(a.idSialRol)
    if (!pu) continue
    const legacyDeFila = legacyPorId.get(a.idSialRol) ?? null
    const retenidoEnSistema = !!legacyDeFila && yaRetenidosLegacy.has(legacyDeFila.id)
    filas.push({
      cuil: a.cuil,
      idSialRol: a.idSialRol,
      situacionRevista: retenidoEnSistema ? 'retencion de cargo' : a.situacionRevista,
      desde: a.fechaDesde,
      literalPuesto: pu.literalPuesto,
      codRep: pu.codRep,
      descRep: pu.descRep,
      jcat: pu.jcat,
      sigla: pu.hospitalSigla ?? '—',
      hospitalNombre: nombreEfector.get(pu.hospitalSigla ?? '') ?? pu.hospitalSigla ?? '—',
      escalafonNombre: escalafonPorCr.get(pu.codigoRegistro ?? '') ?? '—',
      legacy: legacyPorId.get(a.idSialRol) ?? null,
    })
  }
  return { filas, nombres }
}

export async function listValidacionRetencionesDimService() {
  const rows = await prisma.$queryRaw<{ cuil: string }[]>`
    SELECT cuil FROM dim_actividad_hechos
    WHERE fecha_hasta IS NULL AND cuil IS NOT NULL
    GROUP BY cuil HAVING count(*) > 1
  `
  const cuils = rows.map((r) => r.cuil)
  if (cuils.length === 0) return []
  const { filas, nombres } = await cargarActivasDim(cuils)

  const porCuil = new Map<string, FilaActivaDim[]>()
  for (const f of filas) (porCuil.get(f.cuil) ?? porCuil.set(f.cuil, []).get(f.cuil)!).push(f)

  const resultado = [...porCuil.entries()]
    .map(([cuil, activas]) => {
      // 1) excluir no retenibles (docente/residente/suplente de guardia)
      const retenibles = activas.filter((o) => !(esEscalafonNoRetenible(o.escalafonNombre) || esSuplenteDeGuardia(o.descRep)))
      // 2) deduplicar: misma repartición + mismo puesto, con y sin jefatura (jcat) son el mismo cargo
      const porGrupo = new Map<string, FilaActivaDim[]>()
      for (const o of retenibles) {
        const key = `${o.codRep ?? ''}|${o.literalPuesto ?? ''}`
        porGrupo.set(key, [...(porGrupo.get(key) ?? []), o])
      }
      const ocultar = new Set<string>()
      for (const grupo of porGrupo.values()) {
        if (grupo.length < 2) continue
        const sinJefatura = grupo.filter((o) => !o.jcat)
        if (grupo.some((o) => o.jcat) && sinJefatura.length > 0) for (const o of sinJefatura) ocultar.add(o.idSialRol)
      }
      const unicos = retenibles.filter((o) => !ocultar.has(o.idSialRol))
      // 3) caso de retención: 2+ cargos y ninguno formalizado como retención/comisión
      if (unicos.length < 2 || unicos.some((o) => esSituacionRetencion(o.situacionRevista) || esSituacionComision(o.situacionRevista))) return null
      return {
        persona: { id: cuil, apellidoNombre: nombres.get(cuil) ?? '—', cuil },
        cargos: unicos.map((o) => ({
          id: o.legacy?.id ?? `dim:${o.idSialRol}`,
          codigo: o.legacy?.codigo ?? o.idSialRol,
          literalPuesto: o.literalPuesto,
          tipoOrigen: (o.legacy?.tipoOrigen ?? null) as 'R' | 'TTR' | null,
          estado: (o.legacy?.estado ?? 'vigente') as string,
          hospital: { sigla: o.sigla, nombre: o.hospitalNombre },
          escalafon: { nombre: o.escalafonNombre },
          situacionRevista: o.situacionRevista,
          accionable: !!o.legacy,
        })),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  return resultado.sort((a, b) => a.persona.apellidoNombre.localeCompare(b.persona.apellidoNombre, 'es'))
}

export async function listRetenidosDimService() {
  // Personas en retención según el padrón (dim_*) + las que ya tienen un remplazante vigente
  // confirmado en el sistema aunque el padrón todavía no lo refleje.
  const rows = await prisma.$queryRaw<{ cuil: string }[]>`
    SELECT cuil FROM dim_actividad_hechos
    WHERE fecha_hasta IS NULL AND cuil IS NOT NULL
      AND lower(unaccent(replace(situacion_revista, '_', ' '))) = 'retencion de cargo'
    UNION
    SELECT a.cuil FROM cargos r
    JOIN cargos c ON c.id = r.cargo_retenido_id
    JOIN dim_actividad_hechos a ON a.id_sial_rol = c.id_sial AND a.fecha_hasta IS NULL AND a.cuil IS NOT NULL
    WHERE r.estado = 'vigente'
  `
  const cuils = rows.map((r) => r.cuil)
  if (cuils.length === 0) return []
  const { filas, nombres } = await cargarActivasDim(cuils)
  const porCuil = new Map<string, FilaActivaDim[]>()
  for (const f of filas) (porCuil.get(f.cuil) ?? porCuil.set(f.cuil, []).get(f.cuil)!).push(f)

  return [...porCuil.entries()]
    .map(([cuil, activas]) => ({
      persona: { id: cuil, apellidoNombre: nombres.get(cuil) ?? '—', cuil },
      retenidos: activas
        .filter((o) => esSituacionRetencion(o.situacionRevista))
        .map((o) => ({
          ocupacionId: o.idSialRol,
          id: o.legacy?.id ?? `dim:${o.idSialRol}`,
          codigo: o.legacy?.codigo ?? o.idSialRol,
          literalPuesto: o.literalPuesto,
          tipoOrigen: (o.legacy?.tipoOrigen ?? null) as 'R' | 'TTR' | null,
          hospitalSigla: o.sigla,
          escalafon: o.escalafonNombre,
          srDocRespaldo: null as string | null,
        })),
      cargosActuales: activas
        .filter((o) => !esSituacionRetencion(o.situacionRevista))
        .map((o) => {
          const codigo = o.legacy?.codigo ?? o.idSialRol
          const esConduccion = esConduccionPorPrefijo(o.legacy?.codigo ?? null) || esConduccionPorLiteral(o.literalPuesto)
          return {
            id: o.legacy?.id ?? `dim:${o.idSialRol}`,
            codigo,
            literalPuesto: o.literalPuesto,
            tipoOrigen: (o.legacy?.tipoOrigen ?? null) as 'R' | 'TTR' | null,
            situacionRevista: o.situacionRevista,
            hospitalSigla: o.sigla,
            escalafon: o.escalafonNombre,
            esConduccion,
            venceEl: fechaVencimiento({
              esConduccion,
              literalPuesto: o.literalPuesto,
              cargoDesdeFecha: o.desde,
              cargoHastaFecha: null,
              periodoHasta: o.legacy?.periodoHasta ?? null,
            }),
          }
        }),
    }))
    .sort((a, b) => a.persona.apellidoNombre.localeCompare(b.persona.apellidoNombre, 'es'))
}

// ─── S18-5: cargo + su remplazante directo, si existe ───────────────────────
export async function getCargoConRemplazanteService(cargoId: string) {
  const cargo = await prisma.cargo.findUnique({
    where: { id: cargoId },
    include: {
      ...include,
      remplazantes: { where: { estado: 'vigente' }, include },
      cargoRetenido: { include },
    },
  })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  return cargo
}

// ─── S18-9: titular cesa — el ocupante del cargo R hereda el cargo titular ──
export async function titularCesaService(body: TitularCesaBody) {
  const cargo = await prisma.cargo.findUnique({ where: { id: body.cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')

  const hoy = new Date()

  return prisma.$transaction(async (tx) => {
    // Revalidar todo dentro de la transacción (no solo antes) — igual
    // criterio que registrarRetencionService, para achicar la ventana de
    // carrera entre dos titular-cesa simultáneos sobre el mismo cargo.
    const ocupacionTitular = await tx.ocupacion.findFirst({ where: { cargoId: cargo.id, hasta: null } })
    if (!ocupacionTitular) throw AppError.conflict('El cargo no tiene titular activo')

    // estado: 'vigente' — si el cargo ya pasó por un ciclo anterior de
    // retención + titular-cesa, puede haber un R viejo (no_vigente) además
    // del actual; sin este filtro findFirst podría devolver cualquiera.
    const cargoR = await tx.cargo.findFirst({
      where: { cargoRetenidoId: cargo.id, tipoOrigen: 'R', estado: 'vigente' },
      orderBy: { createdAt: 'desc' },
    })
    if (!cargoR) throw AppError.notFound('El cargo no tiene un cargo R asociado')

    const ocupacionR = await tx.ocupacion.findFirst({ where: { cargoId: cargoR.id, hasta: null } })
    if (!ocupacionR || ocupacionR.personaId !== body.ocupanteRId) {
      throw AppError.conflict('El ocupante indicado no coincide con el ocupante activo del cargo R')
    }

    await tx.ocupacion.update({
      where: { id: ocupacionTitular.id },
      data: { hasta: hoy, documentacionBaja: body.docRespaldo },
    })

    await tx.ocupacion.update({
      where: { id: ocupacionR.id },
      data: { hasta: hoy, documentacionBaja: body.docRespaldo },
    })

    await tx.ocupacion.create({
      data: {
        personaId: body.ocupanteRId,
        cargoId: cargo.id,
        // random, no determinístico por cargo+fecha — dos ciclos de
        // titular-cesa sobre el mismo cargo el mismo día generarían el
        // mismo idSialRol y violarían la unicidad
        idSialRol: `SISTEMA-${randomUUID().slice(0, 8)}`,
        desde: hoy,
        hasta: null,
        situacionRevista: 'activo',
      },
    })

    const cargoRActualizado = await tx.cargo.update({
      where: { id: cargoR.id },
      data: { estado: 'no_vigente', estadoDesde: hoy, subEstado: null },
    })

    // El cargo titular sigue vigente y ahora tiene al ex-ocupante R como
    // ocupante vivo -> 'ocupado'.
    await tx.cargo.update({ where: { id: cargo.id }, data: { subEstado: 'ocupado' } })

    const cargoActualizado = await tx.cargo.findUnique({ where: { id: cargo.id }, include })

    return { cargo: cargoActualizado, cargoR: cargoRActualizado }
  })
}

// ─── S19-4: renovar el período de un cargo de conducción (TTR) ──────────────
// Extiende periodoHasta, marca periodoRenovado y fechaRenovacion, e invalida
// (marca como leídas) las notificaciones de vencimiento previas del cargo — el
// período se extendió, dejan de ser relevantes; si vuelve a acercarse el nuevo
// vencimiento, materializarAlertasVencimiento crea notificaciones nuevas.
export async function renovarPeriodoService(cargoId: string, body: RenovarPeriodoBody) {
  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  // TTR ya no existe — todo remplazante es R. Los de conducción (R-CPH-J-*)
  // son los que tienen período asignado y pueden renovarse.
  if (cargo.tipoOrigen !== 'R') {
    throw AppError.badRequest('Solo se puede renovar el período de un cargo remplazante (R)')
  }
  if (!esCargoDeConduccion(cargo)) {
    throw AppError.badRequest('Solo se puede renovar el período de un cargo de conducción')
  }
  if (cargo.estado !== 'vigente') {
    throw AppError.conflict('Solo se puede renovar un cargo vigente')
  }

  const nuevaFecha = new Date(body.periodoHasta)
  if (cargo.periodoHasta && nuevaFecha <= cargo.periodoHasta) {
    throw AppError.badRequest('La nueva fecha de vencimiento debe ser posterior al período actual')
  }

  return prisma.$transaction(async (tx) => {
    const actualizado = await tx.cargo.update({
      where: { id: cargoId },
      data: {
        periodoHasta: nuevaFecha,
        periodoRenovado: true,
        fechaRenovacion: new Date(),
        docRenovacion: body.docRespaldo,
      },
      include,
    })

    // Invalida las notificaciones de vencimiento previas de este cargo.
    await tx.notificacion.updateMany({
      where: {
        tipo: 'vencimiento_conduccion',
        origenTipo: 'cargo',
        origenId: cargoId,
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
  // Vigila R-CPH-J-* (conducción) con período asignado — TTR ya no existe.
  const cargos = await prisma.cargo.findMany({
    where: { estado: 'vigente', tipoOrigen: 'R', periodoHasta: { not: null } },
    select: {
      id: true,
      codigo: true,
      literalPuesto: true,
      periodoHasta: true,
      periodoRenovado: true,
      hospital: { select: { sigla: true } },
      ocupaciones: {
        where: { hasta: null },
        select: { persona: { select: { apellidoNombre: true, cuil: true } } },
        take: 1,
      },
    },
    orderBy: { periodoHasta: 'asc' },
  })

  const hoy = new Date()
  return cargos.map((c) => {
    const diasRestantes = diasRestantesHasta(c.periodoHasta!, hoy)
    const ocup = c.ocupaciones[0]
    return {
      id: c.id,
      codigo: c.codigo,
      literalPuesto: c.literalPuesto,
      hospitalSigla: c.hospital.sigla,
      ocupanteNombre: ocup?.persona.apellidoNombre,
      ocupanteCuil: ocup?.persona.cuil,
      periodoHasta: c.periodoHasta!.toISOString().slice(0, 10),
      diasRestantes,
      urgencia: urgenciaDeDias(diasRestantes),
      periodoRenovado: c.periodoRenovado,
    }
  })
}
