// Recálculo de subEstado / estado de un concurso CPH dim y bloqueo de nuevo cargo sin autorizar.
// Equivalente dim de recalcularCph.ts + bloqueoEtapa2.ts del módulo legacy (que no se importa).
import type { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { calcDimConcursoCph } from '../../dominio/concursos/dim-concursosCph.calc.js'
import {
  dimAutorizacionParaCalc,
  dimEsNuevoCargoSinAutorizar,
  DIM_MENSAJE_BLOQUEO_ETAPA_2,
} from '../../dominio/concursos/dim-autorizacionNuevoCargo.js'
import { toCalcInput } from './dim-concursos-cph.service.js'

/**
 * Lanza 409 si el concurso es de cargo nuevo y SGRASV todavía no lo autorizó.
 * Si el concurso no existe no hace nada: el 404 lo da el servicio que invoca.
 */
export async function dimAssertEtapa2Habilitada(concursoId: string): Promise<void> {
  const c = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    select: { motivoOrigen: true, eeCreacion: true },
  })
  if (c && dimEsNuevoCargoSinAutorizar(c)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)
}

/**
 * Aplica `cambios` al hijo dim_concurso_cph, recalcula `subEstado` con calcDimConcursoCph y
 * actualiza `estado` del padre dim_concurso. Se llama dentro de la transacción del caller.
 */
export async function recalcularDimConcursoCph(
  tx: Prisma.TransactionClient,
  concursoId: string,
  cambios: Prisma.DimConcursoCphUncheckedUpdateInput = {},
) {
  const padre = await tx.dimConcurso.findUnique({ where: { id: concursoId }, include: { cph: true } })
  if (!padre || !padre.cph) throw AppError.notFound('Concurso CPH no encontrado')
  const mezcla = { ...padre.cph, ...(cambios as object) }
  const base = { motivoOrigen: padre.motivoOrigen, eeCreacion: padre.eeCreacion }
  const calc = calcDimConcursoCph({
    ...toCalcInput(
      { eeBaja: padre.eeBaja ?? null, eeConcurso: padre.eeConcurso ?? null },
      mezcla as Parameters<typeof toCalcInput>[1],
    ),
    autorizacionNuevoCargo: dimAutorizacionParaCalc(base, {
      pendiente: padre.cph.pendienteAutorizacion,
      autoAprobar: false,
    }),
  })
  const estadoDim =
    calc.estado === 'no_iniciado' ? 'no_iniciado'
    : calc.estado === 'activo' ? 'activo'
    : calc.estado === 'finalizado' ? 'finalizado'
    : 'suspendido'
  await tx.dimConcurso.update({ where: { id: concursoId }, data: { estado: estadoDim } })
  const hijo = await tx.dimConcursoCph.update({
    where: { concursoId },
    data: { ...cambios, subEstado: calc.subEstado },
  })
  return { calc, cph: hijo }
}
