// Actividades abiertas del padrón vigente sin cargo en dim_cargos, de carreras que NO gestionamos:
// se les crea el cargo automáticamente (misma numeración que los puestos nuevos) y se vincula la actividad.
// Las de carreras gestionadas quedan sin cargo: aparecen en Incidencias > Puestos sin cargo para decidir.
import { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../../shared/dimCargoEstados.js'
import { clasificarGestionablesBulk } from './gestionables.js'
import { asignarCodigosCargoAutomatico } from './cargos-salud.js'

export interface CargoAutomaticoPropuesto {
  actividadId: number
  idSialRol: string
  cuil: string | null
  codigoRegistro: string | null
  literalPuesto: string | null
  especialidad: string | null
  efector: string
  codigoCargo: string
}

interface Candidata {
  actividad_id: number
  id_sial_rol: string
  cuil: string | null
  codigo_registro: string | null
  literal_puesto: string | null
  especialidad: string | null
  efector: string | null
}

/** Arma la propuesta sin escribir: qué cargo se crearía para cada actividad. */
export async function proponerCargosAutomaticosSinCodigo(db: typeof prisma = prisma): Promise<CargoAutomaticoPropuesto[]> {
  const candidatas = await db.$queryRaw<Candidata[]>(Prisma.sql`
    SELECT a.id::int AS actividad_id, a.id_sial_rol, a.cuil, pu.codigo_registro, pu.literal_puesto, pu.especialidad,
           ef.sigla AS efector
    FROM dim_actividad_hechos a
    JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
    LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
    WHERE a.fecha_hasta IS NULL
      AND pu.padron_exist = (SELECT max(padron_exist) FROM dim_puestos)
      AND NOT EXISTS (SELECT 1 FROM dim_cargos c WHERE c.codigo_cargo = a.codigo_cargo)
    ORDER BY a.id_sial_rol`)
  if (!candidatas.length) return []
  const clasif = await clasificarGestionablesBulk(
    candidatas.map((c) => ({ id: c.id_sial_rol, codigoRegistro: c.codigo_registro, literalPuesto: c.literal_puesto })),
  )
  // Solo carreras no gestionadas y con efector conocido (dim_cargos.efector tiene FK a dim_efectores).
  const noGestionadas = candidatas.filter((c) => !clasif.get(c.id_sial_rol) && c.efector)
  const codigos = new Map<string, string>()
  await asignarCodigosCargoAutomatico(
    noGestionadas.map((c) => c.id_sial_rol),
    new Map(noGestionadas.map((c) => [c.id_sial_rol, { codReg: c.codigo_registro, litPuesto: c.literal_puesto }])),
    codigos,
    db,
  )
  return noGestionadas.map((c) => ({
    actividadId: c.actividad_id,
    idSialRol: c.id_sial_rol,
    cuil: c.cuil,
    codigoRegistro: c.codigo_registro,
    literalPuesto: c.literal_puesto,
    especialidad: c.especialidad,
    efector: c.efector!,
    codigoCargo: codigos.get(c.id_sial_rol) ?? c.id_sial_rol,
  }))
}

/** Crea los cargos propuestos y vincula las actividades, en una transacción. Devuelve cuántas vinculó. */
export async function aplicarCargosAutomaticosSinCodigo(propuesta: CargoAutomaticoPropuesto[], db: typeof prisma = prisma): Promise<number> {
  if (!propuesta.length) return 0
  const carreras = new Set((await db.dimCarreras.findMany({ select: { codigoRegistro: true } })).map((c) => c.codigoRegistro))
  return db.$transaction(async (tx) => {
    await tx.dimCargos.createMany({
      data: propuesta.map((p) => ({
        codigoCargo: p.codigoCargo,
        codigoRegistro: p.codigoRegistro && carreras.has(p.codigoRegistro) ? p.codigoRegistro : null,
        efector: p.efector,
        literalPuestoLegacy: p.literalPuesto,
        especialidadLegacy: p.especialidad,
        estado: DIM_CARGO_ESTADO.VIGENTE,
        subEstado: p.cuil ? DIM_CARGO_SUB_ESTADO.OCUPADO : DIM_CARGO_SUB_ESTADO.VACANTE,
      })),
      skipDuplicates: true,
    })
    let vinculadas = 0
    for (const p of propuesta) {
      vinculadas += (await tx.dimActividadHechos.updateMany({
        where: { id: p.actividadId, fechaHasta: null },
        data: { codigoCargo: p.codigoCargo },
      })).count
    }
    return vinculadas
  }, { timeout: 120_000 })
}
