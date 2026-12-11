// D3 — personas del módulo CEETPS sobre dim_*: se identifican por CUIL (dim_personas) y el "cargo vigente
// ocupado" es una actividad abierta (dim_actividad_hechos) sobre un cargo Vigente de dim_cargos, el mismo
// criterio que usa /personas?conCargoVigente=true. Ver CEETPS_MODULO_SOBRE_DIM.md.
import { DIM_CARGO_ESTADO } from '../../../shared/dimCargoEstados.js'
import type { Db } from './ceetpsDim.js'

export interface PersonaConCargoVigente {
  cuil: string
  apellidoNombre: string
  hospitalNombre: string | null
  puesto: string | null
}

/** Persona activa con un cargo vigente ocupado (el de la actividad abierta más reciente), o null. */
export async function personaConCargoVigente(db: Db, cuil: string): Promise<PersonaConCargoVigente | null> {
  const persona = await db.dimPersonas.findUnique({ where: { cuil }, select: { cuil: true, apellidoNombre: true, activo: true } })
  if (!persona || !persona.activo) return null
  const abiertas = await db.dimActividadHechos.findMany({
    where: { cuil, fechaHasta: null, codigoCargo: { not: null } },
    orderBy: { fechaDesde: 'desc' },
    select: { codigoCargo: true },
  })
  if (abiertas.length === 0) return null
  const vigentes = await db.dimCargos.findMany({
    where: { codigoCargo: { in: abiertas.map((a) => a.codigoCargo!) }, estado: DIM_CARGO_ESTADO.VIGENTE },
    select: {
      codigoCargo: true,
      literalPuestoLegacy: true,
      efector: true,
      dimTipoCargo: { select: { nombre: true } },
      dimEfector: { select: { nombre: true } },
    },
  })
  const cargo = abiertas.map((a) => vigentes.find((v) => v.codigoCargo === a.codigoCargo)).find(Boolean)
  if (!cargo) return null
  return {
    cuil: persona.cuil,
    apellidoNombre: persona.apellidoNombre ?? persona.cuil,
    hospitalNombre: cargo.dimEfector?.nombre ?? cargo.efector ?? null,
    puesto: cargo.dimTipoCargo?.nombre ?? cargo.literalPuestoLegacy ?? null,
  }
}
