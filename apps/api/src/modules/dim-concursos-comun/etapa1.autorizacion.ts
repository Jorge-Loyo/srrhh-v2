// Aprobar y rechazar los pasos de autorización de la etapa 1 de un concurso dim_*
// (dim_autorizaciones con referencia_tipo = 'dim_concurso'). Orden: SGRASV primero y, si cambió
// efector o carrera, después el Director. Al aprobar el último paso se aplica todo.
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { TX_OPTS_LARGA } from '../../shared/txOpts.js'
import { esAdmin } from '../../shared/esAdmin.js'
import { crearNotificacion } from '../notificaciones/notificaciones.service.js'
import { crearTareaPendiente, mensajeTareaRechazo } from '../tareas/tareas.service.js'
import type { TipoConcursoDim, PropuestaEtapa1 } from './etapa1.core.js'
import { aplicarEtapa1Tx, crearPasoPendienteTx, type PayloadEtapa1 } from './etapa1.service.js'

interface AutorizacionDim {
  id: string
  tipo: string
  referenciaId: string
  resolverPorRolSlug: string
  solicitadoPorId: string | null
  payload: unknown
}

const tipoDeAut = (t: string): TipoConcursoDim => (t === 'concurso_ceetps' ? 'ceetps' : 'cph')

/** Autorizaciones viejas (PATCH dim) no traen payload: se tratan como un solo paso SGRASV sin cambios. */
function leerPayload(aut: AutorizacionDim, eeActual: string): PayloadEtapa1 {
  const p = aut.payload as PayloadEtapa1 | null
  if (p && p.version === 1) return p
  return { version: 1, paso: 'sgrasv', requiereDirector: false, cambios: [], propuesta: { eeConcurso: eeActual } }
}

export async function aprobarEtapa1Dim(aut: AutorizacionDim, resueltoPorId: string, rolSlug: string, observaciones?: string) {
  const tipo = tipoDeAut(aut.tipo)
  return prisma.$transaction(async (tx) => {
    const conc = await tx.dimConcurso.findUnique({ where: { id: aut.referenciaId }, select: { eeConcurso: true, codigoCargo: true } })
    if (!conc) throw AppError.notFound('Concurso no encontrado')
    const payload = leerPayload(aut, conc.eeConcurso ?? '')
    // El Director no puede aprobar antes que SGRASV: su fila recién se crea cuando SGRASV aprueba.
    if (payload.paso === 'director') {
      const sgrasvAprobada = await tx.dimAutorizacion.count({
        where: { referenciaId: aut.referenciaId, referenciaTipo: 'dim_concurso', estado: 'aprobada' },
      })
      if (sgrasvAprobada === 0) throw AppError.conflict('Falta la aprobación de SGRASV antes de la del Director')
    }
    if (!esAdmin(rolSlug) && aut.resolverPorRolSlug !== rolSlug) throw AppError.forbidden('Sin acceso a esta autorización')

    const actualizada = await tx.dimAutorizacion.update({
      where: { id: aut.id },
      data: { estado: 'aprobada', resueltoPorId, observaciones: observaciones ?? null },
    })
    if (payload.paso === 'sgrasv' && payload.requiereDirector) {
      const base: Omit<PayloadEtapa1, 'paso'> = { version: 1, requiereDirector: true, cambios: payload.cambios, propuesta: payload.propuesta }
      await crearPasoPendienteTx(tx, tipo, aut.referenciaId, aut.solicitadoPorId, 'director', base)
      return actualizada
    }
    // Último paso: se revalida y se aplica todo. Si falla, rollback y la autorización sigue pendiente.
    await aplicarEtapa1Tx(tx, aut.referenciaId, tipo, payload.propuesta as PropuestaEtapa1, resueltoPorId, aut.id)
    if (aut.solicitadoPorId && aut.solicitadoPorId !== resueltoPorId) {
      const sol = await tx.usuario.findUnique({ where: { id: aut.solicitadoPorId }, select: { role: { select: { slug: true } } } })
      if (sol?.role.slug) {
        await crearNotificacion({
          tipo: 'autorizacion_resuelta',
          rolSlug: sol.role.slug,
          titulo: 'Autorización aprobada',
          mensaje: `Se aprobó la etapa 1 del concurso ${conc.codigoCargo ?? aut.referenciaId.slice(0, 8)}.`,
          origenTipo: 'autorizacion',
          origenId: aut.id,
          origenKey: `autorizacion_resuelta:${aut.id}`,
        })
      }
    }
    return actualizada
  }, TX_OPTS_LARGA)
}

export async function rechazarEtapa1Dim(aut: AutorizacionDim, resueltoPorId: string, observaciones?: string) {
  const obs = observaciones?.trim()
  if (!obs) throw AppError.badRequest('La observación es obligatoria para rechazar la autorización')
  const tipo = tipoDeAut(aut.tipo)
  return prisma.$transaction(async (tx) => {
    const actualizada = await tx.dimAutorizacion.update({
      where: { id: aut.id },
      data: { estado: 'rechazada', resueltoPorId, observaciones: obs },
    })
    // Se cierran los otros pasos pendientes del mismo concurso y se limpian las banderas.
    await tx.dimAutorizacion.updateMany({
      where: { referenciaId: aut.referenciaId, referenciaTipo: 'dim_concurso', estado: 'pendiente', id: { not: aut.id } },
      data: { estado: 'rechazada', resueltoPorId, observaciones: obs },
    })
    if (tipo === 'cph') {
      await tx.dimConcursoCph.update({ where: { concursoId: aut.referenciaId }, data: { pendienteAutorizacion: false, aprobadoDirector: false } })
    } else {
      await tx.dimConcursoCeetps.update({ where: { concursoId: aut.referenciaId }, data: { pendienteAutorizacion: false } })
    }
    if (aut.solicitadoPorId) {
      await crearTareaPendiente(tx as typeof prisma, {
        tipo: 'rechazo_autorizacion_concurso',
        usuarioDestinatarioId: aut.solicitadoPorId,
        referenciaTipo: 'dim_concurso',
        referenciaId: aut.referenciaId,
        mensaje: mensajeTareaRechazo(obs),
        creadaPorId: resueltoPorId,
      })
      const sol = await tx.usuario.findUnique({ where: { id: aut.solicitadoPorId }, select: { role: { select: { slug: true } } } })
      if (sol?.role.slug) {
        await crearNotificacion({
          tipo: 'autorizacion_resuelta',
          rolSlug: sol.role.slug,
          titulo: 'Autorización rechazada',
          mensaje: `Tu solicitud de la etapa 1 del concurso fue rechazada. Motivo: ${obs}`,
          origenTipo: 'autorizacion',
          origenId: aut.id,
          origenKey: `autorizacion_resuelta:${aut.id}`,
        })
      }
    }
    return actualizada
  }, TX_OPTS_LARGA)
}
