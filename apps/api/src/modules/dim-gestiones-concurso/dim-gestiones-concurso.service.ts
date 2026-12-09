import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { generarPdfGrupoSolicitudesAltaService } from '../solicitudes-alta/solicitudes-alta.pdf.js'
import type { GestionesConcursoQuery } from './dim-gestiones-concurso.schema.js'

const ESTADOS_SOLICITUD = ['aprobada', 'rechazada'] as const

function normalizar(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

// Reproduce la regla de unificadorPuesto del legacy ('Suplente de Guardia' / 'Jefaturas') a partir del
// literal del puesto, porque dim_* no guarda el unificador.
export function esSuplenteDeGuardia(puesto: string | null | undefined): boolean {
  return /sup.*guardia/.test(normalizar(puesto))
}
export function esJefaturaPuesto(puesto: string | null | undefined): boolean {
  return /^jef[ea]\b/.test(normalizar(puesto))
}

function whereEstado(estado: NonNullable<GestionesConcursoQuery['estado']>): Prisma.DimGestionConcursoWhereInput {
  if (estado === 'autorizada_director') {
    // La solicitud de ampliación queda 'pendiente' tras la autorización del director y antes del SGRASV.
    return { concursoId: null, solicitudAlta: { is: { estado: 'pendiente' } } }
  }
  if ((ESTADOS_SOLICITUD as readonly string[]).includes(estado)) {
    return { concursoId: null, solicitudAlta: { is: { estado: estado as (typeof ESTADOS_SOLICITUD)[number] } } }
  }
  return { concurso: { is: { estado: estado as 'no_iniciado' | 'autorizado' | 'activo' | 'finalizado' | 'suspendido' } } }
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
  const { page, limit, efector, codigoRegistro, estado, tipo } = query
  const where: Prisma.DimGestionConcursoWhereInput = {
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
        efectorRel:    { select: { sigla: true, nombre: true } },
        carrera:       { select: { litCodReg: true } },
        concurso:      {
          select: {
            id: true, estado: true, tipo: true,
            cph:    { select: { fechaAutorizacion: true } },
            ceetps: { select: { fechaAutorizacion: true } },
          },
        },
        solicitudAlta: { select: { estado: true, expediente: true } },
      },
    }),
  ])
  // ¿La baja ya figura en Bajas SIAL? Se mira el puesto de la última actividad del cargo
  // (dim_puestos.bajas_exist lo marca la carga de Bajas Salud). Solo aplica a altas por baja y retenciones.
  const codigos = [...new Set(items.filter((g) => g.tipo === 'alta_por_baja' || g.tipo === 'retencion_de_cargo').map((g) => g.codigoCargo).filter((c): c is string => !!c))]
  const enBajaSial = new Map<string, boolean>()
  if (codigos.length) {
    const r = await prisma.$queryRaw<{ codigo_cargo: string; bajas_exist: Date | null }[]>(Prisma.sql`
      SELECT DISTINCT ON (a.codigo_cargo) a.codigo_cargo, p.bajas_exist
      FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      WHERE a.codigo_cargo IN (${Prisma.join(codigos)})
      ORDER BY a.codigo_cargo, a.fecha_desde DESC, a.id DESC`)
    for (const x of r) enBajaSial.set(x.codigo_cargo, x.bajas_exist !== null)
  }
  const rows = items.map((g) => {
    const fechaAut = g.concurso?.cph?.fechaAutorizacion ?? g.concurso?.ceetps?.fechaAutorizacion ?? null
    return {
      id:               g.id,
      createdAt:        g.createdAt,
      tipo:             g.tipo,
      documentoOrigen:  g.documentoOrigen,
      codigoCargo:      g.codigoCargo,
      puesto:           g.puesto,
      especialidad:     g.especialidad,
      efector:          g.efectorRel,
      carrera:          g.carrera ? { codigoRegistro: g.codigoRegistro, litCodReg: g.carrera.litCodReg } : null,
      concurso:         g.concurso ? { id: g.concurso.id, estado: g.concurso.estado, tipo: g.concurso.tipo } : null,
      // null = no aplica (cobertura, ampliación) o el cargo no tiene actividad.
      enBajaSial:       g.codigoCargo && enBajaSial.has(g.codigoCargo) ? enBajaSial.get(g.codigoCargo)! : null,
      estado:           estadoDerivado(g.concurso, g.solicitudAlta),
      tieneAutorizacion: g.concurso
        ? fechaAut !== null
        : g.solicitudAlta !== null && g.solicitudAlta.estado !== 'rechazada',
      expediente:       g.solicitudAlta?.expediente ?? null,
    }
  })
  return { rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
}

export async function getGestionDocumentosService(id: string) {
  const g = await prisma.dimGestionConcurso.findUnique({ where: { id } })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo === 'ampliacion') {
    throw AppError.conflict('La ampliación no tiene documentos de gestión: usar /documento-solicitud')
  }
  if (!g.concursoId) throw AppError.conflict('La gestión no tiene concurso asociado')
  return armarDocumentosDeConcurso(g.concursoId, { puesto: g.puesto, especialidad: g.especialidad, cantidad: g.cantidad })
}

/**
 * Datos dim para los PDF de validación y autorización de un concurso (los usan la gestión de origen y el
 * wizard de etapa 1). La persona de la baja sale de id_sial_rol_baja; si no resuelve, del último ocupante.
 */
export async function armarDocumentosDeConcurso(
  concursoId: string,
  g: { puesto?: string | null; especialidad?: string | null; cantidad?: number } | null = null,
) {
  const c = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    include: {
      cph: true, ceetps: true,
      efectorRel:   { select: { sigla: true, nombre: true, nombreCompleto: true } },
      tipoCargo:    { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
    },
  })
  if (!c) throw AppError.notFound('Concurso de la gestión no encontrado')

  let persona: { cuil: string; apellidoNombre: string | null } | null = null
  let cuil: string | null = null
  if (c.idSialRolBaja) {
    const act = await prisma.dimActividadHechos.findFirst({
      where: { idSialRol: c.idSialRolBaja, cuil: { not: null } },
      orderBy: { fechaDesde: 'desc' },
      select: { cuil: true },
    })
    cuil = act?.cuil ?? null
  }
  if (!cuil && c.codigoCargo) {
    const act = await prisma.dimActividadHechos.findFirst({
      where: { codigoCargo: c.codigoCargo, cuil: { not: null } },
      orderBy: { fechaDesde: 'desc' },
      select: { cuil: true },
    })
    cuil = act?.cuil ?? null
  }
  if (cuil) {
    const p = await prisma.dimPersonas.findUnique({ where: { cuil }, select: { cuil: true, apellidoNombre: true } })
    persona = p ?? { cuil, apellidoNombre: null }
  }

  const detalle = c.cph ?? c.ceetps
  const puesto = g?.puesto ?? c.tipoCargo?.nombre ?? null
  const especialidad = g?.especialidad ?? c.especialidad?.nombre ?? null
  const fechaAutorizacion = detalle?.fechaAutorizacion ?? null
  return {
    concursoTipo:           c.tipo,
    motivoOrigen:           c.motivoOrigen,
    // Los documentos usan el nombre completo del efector ("HGACD - Hospital General de Agudos ...").
    efector:                c.efectorRel && { sigla: c.efectorRel.sigla, nombre: c.efectorRel.nombreCompleto || c.efectorRel.nombre },
    codigoRegistro:         c.codigoRegistro,
    puesto,
    especialidad,
    puestoSolicitado:       detalle?.puestoSolicitado ?? null,
    especialidadSolicitada: c.cph?.especialidadSolicitada ?? null,
    persona,
    eeBaja:                 c.eeBaja,
    fechaBaja:              detalle?.fechaBaja ?? null,
    tipoBaja:               c.tipoBaja,
    partidaPresupuestaria:  c.partidaPresupuestaria,
    eeConcurso:             c.eeConcurso ?? c.ceetps?.expedienteConcurso ?? null,
    fechaAutorizacion,
    cantidadCargos:         c.ceetps?.cantidadCargos ?? g?.cantidad ?? 1,
    esSuplente:             esSuplenteDeGuardia(puesto),
    esJefatura:             esJefaturaPuesto(puesto),
    tieneAutorizacion:      fechaAutorizacion !== null,
  }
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
  if (!expediente) throw AppError.conflict('La solicitud de ampliación no tiene expediente asociado')
  return generarPdfGrupoSolicitudesAltaService(expediente)
}
