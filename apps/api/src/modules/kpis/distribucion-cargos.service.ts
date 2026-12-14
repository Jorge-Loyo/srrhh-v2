import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { DIM_CARGO_ESTADO } from '../../shared/dimCargoEstados.js'

export interface FilaDistribucionCargos {
  escalafon: string
  ocupado: number
  vacante: number
  concurso: number
  validacion_vacante: number
  total: number
}

export interface DistribucionCargos {
  filas: FilaDistribucionCargos[]
  totales: FilaDistribucionCargos
}

export async function getDistribucionCargosService(): Promise<DistribucionCargos> {
  // dim_cargos (la tabla legacy `cargos` dejó de actualizarse). "concurso" = cargo vigente vacante
  // con un concurso abierto.
  const rows = await prisma.$queryRaw<
    { escalafon: string; sub_estado: string | null; estado: string; concurso: boolean; count: bigint }[]
  >(Prisma.sql`
    SELECT COALESCE(k.lit_cod_reg, 'Sin carrera') AS escalafon,
           c.estado,
           c.sub_estado,
           EXISTS (SELECT 1 FROM dim_concurso dc
                   WHERE dc.codigo_cargo = c.codigo_cargo
                     AND dc.estado::text IN ('no_iniciado', 'autorizado', 'activo')) AS concurso,
           COUNT(*) AS count
    FROM dim_cargos c
    LEFT JOIN dim_carreras k ON k.codigo_registro = c.codigo_registro
    WHERE c.estado IN (${DIM_CARGO_ESTADO.VIGENTE}, ${DIM_CARGO_ESTADO.EN_VALIDACION})
    GROUP BY 1, 2, 3, 4
  `)

  // Agrupar por escalafón
  const map = new Map<string, FilaDistribucionCargos>()
  for (const row of rows) {
    if (!map.has(row.escalafon)) {
      map.set(row.escalafon, { escalafon: row.escalafon, ocupado: 0, vacante: 0, concurso: 0, validacion_vacante: 0, total: 0 })
    }
    const fila = map.get(row.escalafon)!
    const n = Number(row.count)
    if (row.estado === DIM_CARGO_ESTADO.EN_VALIDACION) {
      fila.validacion_vacante += n
    } else if (row.sub_estado === 'Ocupado') {
      fila.ocupado += n
    } else if (row.concurso) {
      fila.concurso += n
    } else {
      fila.vacante += n
    }
    fila.total += n
  }

  const filas = [...map.values()].sort((a, b) => b.total - a.total)

  const totales: FilaDistribucionCargos = filas.reduce(
    (acc, f) => ({
      escalafon: 'TOTAL',
      ocupado: acc.ocupado + f.ocupado,
      vacante: acc.vacante + f.vacante,
      concurso: acc.concurso + f.concurso,
      validacion_vacante: acc.validacion_vacante + f.validacion_vacante,
      total: acc.total + f.total,
    }),
    { escalafon: 'TOTAL', ocupado: 0, vacante: 0, concurso: 0, validacion_vacante: 0, total: 0 },
  )

  return { filas, totales }
}
