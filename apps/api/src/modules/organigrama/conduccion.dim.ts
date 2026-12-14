// Quién ocupa cada nodo del organigrama, desde dim_*.
//
// dim_puestos manda: nodo (cod_rep), situación de revista, JCAT y vigencia; dim_actividad_hechos da
// la persona (CUIL) y el cargo (dim_cargos); dim_personas los datos de contacto y dim_carreras el escalafón.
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

/** Roles con actividad abierta en un cargo de conducción (por el prefijo del código), aunque el puesto no traiga JCAT. */
async function rolesDeJefaturaPorCargo(): Promise<string[]> {
  const prefijos = [...PREFIJOS_CONDUCCION].flatMap((p) => ['', 'R-'].map((pre) => `${pre}${p}-`))
  const filas = await prisma.dimActividadHechos.findMany({
    where: { fechaHasta: null, OR: prefijos.map((p) => ({ codigoCargo: { startsWith: p } })) },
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

  // Actividad del rol (se prefiere la abierta): CUIL, cargo dim_* y fechas.
  const hechos = await porLotes(candidatos.map((p) => p.idSialRol), (lote) =>
    prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: lote }, cuil: { not: null } },
      select: { idSialRol: true, cuil: true, fechaHasta: true, fechaDesde: true, codigoCargo: true },
    }),
  )
  const hechoPorRol = new Map<string, (typeof hechos)[number]>()
  for (const h of hechos) {
    if (!hechoPorRol.has(h.idSialRol) || h.fechaHasta === null) hechoPorRol.set(h.idSialRol, h)
  }
  // El código de la actividad solo cuenta como cargo si existe en dim_cargos.
  const enDimCargos = new Set(
    (
      await porLotes([...new Set(hechos.flatMap((h) => (h.codigoCargo ? [h.codigoCargo] : [])))], (lote) =>
        prisma.dimCargos.findMany({ where: { codigoCargo: { in: lote } }, select: { codigoCargo: true } }),
      )
    ).map((c) => c.codigoCargo),
  )
  const codigoPorRol = (rol: string) => {
    const h = hechoPorRol.get(rol)
    return h?.fechaHasta === null && h.codigoCargo && enDimCargos.has(h.codigoCargo) ? h.codigoCargo : null
  }
  // Escalafón: el de la carrera del puesto (dim_carreras).
  const carreras = await prisma.dimCarreras.findMany({ select: { codigoRegistro: true, escalafon: true, litCodReg: true } })
  const escalafonPorCr = new Map(carreras.map((c) => [c.codigoRegistro, c.escalafon ?? c.litCodReg ?? null]))

  const puestos = candidatos.filter((p) =>
    !!p.codRep &&
    esPuestoVigente(p.puestoHasta) &&
    esCargoDeConduccion(p.codigoRegistro ?? undefined, p.jcat, escalafonPorCr.get(p.codigoRegistro ?? '') ?? null, codigoPorRol(p.idSialRol)),
  )
  if (puestos.length === 0) return []

  const cuils = [...new Set(puestos.flatMap((p) => { const c = hechoPorRol.get(p.idSialRol)?.cuil; return c ? [c] : [] }))]
  const [personas, efectores] = await Promise.all([
    porLotes(cuils, (lote) =>
      prisma.dimPersonas.findMany({ where: { cuil: { in: lote } }, select: { ...CAMPOS_PERSONA, especialidad: true } }),
    ),
    prisma.dimEfectores.findMany({ select: { sigla: true, nombre: true } }),
  ])
  const personaPorCuil = new Map(personas.map((p) => [p.cuil, p]))
  const efectorPorSigla = new Map(efectores.map((e) => [e.sigla, e.nombre]))

  const conductores: ConductorDim[] = []
  for (const p of puestos) {
    const h = hechoPorRol.get(p.idSialRol)
    const cuil = h?.cuil
    const persona = cuil ? personaPorCuil.get(cuil) : undefined
    const nombre = persona?.apellidoNombre ? formatearNombre(persona.apellidoNombre) : null
    if (!cuil || !nombre) continue
    const codigo = codigoPorRol(p.idSialRol)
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
      sexo: persona?.sexo ?? null,
      mailLaboral: persona?.mailLaboral ?? null,
      telefono: persona?.telefono ?? null,
      fechaNacimiento: persona?.fechaNacimiento ?? null,
      antiguedadDesde: persona?.antiguedadDesde ?? null,
      cargoDesde: p.puestoDesde ?? h?.fechaDesde ?? null,
      cargoHasta: p.puestoHasta,
      // Los enlaces del organigrama abren los paneles de /personas (CUIL) y /cargos (código dim_cargos).
      personaId: cuil,
      cargoId: codigo,
      codigoCargo: codigo,
      codigoCargoDim: codigo,
      escalafon: escalafonPorCr.get(p.codigoRegistro ?? '') ?? null,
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
