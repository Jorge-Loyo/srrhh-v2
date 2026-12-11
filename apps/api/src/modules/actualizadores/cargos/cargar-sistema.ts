// Carga del estado del sistema para la verificación de cargos. SOLO lecturas.
import { Prisma, type PrismaClient } from '@prisma/client'
import { normalizarRevista, type DatosSistema, type PuestoSistema } from './tipos.js'

const LOTE_PERSONAS = 5000

export async function cargarSistema(prisma: PrismaClient): Promise<DatosSistema> {
  const cargosDb = await prisma.dimCargos.findMany({
    select: {
      codigoCargo: true, codigoRegistro: true, efector: true, estado: true, subEstado: true,
      tipoOrigen: true, cargoRetenidoCodigo: true,
    },
  })
  const cargos = cargosDb.map((c) => ({
    codigo: c.codigoCargo, codigoRegistro: c.codigoRegistro, sigla: c.efector, estado: c.estado,
    subEstado: c.subEstado, tipoOrigen: c.tipoOrigen, cargoRetenidoCodigo: c.cargoRetenidoCodigo,
  }))

  const actDb = await prisma.dimActividadHechos.findMany({
    where: { fechaHasta: null },
    select: { idSialRol: true, cuil: true, codigoCargo: true, situacionRevista: true },
  })
  const actividades = actDb.map((a) => ({
    idSialRol: a.idSialRol, cuil: a.cuil, codigo: a.codigoCargo,
    revista: normalizarRevista(a.situacionRevista), situacionRevistaRaw: a.situacionRevista,
  }))

  const puestosDb = await prisma.dimPuestos.findMany({
    where: { idSialRol: { in: actividades.map((a) => a.idSialRol) } },
    select: { idSialRol: true, literalPuesto: true, hospitalSigla: true },
  })
  const puestos = new Map<string, PuestoSistema>()
  for (const p of puestosDb) puestos.set(p.idSialRol, { literalPuesto: p.literalPuesto, sigla: p.hospitalSigla })

  const cuils = [...new Set(actividades.map((a) => a.cuil).filter((c): c is string => !!c))]
  const nombres = new Map<string, string>()
  for (let i = 0; i < cuils.length; i += LOTE_PERSONAS) {
    const rows = await prisma.dimPersonas.findMany({
      where: { cuil: { in: cuils.slice(i, i + LOTE_PERSONAS) } },
      select: { cuil: true, apellidoNombre: true },
    })
    for (const r of rows) if (r.apellidoNombre) nombres.set(r.cuil, r.apellidoNombre)
  }

  // Solo un conteo: vacantes sin ningún concurso en curso (no se analizan concursos).
  const filas = await prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
    SELECT count(*)::int AS n FROM dim_cargos c
    WHERE lower(c.sub_estado) = 'vacante'
      AND NOT EXISTS (
        SELECT 1 FROM dim_concurso k
        WHERE k.codigo_cargo = c.codigo_cargo AND k.estado::text NOT IN ('finalizado', 'suspendido')
      )`)
  // Concursos abiertos: para no contar como "solo en el sistema" la vacante en concurso y cruzar con la Traza.
  const concursosDb = await prisma.dimConcurso.findMany({
    where: { estado: { notIn: ['finalizado', 'suspendido'] } },
    select: { id: true, codigoCargo: true, eeConcurso: true, eeBaja: true, efector: true },
  })
  const concursos = concursosDb.map((c) => ({ id: c.id, codigo: c.codigoCargo, eeConcurso: c.eeConcurso, eeBaja: c.eeBaja, efector: c.efector }))
  const cargosConConcurso = new Set(concursos.map((c) => c.codigo).filter((c): c is string => !!c))
  return { cargos, actividades, puestos, nombres, vacantesSinConcurso: filas[0]?.n ?? 0, cargosConConcurso, concursos }
}
