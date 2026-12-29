// =============================================================================
// Módulo Concursos CEETPS (Sprint 27) sobre dim_* — base común de los servicios.
// =============================================================================
// El módulo conserva su contrato (rutas y forma de respuesta) y por dentro lee y
// escribe dim_concurso + dim_concurso_ceetps. Decisiones y motivos:
// Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md (D1 a D6).
import type { Prisma } from '@prisma/client'
import { prisma } from '../../../shared/prisma.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { calcDimConcursoCeetps } from '../../../dominio/concursos/dim-concursosCeetps.calc.js'
import { estaEnEtapa1 } from '../../../dominio/concursos/etapa1.core.js'
import { calcEstadoCeetps, type CalcCeetpsResult } from '../../../dominio/concursos/concursosCeetps.calc.js'

export type Db = Prisma.TransactionClient | typeof prisma

const includeCeetps = { ceetps: true } satisfies Prisma.DimConcursoInclude
export type ConcursoCeetpsDim = Prisma.DimConcursoGetPayload<{ include: typeof includeCeetps }> & {
  ceetps: NonNullable<Prisma.DimConcursoGetPayload<{ include: typeof includeCeetps }>['ceetps']>
}

/** Concurso CEETPS de dim_concurso con su fila dim_concurso_ceetps. 404 si no existe o no es CEETPS. */
export async function cargarCeetpsDim(db: Db, id: string): Promise<ConcursoCeetpsDim> {
  const c = await db.dimConcurso.findUnique({ where: { id }, include: includeCeetps })
  if (!c || c.tipo !== 'ceetps' || !c.ceetps) throw AppError.notFound('Concurso CEETPS no encontrado')
  return c as ConcursoCeetpsDim
}

/**
 * D6 — división 1 → 2 (Jorge): en los concursos hermanos, el jurado, los inscriptos, las cantidades del
 * jurado y los puntajes mínimos son los del concurso principal. Devuelve el concurso cuyos datos se usan.
 */
export async function concursoDeDatos(db: Db, c: ConcursoCeetpsDim): Promise<ConcursoCeetpsDim> {
  return c.concursoPrincipalId ? cargarCeetpsDim(db, c.concursoPrincipalId) : c
}

export const esDesierto = (c: ConcursoCeetpsDim) => c.ceetps.subEstado === 'k-desierto'

/** Motivo por el que el concurso no se puede modificar desde el módulo, o null si se puede. */
export function motivoNoEditable(c: ConcursoCeetpsDim): string | null {
  if (esDesierto(c)) return 'No se puede modificar un concurso desierto'
  if (c.estado === 'finalizado') return 'No se puede modificar un concurso finalizado'
  if (c.estado === 'suspendido' || c.ceetps.suspendido) return 'No se puede modificar un concurso suspendido'
  // D5: la etapa 1 (caratulación) se completa desde Gestión de Cargos.
  if (estaEnEtapa1('ceetps', c.ceetps.subEstado, c.etapa)) {
    return 'El concurso todavía está en la etapa 1 (caratulación): se completa desde Gestión de Cargos.'
  }
  return null
}

/** Concurso que se puede modificar: 404 si no existe, 409 si está cerrado o todavía en la etapa 1. */
export async function cargarCeetpsDimEditable(db: Db, id: string): Promise<ConcursoCeetpsDim> {
  const c = await cargarCeetpsDim(db, id)
  const motivo = motivoNoEditable(c)
  if (motivo) throw AppError.conflict(motivo)
  return c
}

// ─── D1: estado ──────────────────────────────────────────────────────────────

export type EstadoCeetpsModulo = 'sin_autorizar' | 'autorizado' | 'en_proceso' | 'finalizado' | 'desierto'

/**
 * Estado y sub-estado con el vocabulario del Sprint 27, para la respuesta del módulo (no se guarda).
 * Lo cerrado sale de dim (desierto, finalizado, suspendido → finalizado: queda en solo lectura). Lo abierto
 * se calcula con la regla original del módulo (calcEstadoCeetps); un concurso que en dim ya pasó de
 * no_iniciado cuenta como autorizado (la autorización es de la etapa 1, en Gestión de Cargos).
 */
export function estadoDelModulo(c: ConcursoCeetpsDim): { estado: EstadoCeetpsModulo; subEstado: CalcCeetpsResult['subEstado'] } {
  if (esDesierto(c)) return { estado: 'desierto', subEstado: null }
  if (c.estado === 'finalizado' || c.estado === 'suspendido' || c.ceetps.suspendido) {
    return { estado: 'finalizado', subEstado: null }
  }
  const h = c.ceetps
  return calcEstadoCeetps({
    expedienteConcurso: h.expedienteConcurso ?? c.eeConcurso,
    fechaCaratulacion: h.fechaCaratulacion,
    puestoSolicitado: h.puestoSolicitado,
    dispoLlamado: h.dispoLlamado,
    fechaIfacs: h.fechaIfacs,
    fechaInsal: h.fechaInsal,
    expedienteDesignacion: h.expedienteDesignacion,
    dispoDesignacion: h.dispoDesignacion,
    resolucionDesignacion: h.resolucionDesignacion,
    // Como en el Sprint 27: el cargo nuevo sin autorizar queda sin_autorizar aunque tenga puesto solicitado.
    autorizacionNuevoCargo:
      c.estado !== 'no_iniciado' ? 'autorizado' : c.motivoOrigen === 'nuevo_cargo' ? 'sin_solicitar' : undefined,
  })
}

/**
 * D1 — fechas del cronograma del módulo que la regla de dim usa para ubicar el avance de la etapa 3.
 * Solo se informan las claves presentes en el cronograma que se guarda.
 */
export function fechasDimDelCronograma(cronograma: Record<string, string | null | undefined>) {
  const aFecha = (v: string | null | undefined) => (v ? new Date(v) : null)
  const out: Partial<Record<'fechaInscDesde' | 'fechaInscHasta' | 'fechaExamen' | 'fechaOrdenMerito', Date | null>> = {}
  if ('inscripcion_desde' in cronograma) out.fechaInscDesde = aFecha(cronograma.inscripcion_desde)
  if ('inscripcion_hasta' in cronograma) out.fechaInscHasta = aFecha(cronograma.inscripcion_hasta)
  if ('examen' in cronograma) out.fechaExamen = aFecha(cronograma.examen)
  if ('comunicacion_orden_merito' in cronograma) out.fechaOrdenMerito = aFecha(cronograma.comunicacion_orden_merito)
  return out
}

/**
 * D1 — recalcula estado y sub-estado con la regla de dim (calcDimConcursoCeetps, la misma que usan el PATCH
 * dim de Jorge y el Actualizador) y los guarda. La etapa no se escribe: igual que el PATCH dim, la deja
 * el Actualizador y el detalle la completa con la del sub-estado.
 */
export async function recalcularEstadoDimTx(tx: Db, id: string) {
  const c = await cargarCeetpsDim(tx, id)
  const h = c.ceetps
  const calc = calcDimConcursoCeetps({
    suspendido: h.suspendido,
    eeBaja: c.eeBaja,
    eeConcurso: c.eeConcurso ?? h.expedienteConcurso,
    fechaBaja: h.fechaBaja,
    ifAutorizacion: h.ifAutorizacion,
    fechaAutorizacion: h.fechaAutorizacion,
    dispoLlamado: h.dispoLlamado,
    fechaInscDesde: h.fechaInscDesde,
    fechaInscHasta: h.fechaInscHasta,
    inscripcionCerrada: h.inscripcionCerrada,
    ordenMeritoConfirmado: h.ordenMeritoConfirmado,
    fechaExamen: h.fechaExamen,
    fechaOrdenMerito: h.fechaOrdenMerito,
    fechaIfacs: h.fechaIfacs,
    fechaInsal: h.fechaInsal,
    expedienteDesignacion: h.expedienteDesignacion,
    dispoDesignacion: h.dispoDesignacion,
    resolucionDesignacion: h.resolucionDesignacion,
    altaSial: h.altaSial,
    dispoDesierta: h.dispoDesierta,
    fechaDispoDesierta: h.fechaDispoDesierta,
  })
  if (calc.estado !== c.estado) await tx.dimConcurso.update({ where: { id }, data: { estado: calc.estado } })
  if (calc.subEstado !== h.subEstado) {
    await tx.dimConcursoCeetps.update({ where: { concursoId: id }, data: { subEstado: calc.subEstado } })
  }
  return calc
}
