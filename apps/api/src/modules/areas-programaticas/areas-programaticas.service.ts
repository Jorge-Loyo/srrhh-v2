import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { listarConductoresDim, type ConductorDim } from '../organigrama/conduccion.dim.js'
import { rangoConduccion } from '../organigrama/organigrama.rango.js'
import { AppError } from '../../shared/errors/AppError.js'

// Quién trabaja en cada repartición sale del padrón (dim_puestos.cod_rep), igual que el árbol del
// organigrama. Las ocupaciones legacy dejaron de actualizarse. Vigente = sin fecha de fin o con fin futuro.
const PUESTO_VIGENTE = Prisma.sql`(pu.puesto_hasta IS NULL OR pu.puesto_hasta > CURRENT_DATE)`

// Tabla "Personal en {CeSAC/unidad}" — mismas columnas que el boceto
// (Nombre, Puesto, Escalafón), ordenado alfabético. El CUIL identifica a la persona.
async function listarPersonalPor(codigoRepa: string | null) {
  if (!codigoRepa) return []
  return prisma.$queryRaw<{
    personaId: string
    nombreApellido: string
    cuil: string
    puesto: string | null
    escalafon: string
  }[]>(Prisma.sql`
    SELECT pu.id_sial_rol AS "personaId",
           COALESCE(p.apellido_nombre, 'Sin datos de la persona') AS "nombreApellido",
           COALESCE(a.cuil, '') AS cuil,
           pu.literal_puesto AS puesto,
           COALESCE(k.lit_cod_reg, '') AS escalafon
    FROM dim_puestos pu
    LEFT JOIN LATERAL (
      SELECT h.cuil FROM dim_actividad_hechos h
      WHERE h.id_sial_rol = pu.id_sial_rol AND h.fecha_hasta IS NULL LIMIT 1
    ) a ON true
    LEFT JOIN dim_personas p ON p.cuil = a.cuil
    LEFT JOIN dim_carreras k ON k.codigo_registro = pu.codigo_registro
    WHERE pu.cod_rep = ${codigoRepa} AND ${PUESTO_VIGENTE}
    ORDER BY 2
  `)
}

export interface Jefe {
  nombre: string
  cuil: string
  cargo: string | null
}

// S23-10: jefe de un CeSAC/unidad fija — resuelto en runtime (no es dato del
// decreto): el conductor activo de mayor jerarquía de su repartición, el mismo
// origen y criterio que el árbol del organigrama. Un CeSAC/unidad sin
// codigoReparticion propio (ver seed S23-3) no tiene jefe: no es un error.
async function getJefeService(codigoRepa: string | null): Promise<Jefe | null> {
  if (!codigoRepa) return null
  const rango = (c: ConductorDim) =>
    rangoConduccion(c.codigoRegistro ?? undefined, c.jcat, c.escalafon, c.codigoCargo)
  const [jefe] = (await listarConductoresDim([codigoRepa]))
    .filter((c) => (c.situacionRevista ?? '').trim().toLowerCase() === 'activo')
    .sort((a, b) => rango(a) - rango(b))
  return jefe ? { nombre: jefe.nombre, cuil: jefe.cuil, cargo: jefe.literalPuesto } : null
}

// ─────────────────────────────────────────────────────────────────────────
// Áreas Programáticas
// ─────────────────────────────────────────────────────────────────────────

export async function listAreasProgramaticasService() {
  return prisma.$queryRaw<{
    id: string
    nombre: string
    hospitalSigla: string
    hospitalNombre: string
    cesacs: bigint
    cargosVigentes: bigint
  }[]>(Prisma.sql`
    SELECT ap.id, ap.nombre, h.sigla AS "hospitalSigla", h.nombre AS "hospitalNombre",
           count(DISTINCT cs.id) AS cesacs,
           count(pu.id_sial_rol)::bigint AS "cargosVigentes"
    FROM areas_programaticas ap
    JOIN hospitales h ON h.id = ap.hospital_id
    LEFT JOIN cesacs cs ON cs.area_programatica_id = ap.id
    LEFT JOIN dim_puestos pu ON pu.cod_rep = cs.codigo_reparticion AND ${PUESTO_VIGENTE}
    GROUP BY ap.id, ap.nombre, h.sigla, h.nombre
    ORDER BY ap.nombre
  `).then((rows) => rows.map((r) => ({ ...r, cesacs: Number(r.cesacs), cargosVigentes: Number(r.cargosVigentes) })))
}

export async function getAreaProgramaticaByIdService(id: string) {
  const ap = await prisma.areaProgramatica.findUnique({
    where: { id },
    include: { hospital: true },
  })
  if (!ap) throw AppError.notFound('Área Programática no encontrada')

  const cesacs = await prisma.$queryRaw<{
    id: string
    numero: number
    direccion: string | null
    barrio: string | null
    nivel: string
    codigoReparticion: string | null
    cargosVigentes: bigint
  }[]>(Prisma.sql`
    SELECT cs.id, cs.numero, cs.direccion, cs.barrio, cs.nivel,
           cs.codigo_reparticion AS "codigoReparticion",
           count(pu.id_sial_rol)::bigint AS "cargosVigentes"
    FROM cesacs cs
    LEFT JOIN dim_puestos pu ON pu.cod_rep = cs.codigo_reparticion AND ${PUESTO_VIGENTE}
    WHERE cs.area_programatica_id = ${id}::uuid
    GROUP BY cs.id, cs.numero, cs.direccion, cs.barrio, cs.nivel, cs.codigo_reparticion
    ORDER BY cs.numero
  `)

  const cargosVigentes = cesacs.reduce((acc, c) => acc + Number(c.cargosVigentes), 0)

  // S23-11: columna "Jefe" en la tabla de CeSACs de la AP — mismo
  // getJefeService que el detalle de CeSAC, resuelto en paralelo por fila.
  const jefes = await Promise.all(cesacs.map((c) => getJefeService(c.codigoReparticion)))

  return {
    id: ap.id,
    nombre: ap.nombre,
    hospital: { id: ap.hospital.id, sigla: ap.hospital.sigla, nombre: ap.hospital.nombre },
    cargosVigentes,
    cesacs: cesacs.map((c, i) => ({
      id: c.id,
      numero: c.numero,
      direccion: c.direccion,
      barrio: c.barrio,
      nivel: c.nivel,
      cargosVigentes: Number(c.cargosVigentes),
      jefe: jefes[i],
    })),
  }
}

// ─────────────────────────────────────────────────────────────────────────
// CeSACs
// ─────────────────────────────────────────────────────────────────────────

export async function getCesacByIdService(id: string) {
  const cesac = await prisma.cesac.findUnique({
    where: { id },
    include: { areaProgramatica: { include: { hospital: true } } },
  })
  if (!cesac) throw AppError.notFound('CeSAC no encontrado')

  const [personal, jefe] = await Promise.all([
    listarPersonalPor(cesac.codigoReparticion),
    getJefeService(cesac.codigoReparticion),
  ])

  return {
    id: cesac.id,
    numero: cesac.numero,
    direccion: cesac.direccion,
    barrio: cesac.barrio,
    nivel: cesac.nivel,
    areaProgramatica: {
      id: cesac.areaProgramatica.id,
      nombre: cesac.areaProgramatica.nombre,
      hospital: {
        id: cesac.areaProgramatica.hospital.id,
        sigla: cesac.areaProgramatica.hospital.sigla,
        nombre: cesac.areaProgramatica.hospital.nombre,
      },
    },
    cargosVigentes: personal.length,
    jefe,
    personal,
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Unidades fijas (CEMAR / Centro Odontológico Infantil / Red de Odontología)
// ─────────────────────────────────────────────────────────────────────────

export async function listUnidadesFijasService() {
  return prisma.$queryRaw<{
    id: string
    nombre: string
    tipo: string
    nivelOrganico: string
    cargosVigentes: bigint
  }[]>(Prisma.sql`
    SELECT u.id, u.nombre, u.tipo, u.nivel_organico AS "nivelOrganico",
           count(pu.id_sial_rol)::bigint AS "cargosVigentes"
    FROM unidades_fijas_apayc u
    LEFT JOIN dim_puestos pu ON pu.cod_rep = u.codigo_reparticion AND ${PUESTO_VIGENTE}
    GROUP BY u.id, u.nombre, u.tipo, u.nivel_organico
    ORDER BY u.nombre
  `).then((rows) => rows.map((r) => ({ ...r, cargosVigentes: Number(r.cargosVigentes) })))
}

export async function getUnidadFijaByIdService(id: string) {
  const unidad = await prisma.unidadFijaApayC.findUnique({ where: { id } })
  if (!unidad) throw AppError.notFound('Unidad fija no encontrada')

  const [personal, jefe] = await Promise.all([
    listarPersonalPor(unidad.codigoReparticion),
    getJefeService(unidad.codigoReparticion),
  ])

  return {
    id: unidad.id,
    nombre: unidad.nombre,
    tipo: unidad.tipo,
    nivelOrganico: unidad.nivelOrganico,
    cargosVigentes: personal.length,
    jefe,
    personal,
  }
}
