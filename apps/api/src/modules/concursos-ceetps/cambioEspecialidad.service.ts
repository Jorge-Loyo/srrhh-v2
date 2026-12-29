// Cambio de especialidad en CEETPS: espejo del campo protegido de CPH (21/12/2026).
// El PATCH de CEETPS no acepta campos de la etapa 1 (D5), por eso va en una ruta propia: guarda lo pedido,
// deja el concurso pendiente y crea UNA autorización para SGRASV (la misma que arma CPH).
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { crearAutorizacion } from '../../dominio/autorizaciones/permisos.js'
import { resolverSlugPorPermiso } from '../../dominio/autorizaciones/resolutores.js'
import { cerrarTareasDeConcurso } from '../../dominio/tareas/pendientes.js'
import { DIM_MENSAJE_BLOQUEO_ETAPA_2, dimEsNuevoCargoSinAutorizar } from '../../dominio/concursos/dim-autorizacionNuevoCargo.js'
import { cargarCeetpsDimEditable, recalcularEstadoDimTx } from './dim/ceetpsDim.js'
import { respuestaModulo } from './dim/respuestaModulo.js'

export interface CambioEspecialidadCeetpsDatos {
  especialidadSolicitada: string
  motivo: string
}

export async function cambioEspecialidadCeetpsService(id: string, body: CambioEspecialidadCeetpsDatos, usuarioId: string) {
  const c = await cargarCeetpsDimEditable(prisma, id) // 404 / 409 (finalizado, desierto, etapa 1)
  if (dimEsNuevoCargoSinAutorizar(c)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)

  await prisma.$transaction(async (tx) => {
    const pendiente = await tx.dimAutorizacion.findFirst({
      where: { referenciaId: id, tipo: 'concurso_ceetps', estado: 'pendiente' },
    })
    if (pendiente) throw AppError.conflict('Ya hay una autorización pendiente para este concurso: esperá a que se resuelva.')

    await tx.dimConcursoCeetps.update({
      where: { concursoId: id },
      data: {
        especialidadSolicitada: body.especialidadSolicitada,
        motivoCambioEspecialidad: body.motivo,
        // La columna histórica es de 500 caracteres; el motivo completo queda en motivoCambioEspecialidad.
        docCambioEspecialidad: body.motivo.slice(0, 500),
        cambioEspecialidad: true,
        pendienteAutorizacion: true,
      },
    })
    await recalcularEstadoDimTx(tx, id)
    await cerrarTareasDeConcurso(tx as typeof prisma, id)
    const slug = await resolverSlugPorPermiso(tx, 'autorizaciones', 'resolver_sgrasv')
    await crearAutorizacion(tx as typeof prisma, {
      tipo: 'concurso_ceetps',
      referenciaId: id,
      referenciaTipo: 'dim_concurso',
      solicitadoPorId: usuarioId,
      resolverPorRolSlug: slug,
    })
  })
  return respuestaModulo(id)
}
