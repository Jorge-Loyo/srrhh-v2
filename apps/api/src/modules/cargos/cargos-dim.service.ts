// Listado de /cargos sobre el esquema nuevo (dim_cargos). La lista reutiliza listDimCargosService;
// acá viven el resumen por estado y los catálogos de los filtros.
import { prisma } from '../../shared/prisma.js'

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
