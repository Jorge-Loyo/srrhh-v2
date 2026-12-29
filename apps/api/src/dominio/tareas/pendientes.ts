import { prisma } from '../../shared/prisma.js'
import type { TipoTareaPendiente } from '@srrhh/types'

// ─── Builder del mensaje de la tarea de rechazo (función PURA) ───────────────
// Arma el texto de la tarea que vuelve al solicitante cuando se rechaza una
// autorización de concurso: con observaciones adjunta el motivo, sin
// observaciones usa el texto por defecto "corregí y reenviá". Separado del
// acceso a datos para testearlo sin BD (patrón del repo).
export function mensajeTareaRechazo(observaciones?: string | null): string {
  const base = 'Autorizacion rechazada. Corregi y reenvia.'
  return observaciones ? `${base} Motivo: ${observaciones}` : base
}

// ─── Helper: crear una tarea pendiente (con deduplicación) ───────────────────
// Dedup por (tipo, referenciaTipo, referenciaId, usuarioDestinatarioId) sobre
// las tareas en estado 'pendiente': si ya hay una abierta la devuelve, si no la
// crea. Recibe el client transaccional `tx` (o prisma) para componerse dentro
// de la $transaction del flujo que la dispara.
export async function crearTareaPendiente(
  tx: typeof prisma,
  data: {
    tipo: TipoTareaPendiente
    usuarioDestinatarioId: string
    referenciaTipo: string
    referenciaId: string
    mensaje?: string | null
    creadaPorId?: string | null
  },
) {
  const existente = await tx.tareaPendiente.findFirst({
    where: {
      tipo: data.tipo,
      referenciaTipo: data.referenciaTipo,
      referenciaId: data.referenciaId,
      usuarioDestinatarioId: data.usuarioDestinatarioId,
      estado: 'pendiente',
    },
  })
  if (existente) return existente

  return tx.tareaPendiente.create({
    data: {
      tipo: data.tipo,
      usuarioDestinatarioId: data.usuarioDestinatarioId,
      referenciaTipo: data.referenciaTipo,
      referenciaId: data.referenciaId,
      mensaje: data.mensaje ?? null,
      creadaPorId: data.creadaPorId ?? null,
    },
  })
}

// ─── Cerrar las tareas de un concurso (idempotente) ──────────────────────────
// updateMany sobre las tareas pendientes de rechazo de este concurso: las marca
// resueltas. Idempotente (si no hay ninguna, no hace nada). Recibe el client
// transaccional para correr dentro de la tx del re-pedido de autorización.
export async function cerrarTareasDeConcurso(client: typeof prisma, concursoId: string) {
  return client.tareaPendiente.updateMany({
    where: {
      tipo: 'rechazo_autorizacion_concurso',
      referenciaTipo: 'dim_concurso',
      referenciaId: concursoId,
      estado: 'pendiente',
    },
    data: { estado: 'resuelta', resueltaAt: new Date() },
  })
}

