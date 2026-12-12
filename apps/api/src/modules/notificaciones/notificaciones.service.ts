import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { diasRestantesHasta } from '../../shared/diasRestantes.js'
import { notificarSgrasvYHijos } from './notificarSgrasv.js'
import type { NotificacionesQuery } from './notificaciones.schema.js'

// ─── Helper: crear una notificación (con deduplicación por origenKey) ────────
export async function crearNotificacion(data: {
  tipo: 'concurso_estancado' | 'baja_pendiente' | 'autorizacion_pendiente' | 'autorizacion_resuelta' | 'concurso_iniciado' | 'vencimiento_conduccion' | 'concurso_asignado' | 'vencimiento_puesto'
  rolSlug: string
  /** Destinatario puntual dentro del rol (sin valor: todo el rol). */
  usuarioId?: string | null
  titulo: string
  mensaje: string
  origenTipo?: string
  origenId?: string
  origenKey?: string
}) {
  // Si ya existe una notificación no leída con la misma origenKey, no duplicar
  if (data.origenKey) {
    const existe = await prisma.notificacion.findUnique({ where: { origenKey: data.origenKey } })
    if (existe) return existe
  }
  return prisma.notificacion.create({ data })
}

// ─── Gobernanza admin ────────────────────────────────────────────────────────
// El rol `admin` (slug fijo, protegido) tiene monitoreo total: VE y cuenta las
// notificaciones de TODOS los roles, no solo las de su propio rolSlug. El resto
// de los roles solo ve las dirigidas a su rol (filtro exacto por rolSlug).
//
// Nota de diseño (marcar-leída): el modelo Notificacion.leida es un único
// booleano por fila (por rolSlug destinatario), no por usuario. Para que la
// acción de monitoreo del admin NO oculte una notificación a su rol real,
// marcarLeidaService/marcarTodasLeidasService mantienen el filtro exacto por
// rolSlug (el admin solo puede marcar leídas las suyas, rolSlug 'admin'). Así el
// admin VE todas (read) sin pisar el estado de los otros roles. Dar al admin
// un estado leída propio por notificación requeriría un cambio de modelo (leída
// por usuario) y queda fuera de este paso.
function esAdmin(rolSlug: string): boolean {
  return rolSlug === 'admin'
}

// Qué notificaciones ve un usuario: las de su rol dirigidas a todo el rol o a él (admin: todas).
function filtroDestinatario(rolSlug: string, usuarioId?: string) {
  if (esAdmin(rolSlug)) return {}
  return { rolSlug, OR: [{ usuarioId: null }, ...(usuarioId ? [{ usuarioId }] : [])] }
}
function esDestinatario(n: { rolSlug: string; usuarioId: string | null }, rolSlug: string, usuarioId?: string) {
  return n.rolSlug === rolSlug && (n.usuarioId === null || n.usuarioId === usuarioId)
}

// ─── S10-2: listado paginado (propias del rol del usuario; admin: todas) ─────
export async function listNotificacionesService(rolSlug: string, query: NotificacionesQuery, usuarioId?: string) {
  const { page, limit, tipo, tipos, soloNoLeidas } = query
  const offset = (page - 1) * limit

  const where = {
    // Admin ve todas; el resto, las de su rol para todo el rol o dirigidas a él.
    ...filtroDestinatario(rolSlug, usuarioId),
    ...(tipos && { tipo: { in: tipos } }),
    ...(tipo && { tipo }),
    ...(soloNoLeidas && { leida: false }),
  }

  const [total, data] = await Promise.all([
    prisma.notificacion.count({ where }),
    prisma.notificacion.findMany({
      where,
      orderBy: { creadaAt: 'desc' },
      skip: offset,
      take: limit,
    }),
  ])

  return { data, meta: { total, page, limit, pages: Math.ceil(total / limit) } }
}

// ─── S10-2: contar no leídas (para el badge del header; admin: de todos) ─────
export async function countNoLeidasService(rolSlug: string, usuarioId?: string) {
  return prisma.notificacion.count({
    where: { leida: false, ...filtroDestinatario(rolSlug, usuarioId) },
  })
}

// No leídas agrupadas por tipo, en una sola consulta (badges de las pestañas).
export async function countNoLeidasPorTipoService(rolSlug: string, usuarioId?: string): Promise<Record<string, number>> {
  const filas = await prisma.notificacion.groupBy({
    by: ['tipo'],
    where: { leida: false, ...filtroDestinatario(rolSlug, usuarioId) },
    _count: { _all: true },
  })
  return Object.fromEntries(filas.map((f) => [f.tipo, f._count._all]))
}

// ─── S10-2: marcar una como leída ───────────────────────────────────────────
export async function marcarLeidaService(id: string, rolSlug: string, usuarioId?: string) {
  const notif = await prisma.notificacion.findUnique({ where: { id } })
  if (!notif) throw AppError.notFound('Notificación no encontrada')
  if (!esDestinatario(notif, rolSlug, usuarioId)) throw AppError.forbidden('Sin acceso a esta notificación')
  if (notif.leida) return notif
  return prisma.notificacion.update({
    where: { id },
    data: { leida: true, leidaAt: new Date() },
  })
}

// ─── S10-2: marcar todas como leídas ────────────────────────────────────────
export async function marcarTodasLeidasService(rolSlug: string, usuarioId?: string) {
  const { count } = await prisma.notificacion.updateMany({
    where: { rolSlug, OR: [{ usuarioId: null }, ...(usuarioId ? [{ usuarioId }] : [])], leida: false },
    data: { leida: true, leidaAt: new Date() },
  })
  return { actualizadas: count }
}

// ─── Detalle de "qué pasó" en el origen de la notificación ──────────────────
// El título/mensaje de la notificación son un resumen; esto resuelve el
// origen (origenTipo/origenId) para mostrar el detalle real en el modal
// (ej: "Alta de cargo aprobada" → los cargos concretos que se crearon).
const cargoSelect = {
  id: true, codigo: true, literalPuesto: true, especialidadLegacy: true,
  fechaDesde: true, estado: true,
  hospital:   { select: { sigla: true, nombre: true } },
  escalafon:  { select: { nombre: true } },
} satisfies Prisma.CargoSelect

export async function obtenerDetalleService(id: string, rolSlug: string, usuarioId?: string) {
  const notif = await prisma.notificacion.findUnique({ where: { id } })
  if (!notif) throw AppError.notFound('Notificación no encontrada')
  // Admin: monitoreo total, puede ver el detalle de cualquier notificación (read).
  if (!esAdmin(rolSlug) && !esDestinatario(notif, rolSlug, usuarioId)) throw AppError.forbidden('Sin acceso a esta notificación')

  if (!notif.origenTipo || !notif.origenId) return null

  switch (notif.origenTipo) {
    case 'autorizacion': {
      const aut = await prisma.dimAutorizacion.findUnique({ where: { id: notif.origenId } })
      if (!aut) return null

      if (aut.tipo === 'alta_cargo') {
        const solicitud = await prisma.dimSolicitudAlta.findUnique({
          where:   { id: aut.referenciaId },
          include: { hospital: { select: { sigla: true, nombre: true } }, escalafon: { select: { nombre: true } } },
        })
        if (!solicitud) return null
        const cargosCreados = solicitud.cargosCreadosIds.length
          ? await prisma.cargo.findMany({ where: { id: { in: solicitud.cargosCreadosIds } }, select: cargoSelect })
          : []
        return {
          tipo: 'alta_cargo' as const,
          estado: aut.estado,
          solicitud: {
            hospital: solicitud.hospital, escalafon: solicitud.escalafon,
            literalPuesto: solicitud.literalPuesto, especialidad: solicitud.especialidad,
            cantidad: solicitud.cantidad, expediente: solicitud.expediente,
          },
          cargosCreados,
        }
      }

      if (aut.tipo === 'concurso_cph' || aut.tipo === 'concurso_ceetps' || (aut.tipo as string) === 'dim_concurso') {
        const dc = await prisma.dimConcurso.findUnique({
          where:   { id: aut.referenciaId },
          select: {
            id: true, tipo: true, estado: true, efector: true, codigoCargo: true,
            cph:    { select: { subEstado: true, especialidadSolicitada: true, puestoSolicitado: true } },
            ceetps: { select: { subEstado: true } },
          },
        })
        if (!dc) return null
        return {
          tipo: 'dim_concurso' as const,
          estado: aut.estado,
          concurso: {
            codigoCargo: dc.codigoCargo, efector: dc.efector,
            estadoConcurso: dc.estado,
            subEstado: dc.cph?.subEstado ?? dc.ceetps?.subEstado ?? null,
            especialidadSolicitada: dc.cph?.especialidadSolicitada ?? null,
            puestoSolicitado: dc.cph?.puestoSolicitado ?? null,
          },
        }
      }

      return null
    }

    case 'baja': {
      const baja = await prisma.baja.findUnique({
        where:   { id: notif.origenId },
        include: {
          cargo:    { select: { codigo: true, literalPuesto: true } },
          hospital: { select: { sigla: true, nombre: true } },
          persona:  { select: { apellidoNombre: true } },
        },
      })
      if (!baja) return null
      return {
        tipo: 'baja' as const,
        cargo: baja.cargo, hospital: baja.hospital, persona: baja.persona,
        fechaBaja: baja.fechaBaja, motivo: baja.motivo, estado: baja.estado,
      }
    }

    case 'concurso_cph':
    case 'concurso_ceetps':
    case 'dim_concurso': {
      const dc = await prisma.dimConcurso.findUnique({
        where:  { id: notif.origenId },
        select: {
          id: true, tipo: true, estado: true, efector: true, codigoCargo: true,
          cph:    { select: { subEstado: true, especialidadSolicitada: true, puestoSolicitado: true } },
          ceetps: { select: { subEstado: true } },
        },
      })
      if (!dc) return null
      return {
        tipo: 'dim_concurso' as const,
        estado: null,
        concurso: {
          codigoCargo: dc.codigoCargo, efector: dc.efector,
          estadoConcurso: dc.estado,
          subEstado: dc.cph?.subEstado ?? dc.ceetps?.subEstado ?? null,
          especialidadSolicitada: dc.cph?.especialidadSolicitada ?? null,
          puestoSolicitado: dc.cph?.puestoSolicitado ?? null,
        },
      }
    }

    default:
      return null
  }
}

// ─── S10-5: materializar alertas de estancamiento (on-demand) ───────────────
// Se llama al listar notificaciones. Evalúa concursos CPH y CEETPS activos
// sin movimiento en >30/60/90 días y crea notificaciones si no existen ya.
// La deduplicación por origenKey garantiza que no se dupliquen entre llamadas.
const UMBRALES = [
  { dias: 30, sufijo: '30d', rolSlug: 'concursales_cph' },
  { dias: 60, sufijo: '60d', rolSlug: 'concursales_cph' },
  { dias: 90, sufijo: '90d', rolSlug: 'admin' },
]

export async function materializarAlertasEstancamiento() {
  const ahora = new Date()

  const concursos = await prisma.dimConcurso.findMany({
    where: { estado: { notIn: ['finalizado', 'suspendido'] } },
    select: {
      id: true, tipo: true, estado: true, updatedAt: true,
      codigoCargo: true, efector: true,
      cph:    { select: { subEstado: true, suspendido: true } },
      ceetps: { select: { subEstado: true } },
    },
  })

  for (const c of concursos) {
    if (c.tipo === 'cph' && c.cph?.suspendido) continue
    const diasSinMovimiento = Math.floor((ahora.getTime() - c.updatedAt.getTime()) / 86_400_000)
    const cargoCodigo = c.codigoCargo ?? c.id.slice(0, 8)
    const hospitalSigla = c.efector
    const subEstado = c.cph?.subEstado ?? c.ceetps?.subEstado ?? c.estado
    const rolSlugDestino = c.tipo === 'cph' ? 'concursales_cph' : 'concursales_ceetps'
    const tipoLabel = c.tipo === 'cph' ? 'CPH' : 'CEETPS'

    for (const { dias, sufijo, rolSlug } of UMBRALES) {
      if (diasSinMovimiento < dias) continue
      const rolEfectivo = c.tipo === 'cph' ? rolSlug : rolSlugDestino
      await crearNotificacion({
        tipo: 'concurso_estancado',
        rolSlug: rolEfectivo,
        titulo: `Concurso ${tipoLabel} sin movimiento (${dias}+ días)`,
        mensaje: `El concurso ${cargoCodigo} — ${hospitalSigla} lleva ${diasSinMovimiento} días sin actualización. Sub-estado: ${subEstado ?? 'N/A'}.`,
        origenTipo: 'dim_concurso',
        origenId: c.id,
        origenKey: `concurso_estancado:${c.tipo}:${c.id}:${sufijo}`,
      })
    }
  }
}

// ─── S19-2: materializar alertas de vencimiento de conducción (on-demand) ───
// Mismo patrón que estancamiento: se llama al listar notificaciones y crea
// notificaciones para los cargos de conducción (TTR) cuyo período vence en
// ≤90/30/0 días. Deduplicación por origenKey `vencimiento_ttr:{cargoId}:{sufijo}`.
// Destinatario: rol `sgrasv` (gestión de conducción). Cada umbral cruzado genera
// su propia notificación; al renovar el período, renovarPeriodoService marca las
// previas como leídas (ver retenciones.service.ts).
const UMBRALES_VENCIMIENTO = [
  { dias: 90, sufijo: '90d' },
  { dias: 30, sufijo: '30d' },
  { dias: 0, sufijo: '0d' },
]

export async function materializarAlertasVencimiento() {
  const ahora = new Date()
  const en90dias = new Date(ahora.getTime() + 90 * 86_400_000)

  // Cargos de conducción vigentes cuyo período vence dentro de los próximos
  // 90 días (o ya vencido: periodoHasta < ahora también entra por gte al
  // truncar en 0d). Se usa periodoHasta como fecha de fin del período de
  // conducción — es el dato que renovarPeriodoService actualiza.
  const cargos = await prisma.cargo.findMany({
    where: {
      estado: 'vigente',
      // TTR ya no se genera (todo remplazante es 'R'); 'TTR' se conserva por los
      // cargos históricos que aún lo tengan.
      tipoOrigen: { in: ['R', 'TTR'] },
      periodoHasta: { not: null, lte: en90dias },
    },
    select: {
      id: true,
      codigo: true,
      periodoHasta: true,
      literalPuesto: true,
      hospital: { select: { sigla: true } },
    },
  })

  for (const cargo of cargos) {
    if (!cargo.periodoHasta) continue
    const diasRestantes = diasRestantesHasta(cargo.periodoHasta, ahora)
    const codigo = cargo.codigo ?? cargo.id.slice(0, 8)
    const sigla = cargo.hospital.sigla

    for (const { dias, sufijo } of UMBRALES_VENCIMIENTO) {
      if (diasRestantes > dias) continue
      const cuando =
        diasRestantes < 0
          ? `venció hace ${Math.abs(diasRestantes)} días`
          : diasRestantes === 0
            ? 'vence hoy'
            : `vence en ${diasRestantes} días`
      await notificarSgrasvYHijos({
        tipo: 'vencimiento_conduccion',
        titulo: `Vencimiento de período de conducción (${diasRestantes <= 0 ? 'HOY/VENCIDO' : diasRestantes + ' días'})`,
        mensaje: `El cargo ${codigo}${cargo.literalPuesto ? ` — ${cargo.literalPuesto}` : ''} — ${sigla} ${cuando}. Acción requerida: renovar el período o iniciar la cascada.`,
        origenTipo: 'cargo',
        origenId: cargo.id,
        origenKey: `vencimiento_ttr:${cargo.id}:${sufijo}`,
      })
    }
  }
}
