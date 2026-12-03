// Quién ocupa cada nodo del organigrama, desde dim_*.
//
// dim_puestos manda: nodo (cod_rep), situación de revista, JCAT y vigencia. Las
// tablas legacy solo aportan, cruzando por id_sial_rol, lo que dim_* no tiene:
// ids para los enlaces (/personas, /cargos), código de cargo y escalafón. También
// las fechas y datos de contacto, porque las fechas de dim_* se cargaron mal
// (DD/MM leído como MM/DD) mientras no se recarguen los archivos.
import { prisma } from '../../shared/prisma.js'
import { PREFIJOS_CONDUCCION } from '../../shared/codigoCargo.js'
import { esCargoDeConduccion } from './organigrama.rango.js'

const LOTE = 10_000
const CR_SIEMPRE_CONDUCCION = ['25', '60']
const CR_CON_JCAT = ['37', '83', '85', '87']

export interface ConductorDim {
  idSialRol: string
  codRep: string
  codigoRegistro: string | null
  jcat: string | null
  situacionRevista: string | null
  literalPuesto: string | null
  especialidad: string | null
  hospital: string | null
  cuil: string
  nombre: string
  sexo: string | null
  mailLaboral: string | null
  telefono: string | null
  fechaNacimiento: Date | null
  antiguedadDesde: Date | null
  cargoDesde: Date | null
  cargoHasta: Date | null
  personaId: string | null
  cargoId: string | null
  /** Código que se muestra y que decide jefatura y jerarquía (numeración legacy). */
  codigoCargo: string | null
  /** El mismo cargo en dim_cargos, que usa otra numeración: lo necesita Retenciones. */
  codigoCargoDim: string | null
  escalafon: string | null
}

/** Sin fecha de fin, o con fin futuro (las jefaturas tienen plazo). */
export function esPuestoVigente(puestoHasta: Date | null, hoy = new Date()): boolean {
  return !puestoHasta || puestoHasta > hoy
}

/** "PEREZ,ANA" → "Perez, Ana", para quien todavía no tiene ficha. */
function formatearNombre(nombre: string): string {
  if (nombre !== nombre.toUpperCase()) return nombre
  return nombre
    .toLowerCase()
    .replace(/\s*,\s*/g, ', ')
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, letra: string) => sep + letra.toUpperCase())
}

const CAMPOS_PERSONA = {
  cuil: true, apellidoNombre: true, sexo: true, mailLaboral: true, telefono: true,
  fechaNacimiento: true, antiguedadDesde: true,
} as const

async function porLotes<T>(ids: string[], consulta: (lote: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += LOTE) out.push(...(await consulta(ids.slice(i, i + LOTE))))
  return out
}

/** Roles que son jefatura por el código o escalafón del cargo, aunque no traigan JCAT. */
async function rolesDeJefaturaPorCargo(): Promise<string[]> {
  const filas = await prisma.ocupacion.findMany({
    where: {
      hasta: null,
      cargo: {
        OR: [
          ...[...PREFIJOS_CONDUCCION].flatMap((p) =>
            ['', 'R-', 'TTR-'].map((pre) => ({ codigo: { startsWith: `${pre}${p}-` } })),
          ),
          { escalafon: { nombre: { contains: 'erencial', mode: 'insensitive' as const } } },
        ],
      },
    },
    select: { idSialRol: true },
  })
  return filas.map((f) => f.idSialRol)
}

// La lista completa se arma una vez y la comparten los árboles y el KPI de
// vacantes (calcularla cuesta varios segundos). Cambia al confirmar una carga
// semanal, que la invalida; el TTL cubre lo que se escriba por fuera de esta API. Se guarda la promesa para que
// dos pedidos simultáneos no dupliquen las consultas.
const TTL_MS = 15 * 60_000
let cache: { datos: Promise<ConductorDim[]>; expira: number } | null = null

export function invalidarCacheConductores() {
  cache = null
}

/** Conductores vigentes (cualquier situación de revista) de los nodos pedidos; sin argumento, de todos. */
export async function listarConductoresDim(codigos?: string[]): Promise<ConductorDim[]> {
  if (!cache || cache.expira <= Date.now()) {
    const entrada = { datos: consultarConductores(), expira: Date.now() + TTL_MS }
    cache = entrada
    entrada.datos.catch(() => {
      if (cache === entrada) cache = null
    })
  }
  const todos = await cache.datos
  if (!codigos) return todos
  const pedidos = new Set(codigos)
  return todos.filter((c) => pedidos.has(c.codRep))
}

async function consultarConductores(): Promise<ConductorDim[]> {
  const porCargo = await rolesDeJefaturaPorCargo()
  const candidatos = await prisma.dimPuestos.findMany({
    where: {
      codRep: { not: null },
      AND: [
        { OR: [{ puestoHasta: null }, { puestoHasta: { gt: new Date() } }] },
        {
          OR: [
            { codigoRegistro: { in: CR_SIEMPRE_CONDUCCION } },
            { codigoRegistro: { in: CR_CON_JCAT }, jcat: { not: null } },
            { idSialRol: { in: porCargo.slice(0, LOTE) } },
            ...(porCargo.length > LOTE ? [{ idSialRol: { in: porCargo.slice(LOTE) } }] : []),
          ],
        },
      ],
    },
    select: {
      idSialRol: true, codRep: true, codigoRegistro: true, jcat: true, literalPuesto: true,
      especialidad: true, situacionRevista: true, hospitalSigla: true, puestoDesde: true, puestoHasta: true,
    },
  })
  if (candidatos.length === 0) return []

  const legacy = await porLotes(candidatos.map((p) => p.idSialRol), (lote) =>
    prisma.ocupacion.findMany({
      where: { idSialRol: { in: lote } },
      select: {
        idSialRol: true, cargoId: true, cargoDesdeFecha: true, cargoHastaFecha: true,
        cargo: { select: { codigo: true, escalafon: { select: { nombre: true } } } },
      },
    }),
  )
  const legacyPorRol = new Map(legacy.map((o) => [o.idSialRol, o]))

  const puestos = candidatos.filter((p) => {
    const l = legacyPorRol.get(p.idSialRol)
    return (
      !!p.codRep &&
      esPuestoVigente(p.puestoHasta) &&
      esCargoDeConduccion(p.codigoRegistro ?? undefined, p.jcat, l?.cargo.escalafon?.nombre ?? null, l?.cargo.codigo)
    )
  })
  if (puestos.length === 0) return []

  // El cuil de un id_sial_rol es único; se prefiere la fila abierta si la hay.
  const hechos = await porLotes(puestos.map((p) => p.idSialRol), (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: lote }, cuil: { not: null } },
      select: { idSialRol: true, cuil: true, fechaHasta: true, codigoCargo: true },
    }),
  )
  const cuilPorRol = new Map<string, string>()
  for (const h of hechos) {
    if (h.cuil && (!cuilPorRol.has(h.idSialRol) || h.fechaHasta === null)) cuilPorRol.set(h.idSialRol, h.cuil)
  }
  // El cargo dim_* es el de la actividad abierta; a veces ahí hay un código de
  // carrera (B-19), por eso se exige que exista en dim_cargos.
  const codigoDimPorRol = new Map(
    hechos.flatMap((h) => (h.fechaHasta === null && h.codigoCargo ? [[h.idSialRol, h.codigoCargo] as const] : [])),
  )
  const enDimCargos = new Set(
    (
      await porLotes([...new Set(codigoDimPorRol.values())], (lote) =>
        prisma.dimCargos.findMany({ where: { codigoCargo: { in: lote } }, select: { codigoCargo: true } }),
      )
    ).map((c) => c.codigoCargo),
  )
  const cuils = [...new Set(cuilPorRol.values())]
  const [personas, personasLegacy, efectores] = await Promise.all([
    porLotes(cuils, (lote) =>
      prisma.dimPersonas.findMany({ where: { cuil: { in: lote } }, select: { ...CAMPOS_PERSONA, especialidad: true } }),
    ),
    porLotes(cuils, (lote) =>
      prisma.persona.findMany({ where: { cuil: { in: lote } }, select: { ...CAMPOS_PERSONA, id: true } }),
    ),
    prisma.dimEfectores.findMany({ select: { sigla: true, nombre: true } }),
  ])
  const personaPorCuil = new Map(personas.map((p) => [p.cuil, p]))
  const legacyPorCuil = new Map(personasLegacy.map((p) => [p.cuil, p]))
  const efectorPorSigla = new Map(efectores.map((e) => [e.sigla, e.nombre]))

  const conductores: ConductorDim[] = []
  for (const p of puestos) {
    const cuil = cuilPorRol.get(p.idSialRol)
    const persona = cuil ? personaPorCuil.get(cuil) : undefined
    const vieja = cuil ? legacyPorCuil.get(cuil) : undefined
    const nombre =
      vieja?.apellidoNombre ?? (persona?.apellidoNombre ? formatearNombre(persona.apellidoNombre) : null)
    if (!cuil || !nombre) continue
    const l = legacyPorRol.get(p.idSialRol)
    conductores.push({
      idSialRol: p.idSialRol,
      codRep: p.codRep!,
      codigoRegistro: p.codigoRegistro,
      jcat: p.jcat?.trim().toUpperCase() || null,
      situacionRevista: p.situacionRevista,
      literalPuesto: p.literalPuesto,
      especialidad: p.especialidad ?? persona?.especialidad ?? null,
      hospital: (p.hospitalSigla && efectorPorSigla.get(p.hospitalSigla)) || null,
      cuil,
      nombre,
      sexo: persona?.sexo ?? vieja?.sexo ?? null,
      mailLaboral: persona?.mailLaboral ?? vieja?.mailLaboral ?? null,
      telefono: persona?.telefono ?? vieja?.telefono ?? null,
      fechaNacimiento: vieja?.fechaNacimiento ?? persona?.fechaNacimiento ?? null,
      antiguedadDesde: vieja?.antiguedadDesde ?? persona?.antiguedadDesde ?? null,
      cargoDesde: l?.cargoDesdeFecha ?? p.puestoDesde,
      cargoHasta: l?.cargoHastaFecha ?? p.puestoHasta,
      personaId: vieja?.id ?? null,
      cargoId: l?.cargoId ?? null,
      codigoCargo: l?.cargo.codigo ?? null,
      codigoCargoDim: enDimCargos.has(codigoDimPorRol.get(p.idSialRol) ?? '') ? codigoDimPorRol.get(p.idSialRol)! : null,
      escalafon: l?.cargo.escalafon?.nombre ?? null,
    })
  }

  // S24: el SIAL a veces registra a la misma persona dos veces en el mismo nodo,
  // una con JCAT (la jefatura real) y otra sin él. El segundo rol no se muestra.
  const conJcat = new Set(conductores.filter((c) => c.jcat).map((c) => `${c.codRep}|${c.cuil}`))
  return conductores.filter((c) => c.jcat || !conJcat.has(`${c.codRep}|${c.cuil}`))
}

/** CUIL de las personas dadas que además tienen otro puesto vigente en situación activa. */
export async function cuilsConPuestoActivo(cuils: string[]): Promise<Set<string>> {
  if (cuils.length === 0) return new Set()
  const hechos = await porLotes(cuils, (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { cuil: { in: lote }, fechaHasta: null },
      select: { idSialRol: true, cuil: true },
    }),
  )
  const activos = await porLotes(hechos.map((h) => h.idSialRol), (lote) =>
    prisma.dimPuestos.findMany({
      where: {
        idSialRol: { in: lote },
        situacionRevista: { equals: 'activo', mode: 'insensitive' as const },
        OR: [{ puestoHasta: null }, { puestoHasta: { gt: new Date() } }],
      },
      select: { idSialRol: true },
    }),
  )
  const rolesActivos = new Set(activos.map((a) => a.idSialRol))
  return new Set(hechos.filter((h) => rolesActivos.has(h.idSialRol)).map((h) => h.cuil!))
}
