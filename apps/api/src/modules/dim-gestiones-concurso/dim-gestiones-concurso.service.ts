import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { generarPdfGrupoSolicitudesAltaService } from '../../dominio/solicitudes/pdf.js'
import type { GestionesConcursoQuery } from '../../dominio/gestiones/dim-gestiones.schema.js'
import { armarDocumentosDeConcurso } from '../../dominio/gestiones/documentos.js'

const ESTADOS_SOLICITUD = ['aprobada', 'rechazada'] as const

/** concursoId de una gestión (para editar sus documentos desde Cobertura de vacantes). */
export async function concursoDeGestion(id: string): Promise<string> {
  const g = await prisma.dimGestionConcurso.findUnique({
    where: { id },
    select: { concursoId: true, tipo: true },
  })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo === 'ampliacion')
    throw AppError.conflict('La ampliación no tiene documentos de gestión')
  if (!g.concursoId) throw AppError.conflict('La gestión no tiene concurso asociado')
  return g.concursoId
}

function whereEstado(
  estado: NonNullable<GestionesConcursoQuery['estado']>,
): Prisma.DimGestionConcursoWhereInput {
  if (estado === 'autorizada_director') {
    // La solicitud de ampliación queda 'pendiente' tras la autorización del director y antes del SGRASV.
    return { concursoId: null, solicitudAlta: { is: { estado: 'pendiente' } } }
  }
  if ((ESTADOS_SOLICITUD as readonly string[]).includes(estado)) {
    return {
      concursoId: null,
      solicitudAlta: { is: { estado: estado as (typeof ESTADOS_SOLICITUD)[number] } },
    }
  }
  return {
    concurso: {
      is: {
        estado: estado as 'no_iniciado' | 'autorizado' | 'activo' | 'finalizado' | 'suspendido',
      },
    },
  }
}

function estadoDerivado(
  concurso: { estado: string } | null,
  solicitud: { estado: string } | null,
): string | null {
  if (concurso) return concurso.estado
  if (!solicitud) return null
  return solicitud.estado === 'pendiente' ? 'autorizada_director' : solicitud.estado
}

export async function listGestionesConcursoService(query: GestionesConcursoQuery) {
  const { page, limit, efector, codigoRegistro, estado, tipo, search } = query
  // Buscador: CUIL de la persona de la baja, expediente (documento de origen, de baja o de concurso) o código de cargo.
  let idsBusqueda: string[] | null = null
  if (search) {
    const like = `%${search}%`
    const cuil = search.replace(/\D/g, '')
    const filas = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT g.id::text AS id FROM dim_gestiones_concurso g
      LEFT JOIN dim_concurso co ON co.id = g.concurso_id
      LEFT JOIN dim_concurso_ceetps k ON k.concurso_id = co.id
      WHERE g.documento_origen ILIKE ${like} OR g.codigo_cargo ILIKE ${like}
        OR co.ee_concurso ILIKE ${like} OR co.ee_baja ILIKE ${like} OR k.expediente_concurso ILIKE ${like}
        ${
          cuil.length >= 6
            ? Prisma.sql`OR EXISTS (
          SELECT 1 FROM dim_actividad_hechos a
          WHERE (a.id_sial_rol = co.id_sial_rol_baja OR a.codigo_cargo = g.codigo_cargo OR a.codigo_cargo_base = g.codigo_cargo)
            AND a.cuil LIKE ${`%${cuil}%`})`
            : Prisma.empty
        }
      LIMIT 500`)
    idsBusqueda = filas.map((f) => f.id)
  }
  const where: Prisma.DimGestionConcursoWhereInput = {
    ...(idsBusqueda && { id: { in: idsBusqueda } }),
    ...(efector && { efector }),
    ...(codigoRegistro && { codigoRegistro }),
    ...(tipo && { tipo }),
    ...(estado && whereEstado(estado)),
  }
  const [total, items] = await Promise.all([
    prisma.dimGestionConcurso.count({ where }),
    prisma.dimGestionConcurso.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        efectorRel: { select: { sigla: true, nombre: true } },
        carrera: { select: { litCodReg: true } },
        concurso: {
          select: {
            id: true,
            estado: true,
            tipo: true,
            cph: { select: { fechaAutorizacion: true } },
            ceetps: { select: { fechaAutorizacion: true } },
          },
        },
        solicitudAlta: { select: { estado: true, expediente: true } },
      },
    }),
  ])
  // ¿La baja ya figura en Bajas SIAL? Se mira el puesto de la última actividad del cargo
  // (dim_puestos.bajas_exist lo marca la carga de Bajas Salud). Solo aplica a altas por baja y retenciones.
  const codigos = [
    ...new Set(
      items
        .filter((g) => g.tipo === 'alta_por_baja' || g.tipo === 'retencion_de_cargo')
        .map((g) => g.codigoCargo)
        .filter((c): c is string => !!c),
    ),
  ]
  const enBajaSial = new Map<string, boolean>()
  if (codigos.length) {
    const r = await prisma.$queryRaw<
      { codigo_cargo: string; bajas_exist: Date | null }[]
    >(Prisma.sql`
      SELECT DISTINCT ON (a.codigo_cargo) a.codigo_cargo, p.bajas_exist
      FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      WHERE a.codigo_cargo IN (${Prisma.join(codigos)})
      ORDER BY a.codigo_cargo, a.fecha_desde DESC, a.id DESC`)
    for (const x of r) enBajaSial.set(x.codigo_cargo, x.bajas_exist !== null)
  }
  const rows = items.map((g) => {
    const fechaAut =
      g.concurso?.cph?.fechaAutorizacion ?? g.concurso?.ceetps?.fechaAutorizacion ?? null
    return {
      id: g.id,
      createdAt: g.createdAt,
      tipo: g.tipo,
      documentoOrigen: g.documentoOrigen,
      codigoCargo: g.codigoCargo,
      puesto: g.puesto,
      especialidad: g.especialidad,
      efector: g.efectorRel,
      carrera: g.carrera
        ? { codigoRegistro: g.codigoRegistro, litCodReg: g.carrera.litCodReg }
        : null,
      concurso: g.concurso
        ? { id: g.concurso.id, estado: g.concurso.estado, tipo: g.concurso.tipo }
        : null,
      // null = no aplica (cobertura, ampliación) o el cargo no tiene actividad.
      enBajaSial:
        g.codigoCargo && enBajaSial.has(g.codigoCargo) ? enBajaSial.get(g.codigoCargo)! : null,
      estado: estadoDerivado(g.concurso, g.solicitudAlta),
      tieneAutorizacion: g.concurso
        ? fechaAut !== null
        : g.solicitudAlta !== null && g.solicitudAlta.estado !== 'rechazada',
      expediente: g.solicitudAlta?.expediente ?? null,
    }
  })
  return { rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
}

export async function getGestionDocumentosService(id: string) {
  const g = await prisma.dimGestionConcurso.findUnique({ where: { id } })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo === 'ampliacion') {
    throw AppError.conflict(
      'La ampliación no tiene documentos de gestión: usar /documento-solicitud',
    )
  }
  if (!g.concursoId) throw AppError.conflict('La gestión no tiene concurso asociado')
  return armarDocumentosDeConcurso(g.concursoId, {
    puesto: g.puesto,
    especialidad: g.especialidad,
    cantidad: g.cantidad,
  })
}

export async function getGestionDocumentoSolicitudService(id: string) {
  const g = await prisma.dimGestionConcurso.findUnique({
    where: { id },
    include: { solicitudAlta: { select: { expediente: true } } },
  })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo !== 'ampliacion') {
    throw AppError.conflict('Solo la ampliación tiene documento de solicitud: usar /documentos')
  }
  const expediente = g.solicitudAlta?.expediente
  if (!expediente)
    throw AppError.conflict('La solicitud de ampliación no tiene expediente asociado')
  return generarPdfGrupoSolicitudesAltaService(expediente)
}
