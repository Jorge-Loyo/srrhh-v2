// Listado de /cargos sobre el esquema nuevo (dim_cargos). La lista reutiliza listDimCargosService;
// acá viven el resumen por estado, los catálogos de los filtros y la exportación a Excel.
import { createRequire } from 'node:module'
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { construirWhereDimCargos } from '../dim-incidencias/dim-incidencias.service.js'
import type { DimCargosQuery } from '../dim-incidencias/dim-incidencias.schema.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  utils: { json_to_sheet: (d: unknown[]) => unknown; book_new: () => unknown; book_append_sheet: (b: unknown, s: unknown, n: string) => void }
  write: (b: unknown, o: Record<string, unknown>) => Buffer
}

interface OcupanteExport {
  codigo_cargo: string
  id_sial_rol: string
  cuil: string | null
  situacion_revista: string | null
  fecha_desde: Date | null
  fecha_hasta: Date | null
  apellido_nombre: string | null
  cod_rep: string | null
  desc_rep: string | null
  doc_resp_baja: string | null
}

const fecha = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')

/** Detalle de un cargo de dim_cargos: datos, historial de ocupantes y concursos. */
export async function detalleCargoDimService(codigoCargo: string) {
  const cargo = await prisma.dimCargos.findUnique({
    where: { codigoCargo },
    include: {
      dimCarrera: { select: { litCodReg: true } },
      dimTipoCargo: { select: { nombre: true } },
      dimEspecialidad: { select: { nombre: true } },
      dimEfector: { select: { sigla: true, nombre: true, nombreCompleto: true } },
    },
  })
  if (!cargo) return null
  const [actividades, concursos] = await Promise.all([
    prisma.$queryRaw<{
      id_sial_rol: string; cuil: string | null; apellido_nombre: string | null; situacion_revista: string | null
      fecha_desde: Date | null; fecha_hasta: Date | null; cod_rep: string | null; desc_rep: string | null
      doc_respald_alta: string | null; doc_resp_baja: string | null; motivo_baja: string | null
    }[]>(Prisma.sql`
      SELECT a.id_sial_rol, a.cuil, p.apellido_nombre, a.situacion_revista, a.fecha_desde, a.fecha_hasta,
             pu.cod_rep, pu.desc_rep, pu.doc_respald_alta, pu.doc_resp_baja, pu.motivo_baja
      FROM dim_actividad_hechos a
      LEFT JOIN dim_personas p ON p.cuil = a.cuil
      LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
      WHERE a.codigo_cargo = ${codigoCargo}
      ORDER BY a.fecha_hasta DESC NULLS FIRST, a.fecha_desde DESC
      LIMIT 50`),
    prisma.dimConcurso.findMany({
      where: { codigoCargo },
      orderBy: { createdAt: 'desc' },
      select: { id: true, tipo: true, estado: true, etapa: true, eeConcurso: true, motivoOrigen: true, createdAt: true },
    }),
  ])
  const actual = actividades.find((a) => a.fecha_hasta === null) ?? actividades[0] ?? null
  // Vacante: manda la repartición asignada (reglas.md §5); si no hay, la del último puesto.
  const asignada = actual?.fecha_hasta === null ? null : (await prisma.$queryRaw<{ cod: string; nombre: string | null }[]>(Prisma.sql`
    SELECT r.codigo_reparticion AS cod, og.desc_rep AS nombre FROM dim_cargos_reparticion r
    LEFT JOIN dim_organigrama og ON og.codigo_reparticion = r.codigo_reparticion
    WHERE r.codigo_cargo = ${codigoCargo} LIMIT 1`))[0] ?? null
  return {
    codigoCargo: cargo.codigoCargo,
    estado: cargo.estado,
    subEstado: cargo.subEstado,
    modalidad: cargo.modalidad,
    efector: cargo.dimEfector ? { sigla: cargo.dimEfector.sigla, nombre: cargo.dimEfector.nombreCompleto || cargo.dimEfector.nombre } : cargo.efector ? { sigla: cargo.efector, nombre: null } : null,
    codigoRegistro: cargo.codigoRegistro,
    carrera: cargo.dimCarrera?.litCodReg ?? null,
    puesto: cargo.dimTipoCargo?.nombre ?? cargo.literalPuestoLegacy ?? null,
    especialidad: cargo.dimEspecialidad?.nombre ?? cargo.especialidadLegacy ?? null,
    reparticion: asignada ? { codigo: asignada.cod, nombre: asignada.nombre ?? asignada.cod }
      : actual?.desc_rep ? { codigo: actual.cod_rep, nombre: actual.desc_rep } : null,
    cargoBaseCodigo: cargo.cargoBaseCodigo,
    cargoRetenidoCodigo: cargo.cargoRetenidoCodigo,
    periodoDesde: cargo.periodoDesde,
    periodoHasta: cargo.periodoHasta,
    ocupantes: actividades.map((a) => ({
      idSialRol: a.id_sial_rol, cuil: a.cuil, apellidoNombre: a.apellido_nombre, situacionRevista: a.situacion_revista,
      desde: a.fecha_desde, hasta: a.fecha_hasta, docAlta: a.doc_respald_alta, docBaja: a.doc_resp_baja, motivoBaja: a.motivo_baja,
    })),
    concursos,
  }
}

/** Excel con todos los cargos del filtro actual (sin paginar), con su ocupante o último ocupante. */
export async function exportCargosDimService(q: Omit<DimCargosQuery, 'page' | 'limit'>): Promise<Buffer> {
  const where = await construirWhereDimCargos({ ...q, universo: undefined })
  const cargos = await prisma.dimCargos.findMany({
    where,
    orderBy: { codigoCargo: 'asc' },
    include: {
      dimCarrera: { select: { litCodReg: true } },
      dimTipoCargo: { select: { nombre: true } },
      dimEspecialidad: { select: { nombre: true } },
    },
  })
  // Ocupante actual (o último) de cada cargo, en una sola consulta (acotada a los cargos del filtro si son pocos).
  const codigos = cargos.map((c) => c.codigoCargo)
  const soloEstos = codigos.length > 0 && codigos.length <= 5000 ? Prisma.sql`AND a.codigo_cargo IN (${Prisma.join(codigos)})` : Prisma.empty
  const ocupantes = codigos.length === 0 ? [] : await prisma.$queryRaw<OcupanteExport[]>(Prisma.sql`
    SELECT DISTINCT ON (a.codigo_cargo) a.codigo_cargo, a.id_sial_rol, a.cuil, a.situacion_revista, a.fecha_desde, a.fecha_hasta,
           p.apellido_nombre, pu.cod_rep, pu.desc_rep, pu.doc_resp_baja
    FROM dim_actividad_hechos a
    LEFT JOIN dim_personas p ON p.cuil = a.cuil
    LEFT JOIN dim_puestos pu ON pu.id_sial_rol = a.id_sial_rol
    WHERE a.codigo_cargo IS NOT NULL ${soloEstos}
    ORDER BY a.codigo_cargo, a.fecha_hasta DESC NULLS FIRST, a.fecha_desde DESC`)
  const porCargo = new Map(ocupantes.map((o) => [o.codigo_cargo, o]))
  const filas = cargos.map((c) => {
    const o = porCargo.get(c.codigoCargo)
    const vigente = !!o && o.fecha_hasta === null
    return {
      'Código de cargo': c.codigoCargo,
      'Repartición': o?.desc_rep ?? '',
      'Código de repartición': o?.cod_rep ?? '',
      'Puesto': c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy ?? '',
      'Especialidad': c.dimEspecialidad?.nombre ?? c.especialidadLegacy ?? '',
      'Código de registro': c.codigoRegistro ?? '',
      'Carrera': c.dimCarrera?.litCodReg ?? '',
      'Efector': c.efector ?? '',
      'Modalidad': c.modalidad ?? '',
      'Estado': c.estado ?? '',
      'Sub-estado': c.subEstado ?? '',
      'Ocupante': o?.apellido_nombre ?? '',
      'CUIL': o?.cuil ?? '',
      'Id SIAL rol': o?.id_sial_rol ?? '',
      'Ocupación': o ? (vigente ? 'Actual' : 'Último ocupante') : '',
      'Situación de revista': vigente ? (o?.situacion_revista ?? '') : '',
      'En el padrón desde': fecha(o?.fecha_desde ?? null),
      'Hasta': fecha(o?.fecha_hasta ?? null),
      'Expediente de baja': vigente ? '' : (o?.doc_resp_baja ?? ''),
    }
  })
  const libro = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Cargos')
  return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx', compression: true })
}

export interface ResumenCargosDim {
  total: number
  porEstado: { estado: string | null; subEstado: string | null; cantidad: number }[]
}

/** Cantidad de cargos por estado y sub-estado, con los mismos filtros de efector y carrera. */
export async function resumenCargosDimService(f: { efector?: string; codigoRegistro?: string }): Promise<ResumenCargosDim> {
  const grupos = await prisma.dimCargos.groupBy({
    by: ['estado', 'subEstado'],
    where: {
      ...(f.efector && { efector: f.efector }),
      ...(f.codigoRegistro && { codigoRegistro: f.codigoRegistro }),
    },
    _count: { _all: true },
  })
  const porEstado = grupos
    .map((g) => ({ estado: g.estado, subEstado: g.subEstado, cantidad: g._count._all }))
    .sort((a, b) => b.cantidad - a.cantidad)
  return { total: porEstado.reduce((s, g) => s + g.cantidad, 0), porEstado }
}

/**
 * Catálogos de los filtros de /cargos: los efectores activos y las carreras que tienen cargos, y todos los
 * puestos y especialidades activos (no solo los de concursos, como el catálogo de la etapa 1).
 */
export async function catalogosCargosDimService() {
  const [conCargos, carrerasConCargos, efectores, carreras, puestos, especialidades] = await Promise.all([
    prisma.dimCargos.groupBy({ by: ['efector'] }),
    prisma.dimCargos.groupBy({ by: ['codigoRegistro'] }),
    prisma.dimEfectores.findMany({ where: { activo: true }, select: { sigla: true, nombre: true }, orderBy: { sigla: 'asc' } }),
    prisma.dimCarreras.findMany({ select: { codigoRegistro: true, litCodReg: true }, orderBy: { codigoRegistro: 'asc' } }),
    prisma.dimTiposCargos.findMany({ where: { activo: true }, select: { id: true, nombre: true, codigoRegistro: true }, orderBy: { nombre: 'asc' } }),
    prisma.dimEspecialidades.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipoCargoid: true }, orderBy: { nombre: 'asc' } }),
  ])
  const siglas = new Set(conCargos.map((g) => g.efector).filter(Boolean))
  const crs = new Set(carrerasConCargos.map((g) => g.codigoRegistro).filter(Boolean))
  const puestosValidos = puestos.filter((p) => !/sin especificar/i.test(p.nombre))
  const idsPuestos = new Set(puestosValidos.map((p) => p.id))
  return {
    efectores: efectores.filter((e) => siglas.has(e.sigla)),
    carreras: carreras.filter((c) => crs.has(c.codigoRegistro)).map((c) => ({ ...c, tipoConcurso: '' })),
    puestos: puestosValidos.map((p) => ({ ...p, prefijosPermitidos: [] as string[] })),
    especialidades: especialidades.filter((e) => idsPuestos.has(e.tipoCargoid)),
  }
}
