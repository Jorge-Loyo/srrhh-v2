// Cadena de mando desde dim_*: la jerarquía sale de dim_organigrama y quién
// conduce cada nodo, de la lógica de conducción del organigrama
// (conduccion.dim.ts: dim_puestos + dim_actividad_hechos + dim_personas).
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { listarConductoresDim, type ConductorDim } from '../organigrama/conduccion.dim.js'
import { rangoConduccion } from '../organigrama/organigrama.rango.js'

export interface NodoCadena {
  nivel: number
  codigoReparticion: string
  descRep: string | null
  tipo: string
  conductor: string | null
  cargoLiteral: string | null
  codigoCargo: string | null
}

const esActivo = (c: ConductorDim) => (c.situacionRevista ?? '').trim().toLowerCase() === 'activo'

/** El conductor de un nodo es el activo de menor rango (la autoridad, no una jefatura subordinada). */
export function elegirConductor(candidatos: ConductorDim[]): ConductorDim | null {
  let mejor: ConductorDim | null = null
  let mejorRango = Infinity
  for (const c of candidatos) {
    if (!esActivo(c)) continue
    const rango = rangoConduccion(c.codigoRegistro ?? undefined, c.jcat, c.escalafon, c.codigoCargo)
    if (rango < mejorRango) {
      mejor = c
      mejorRango = rango
    }
  }
  return mejor
}

/** Nodo donde está la persona: su puesto vigente (activo primero, luego el más reciente) con repartición. */
async function codigoReparticionDeCuil(cuil: string): Promise<string> {
  const hechos = await prisma.dimActividadHechos.findMany({
    where: { cuil, fechaHasta: null },
    select: { idSialRol: true },
  })
  const puestos = hechos.length
    ? await prisma.dimPuestos.findMany({
        where: { idSialRol: { in: hechos.map((h) => h.idSialRol) }, codRep: { not: null } },
        select: { codRep: true, situacionRevista: true, puestoDesde: true, puestoHasta: true },
      })
    : []
  const hoy = new Date()
  const vigentes = puestos.filter((p) => !p.puestoHasta || p.puestoHasta > hoy)
  const orden = (a: (typeof puestos)[number], b: (typeof puestos)[number]) => {
    const act = Number((b.situacionRevista ?? '').toLowerCase() === 'activo') - Number((a.situacionRevista ?? '').toLowerCase() === 'activo')
    return act || (b.puestoDesde?.getTime() ?? 0) - (a.puestoDesde?.getTime() ?? 0)
  }
  const elegido = [...vigentes].sort(orden)[0]
  if (!elegido?.codRep) {
    throw AppError.notFound('La persona no tiene puesto vigente con repartición asignada')
  }
  return elegido.codRep
}

export async function getCadenaMandoService(
  params: { personaId: string } | { codigoRepa: string },
): Promise<NodoCadena[]> {
  // personaId es el CUIL (la clave de la persona en dim_personas).
  const codigoRepa = 'personaId' in params ? await codigoReparticionDeCuil(params.personaId) : params.codigoRepa

  const nodoInicial = await prisma.dimOrganigrama.findUnique({ where: { codigoReparticion: codigoRepa } })
  if (!nodoInicial) throw AppError.notFound(`No se encontró nodo de organigrama para repartición: ${codigoRepa}`)

  const nodos = await prisma.$queryRaw<Array<{
    nivel: number
    codigo_reparticion: string
    desc_rep: string | null
    tipo: string
  }>>`
    WITH RECURSIVE cadena AS (
      SELECT codigo_reparticion, desc_rep, tipo, padre, 0 AS nivel
      FROM dim_organigrama
      WHERE codigo_reparticion = ${codigoRepa}
      UNION ALL
      SELECT o.codigo_reparticion, o.desc_rep, o.tipo, o.padre, c.nivel + 1
      FROM dim_organigrama o
      JOIN cadena c ON c.padre = o.codigo_reparticion
      WHERE c.padre IS NOT NULL AND c.padre != '' AND c.nivel < 30
    )
    SELECT nivel, codigo_reparticion, desc_rep, tipo FROM cadena ORDER BY nivel
  `

  const conductores = await listarConductoresDim(nodos.map((n) => n.codigo_reparticion))
  const porNodo = new Map<string, ConductorDim[]>()
  for (const c of conductores) porNodo.set(c.codRep, [...(porNodo.get(c.codRep) ?? []), c])

  return nodos.map((n) => {
    const c = elegirConductor(porNodo.get(n.codigo_reparticion) ?? [])
    return {
      nivel: Number(n.nivel),
      codigoReparticion: n.codigo_reparticion,
      descRep: n.desc_rep,
      tipo: n.tipo,
      conductor: c?.nombre ?? null,
      cargoLiteral: c?.literalPuesto ?? null,
      codigoCargo: c?.codigoCargo ?? null,
    }
  })
}
