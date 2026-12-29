import { type SubEstadoTx, recalcularSubEstadoCargo } from '../cargos/subEstado.repo.js'
import { esNuevoCargoSinAutorizar } from './autorizacionNuevoCargo.js'
import { Prisma } from '@prisma/client'
import { recalcularCalcCeetps } from './recalcularCeetps.js'
import { recalcularCalcCph } from './recalcularCph.js'

// ─── Paso 2a: marcar el concurso de cargo nuevo como autorizado ──────────────
// Setea concursos.autorizado_at = now() SOLO si el concurso es nuevo_cargo y aún
// no tiene autorizado_at (nunca re-fecha ni resetea uno existente: una
// autorización estructural posterior de sigla/carrera no lo toca), y recalcula
// el sub_estado del cargo con la misma tx. No toca fechaAutorizacion (manual de
// la Etapa 2). Devuelve true si autorizó.
export async function marcarConcursoAutorizado(tx: SubEstadoTx, concursoId: string): Promise<boolean> {
  const concurso = await tx.concurso.findUnique({
    where:  { id: concursoId },
    select: { cargoId: true, motivoConcurso: true, autorizadoAt: true },
  })
  if (!esNuevoCargoSinAutorizar(concurso)) return false
  // updateMany con autorizadoAt:null: atómico frente a una aprobación concurrente.
  const { count } = await tx.concurso.updateMany({
    where: { id: concursoId, autorizadoAt: null },
    data:  { autorizadoAt: new Date() },
  })
  if (count === 0) return false
  await recalcularSubEstadoCargo(tx, concurso!.cargoId)
  return true
}

export async function completarFechaAutorizacionCph(tx: Prisma.TransactionClient, cphId: string) {
  await tx.concursoCph.updateMany({
    where: { id: cphId, fechaAutorizacion: null },
    data:  { fechaAutorizacion: new Date() },
  })
}

export async function completarFechaAutorizacionCeetps(tx: Prisma.TransactionClient, ceetpsId: string) {
  await tx.concursoCeetps.updateMany({
    where: { id: ceetpsId, fechaAutorizacion: null },
    data:  { fechaAutorizacion: new Date() },
  })
}

// Quien completa la Etapa 1 y puede resolver como SGRASV aprueba en el mismo acto:
// deja una Autorizacion ya aprobada (traza), marca el concurso autorizado y
// recalcula el sub-estado. marcarConcursoAutorizado sigue siendo la única que
// escribe autorizado_at.
export async function autoAprobarConcurso(
  tx: Prisma.TransactionClient,
  data: { tipo: 'concurso_cph' | 'concurso_ceetps'; referenciaId: string; concursoId: string | null; usuarioId: string; observaciones?: string },
) {
  const usuario = await tx.usuario.findUnique({
    where:  { id: data.usuarioId },
    select: { role: { select: { slug: true } } },
  })
  const autorizacion = await tx.dimAutorizacion.create({
    data: {
      tipo:               data.tipo,
      referenciaId:       data.referenciaId,
      referenciaTipo:     data.tipo,
      estado:             'aprobada',
      resolverPorRolSlug: usuario?.role.slug ?? 'admin',
      solicitadoPorId:    data.usuarioId,
      resueltoPorId:      data.usuarioId,
      observaciones:      data.observaciones ?? 'Autorizada automáticamente por el usuario que completó la Etapa 1 (permiso de SGRASV).',
    },
  })
  if (data.concursoId) await marcarConcursoAutorizado(tx, data.concursoId)
  if (data.tipo === 'concurso_ceetps') {
    await completarFechaAutorizacionCeetps(tx, data.referenciaId)
    await recalcularCalcCeetps(tx, data.referenciaId, 'autorizado')
  } else {
    await completarFechaAutorizacionCph(tx, data.referenciaId)
    await recalcularCalcCph(tx, data.referenciaId, 'autorizado')
  }
  return autorizacion
}

