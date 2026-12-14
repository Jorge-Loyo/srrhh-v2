// Indicadores de cargos (Reportes) sobre dim_cargos. Solo el mes en curso: las tablas nuevas guardan el
// estado actual de cada cargo y no su historia, así que no se puede reconstruir el mes anterior ni fechar
// los pasajes a no vigente. La clasificación y el armado de la respuesta son los de siempre.
import { Prisma } from '@prisma/client'
import type { CargosIndicadores, CargosIndicadoresPeriodo } from '@srrhh/types'
import { prisma } from '../../shared/prisma.js'
import { DIM_CARGO_ESTADO } from '../../shared/dimCargoEstados.js'
import type { CargosIndicadoresQuery } from './cargos-indicadores.schema.js'
import {
  clasificarFilas,
  construirRespuesta,
  fechaCivilArgentina,
  resolverPeriodos,
  verificarConciliacion,
  type PeriodoResuelto,
} from './cargos-indicadores.clasificacion.js'

interface LoggerLike {
  error: (o: unknown, msg?: string) => void
  warn: (o: unknown, msg?: string) => void
}

const SIN_HISTORIA = 'las tablas nuevas no guardan el historial de estados'

const ESTADO: Record<string, string> = {
  [DIM_CARGO_ESTADO.VIGENTE]: 'vigente',
  [DIM_CARGO_ESTADO.EN_VALIDACION]: 'validacion_vacante',
  [DIM_CARGO_ESTADO.NO_VIGENTE]: 'no_vigente',
}

interface FilaSql {
  codigo_registro: string | null
  estado: string | null
  sits: string[] | null
  concurso: boolean
  n: number
}

/** La pantalla filtra por los ids de hospital y código de registro; dim_cargos usa sigla y código. */
async function filtros(q: CargosIndicadoresQuery): Promise<Prisma.Sql> {
  const [hospital, carrera] = await Promise.all([
    q.hospitalId ? prisma.hospital.findUnique({ where: { id: q.hospitalId }, select: { sigla: true } }) : null,
    q.codigoRegistroId ? prisma.codigoRegistro.findUnique({ where: { id: q.codigoRegistroId }, select: { codigo: true } }) : null,
  ])
  return Prisma.sql`${q.hospitalId ? Prisma.sql`AND c.efector = ${hospital?.sigla ?? '__ninguno__'}` : Prisma.empty}
    ${q.codigoRegistroId ? Prisma.sql`AND ltrim(c.codigo_registro, '0') = ltrim(${carrera?.codigo ?? '__ninguno__'}, '0')` : Prisma.empty}`
}

// Ocupado / vacante sale del sub_estado del cargo (igual que Gestión de cargos y Distribución); la actividad
// abierta solo aporta la situación de revista.
function consulta(f: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    WITH occ AS (
      SELECT codigo_cargo,
             array_agg(DISTINCT coalesce(nullif(lower(unaccent(trim(situacion_revista))), ''), '(sin dato)')) AS sits
      FROM dim_actividad_hechos
      WHERE fecha_hasta IS NULL AND codigo_cargo IS NOT NULL
      GROUP BY codigo_cargo
    )
    SELECT c.codigo_registro, c.estado,
           CASE WHEN c.sub_estado = 'Ocupado' THEN coalesce(occ.sits, ARRAY['(sin dato)']) END AS sits,
           EXISTS (SELECT 1 FROM dim_concurso dc WHERE dc.codigo_cargo = c.codigo_cargo
                     AND dc.estado::text IN ('no_iniciado', 'autorizado', 'activo')) AS concurso,
           count(*)::int AS n
    FROM dim_cargos c
    LEFT JOIN occ ON occ.codigo_cargo = c.codigo_cargo
    WHERE TRUE ${f}
    GROUP BY 1, 2, 3, 4`
}

const periodo = (p: PeriodoResuelto, disponible: boolean): CargosIndicadoresPeriodo => ({
  mes: p.mes,
  desde: p.desde,
  fechaCorte: p.fechaCorte,
  modo: p.modo,
  disponible,
  motivoNoDisponible: disponible ? null : SIN_HISTORIA,
})

export async function getCargosIndicadoresDimService(
  query: CargosIndicadoresQuery,
  log: LoggerLike,
  now: Date = new Date(),
): Promise<CargosIndicadores> {
  const per = resolverPeriodos(query.mes, fechaCivilArgentina(now)) // lanza 400 si el mes es futuro
  const vivo = per.actual.modo === 'vivo'

  const [carreras, filas] = await Promise.all([
    prisma.dimCarreras.findMany({ select: { codigoRegistro: true, litCodReg: true } }),
    vivo ? filtros(query).then((f) => prisma.$queryRaw<FilaSql[]>(consulta(f))) : Promise.resolve(null),
  ])

  const hojas = filas
    ? clasificarFilas(
        filas.map((r) => ({
          carreraId: r.codigo_registro,
          estado: ESTADO[r.estado ?? ''] ?? String(r.estado),
          edRel: 'le' as const,
          sits: r.sits,
          sitAprox: false,
          concurso: r.concurso ? ('si' as const) : ('no' as const),
          pasoAprox: false,
          n: Number(r.n),
        })),
        'vivo',
      )
    : null

  const totalBase = filas ? filas.reduce((s, r) => s + Number(r.n), 0) : null
  const concil = hojas && totalBase !== null ? verificarConciliacion(hojas, totalBase) : null
  if (concil && !concil.ok) {
    log.error({ totalBase, derivado: concil.total }, 'cargos-indicadores: la suma de hojas no coincide con el total de cargos')
  }

  const sinDatos = { pasaron: null, personas: null, personasFecha: null }
  const r = construirRespuesta({
    actual: { periodo: periodo(per.actual, vivo), filas: hojas, ...sinDatos },
    anterior: { periodo: periodo(per.anterior, false), filas: null, ...sinDatos },
    carreras: carreras.map((c) => ({ id: c.codigoRegistro, codigo: c.codigoRegistro, literal: c.litCodReg })),
    carreraFiltrada: Boolean(query.codigoRegistroId),
    hospitalFiltrado: Boolean(query.hospitalId),
    conciliacion: { ok: concil?.ok ?? true, totalActual: concil?.total ?? null, totalAnterior: null },
    noVigenteSinFecha: null,
  })
  // La referencia de personas salía de la tabla de snapshots vieja.
  return { ...r, tablas: r.tablas.map((t) => ({ ...t, columnas: t.columnas.filter((c) => c.id !== 'personas_ref') })) }
}
