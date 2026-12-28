// Documentos (Informe GEDO) de solicitud de cargos de un expediente, como el IF-2026-38786898-GCABA-DGAYDRH.
// Un expediente se puede dividir en varios documentos: cada uno toma una parte de las solicitudes
// (p. ej. de 10 enfermeros, un documento con 5 y otro con los 5 restantes). El texto lo arma la web con los
// datos y el usuario lo puede editar; la versión editada se guarda en `contenido`.
import type { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'

export interface ItemDocumento { solicitudId: string; cantidad: number }

const selectSolicitud = {
  id: true, estado: true, cantidad: true, literalPuesto: true, especialidad: true, createdAt: true,
  hospital: { select: { sigla: true, nombre: true } },
  escalafon: { select: { codigo: true, nombre: true } },
} as const

async function solicitudesDe(expediente: string) {
  return prisma.dimSolicitudAlta.findMany({
    where: { expediente, estado: { not: 'rechazada' } },
    select: selectSolicitud,
    orderBy: { createdAt: 'asc' },
  })
}

const itemsDe = (j: Prisma.JsonValue): ItemDocumento[] => (Array.isArray(j) ? (j as unknown as ItemDocumento[]) : [])

/** Solicitudes del expediente, sus documentos y cuánto queda de cada solicitud sin documento. */
export async function documentosExpedienteService(expediente: string) {
  const [solicitudes, documentos] = await Promise.all([
    solicitudesDe(expediente),
    prisma.dimSolicitudAltaDocumento.findMany({ where: { expediente }, orderBy: { numero: 'asc' } }),
  ])
  if (solicitudes.length === 0) throw AppError.notFound(`No hay solicitudes de alta vigentes para el expediente ${expediente}`)
  const usado = new Map<string, number>()
  for (const d of documentos) for (const it of itemsDe(d.items)) usado.set(it.solicitudId, (usado.get(it.solicitudId) ?? 0) + it.cantidad)
  return {
    expediente,
    solicitudes: solicitudes.map((s) => ({ ...s, restante: Math.max(0, s.cantidad - (usado.get(s.id) ?? 0)) })),
    documentos: documentos.map((d) => ({ ...d, items: itemsDe(d.items) })),
  }
}

/** Valida que los ítems sean del expediente y que, sumados a los otros documentos, no superen la cantidad. */
async function validarItems(expediente: string, items: ItemDocumento[], excluirDocumentoId?: string) {
  const solicitudes = await solicitudesDe(expediente)
  const porId = new Map(solicitudes.map((s) => [s.id, s]))
  const otros = await prisma.dimSolicitudAltaDocumento.findMany({
    where: { expediente, ...(excluirDocumentoId ? { id: { not: excluirDocumentoId } } : {}) },
    select: { items: true },
  })
  const usado = new Map<string, number>()
  for (const d of otros) for (const it of itemsDe(d.items)) usado.set(it.solicitudId, (usado.get(it.solicitudId) ?? 0) + it.cantidad)
  const ids = items.map((i) => i.solicitudId)
  if (new Set(ids).size !== ids.length) throw AppError.badRequest('Hay solicitudes repetidas en el documento')
  for (const it of items) {
    const s = porId.get(it.solicitudId)
    if (!s) throw AppError.badRequest(`La solicitud ${it.solicitudId} no es del expediente ${expediente} o está rechazada`)
    const libre = s.cantidad - (usado.get(it.solicitudId) ?? 0)
    if (it.cantidad > libre) {
      throw AppError.badRequest(`${s.literalPuesto}${s.especialidad ? ` (${s.especialidad})` : ''}: quedan ${libre} de ${s.cantidad} sin documento y se pidieron ${it.cantidad}`)
    }
  }
}

export async function crearDocumentoService(expediente: string, items: ItemDocumento[], usuarioId: string | undefined) {
  await validarItems(expediente, items)
  return prisma.$transaction(async (tx) => {
    const ultimo = await tx.dimSolicitudAltaDocumento.aggregate({ where: { expediente }, _max: { numero: true } })
    return tx.dimSolicitudAltaDocumento.create({
      data: { expediente, numero: (ultimo._max.numero ?? 0) + 1, items: items as unknown as Prisma.InputJsonValue, creadoPorId: usuarioId ?? null },
    })
  })
}

export async function actualizarDocumentoService(
  id: string,
  cambios: { items?: ItemDocumento[]; contenido?: unknown | null },
  usuarioId: string | undefined,
) {
  const d = await prisma.dimSolicitudAltaDocumento.findUnique({ where: { id } })
  if (!d) throw AppError.notFound('Documento no encontrado')
  if (cambios.items) await validarItems(d.expediente, cambios.items, id)
  return prisma.dimSolicitudAltaDocumento.update({
    where: { id },
    data: {
      ...(cambios.items ? { items: cambios.items as unknown as Prisma.InputJsonValue } : {}),
      // contenido null = volver al documento generado con los datos
      ...(cambios.contenido !== undefined
        ? { contenido: cambios.contenido === null ? (null as unknown as Prisma.InputJsonValue) : (cambios.contenido as Prisma.InputJsonValue) }
        : {}),
      editadoPorId: usuarioId ?? null,
    },
  })
}

export async function borrarDocumentoService(id: string) {
  const d = await prisma.dimSolicitudAltaDocumento.findUnique({ where: { id }, select: { id: true } })
  if (!d) throw AppError.notFound('Documento no encontrado')
  await prisma.dimSolicitudAltaDocumento.delete({ where: { id } })
}
