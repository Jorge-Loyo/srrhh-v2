import { prisma } from '../../shared/prisma.js'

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

