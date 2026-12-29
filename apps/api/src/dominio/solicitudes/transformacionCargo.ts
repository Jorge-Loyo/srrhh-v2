import type { Prisma } from '@prisma/client'
import { AppError } from '../../shared/errors/AppError.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import { prefijoDeCodigo, prefijosPermitidos, prefijoDestino } from '../../shared/transformacionCargo.pure.js'
import { esCargoNoConcursable } from '../jefaturaBase.js'
import { concursoAbiertoDeCargo } from '../../shared/concursoAbierto.js'
import {
  resolverCargoOrigen,
  cargoTieneOcupante,
  darDeBajaTx,
  insertarCargoDimTx,
} from './operaciones-cargo.js'

export { prefijoDeCodigo, prefijosPermitidos, prefijoDestino }

export interface DestinoTransformacion {
  efector: string
  codigoRegistro: string
  tipoCargoId: number | null
  especialidadId: number | null
  literalPuesto: string | null
  especialidadNombre: string | null
  prefijoElegido?: string | null
}

export interface ResultadoTransformacion {
  cargoOrigen: string
  cargoNuevo: string
}

/**
 * Transformación 1 -> 1 del cargo de un concurso (diseño 8.2): el origen pasa a No vigente y se crea
 * un cargo nuevo con el formato de la carrera destino. No toca el concurso: lo repunta quien llama.
 * Precondiciones (409): origen Vigente / En validación, sin ocupante, sin otro concurso abierto y
 * ni origen ni destino son no concursables.
 */
export async function transformarCargoDeConcursoTx(
  tx: Prisma.TransactionClient,
  concursoId: string,
  codigoCargoOrigen: string,
  destino: DestinoTransformacion,
): Promise<ResultadoTransformacion> {
  const origen = await resolverCargoOrigen(tx, codigoCargoOrigen)
  if (origen.estado !== DIM_CARGO_ESTADO.VIGENTE && origen.estado !== DIM_CARGO_ESTADO.EN_VALIDACION) {
    throw AppError.conflict(`El cargo ${origen.codigoCargo} no está vigente: no puede tener concurso`)
  }
  if (esCargoNoConcursable(origen.codigoCargo)) {
    throw AppError.conflict(`El cargo ${origen.codigoCargo} no se concursa`)
  }
  if (await cargoTieneOcupante(tx, origen)) {
    throw AppError.conflict(`El cargo ${origen.codigoCargo} tiene ocupante: no se puede transformar`)
  }
  const otro = await concursoAbiertoDeCargo(tx, origen.codigoCargo, concursoId)
  if (otro) throw AppError.conflict(`El cargo ${origen.codigoCargo} ya tiene el concurso abierto ${otro.id}`)

  const prefijo = prefijoDestino({
    cr: destino.codigoRegistro,
    literalPuesto: destino.literalPuesto ?? '',
    prefijoOrigen: prefijoDeCodigo(origen.codigoCargo),
    prefijoElegido: destino.prefijoElegido,
  })
  if (!prefijo) {
    throw new AppError('VALIDATION_ERROR', `Sin prefijo de código válido para la carrera ${destino.codigoRegistro}`, 422)
  }
  if (esCargoNoConcursable(`${prefijo}-00000`)) {
    throw AppError.conflict(`El prefijo ${prefijo} corresponde a cargos que no se concursan`)
  }

  await darDeBajaTx(tx, origen.codigoCargo)
  const cargoNuevo = await insertarCargoDimTx(tx, {
    codigoRegistro: destino.codigoRegistro,
    efector: destino.efector,
    modalidad: origen.modalidad === 'POU' ? 'POU' : 'POF',
    literalPuesto: destino.literalPuesto,
    especialidad: destino.especialidadNombre,
    tipoCargoid: destino.tipoCargoId,
    especialidadId: destino.especialidadId,
    subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
    conConcurso: false,
    codigoRegistroId: null,
    expediente: null,
    prefijo,
  })
  return { cargoOrigen: origen.codigoCargo, cargoNuevo }
}

export interface ResultadoDivision {
  cargoOrigen: string
  /** [principal, hermano] */
  cargosNuevos: [string, string]
}

/**
 * División 1 -> 2 (diseño 8.3): el origen pasa a No vigente y se crean dos cargos ENF-ATP-. El primero
 * lo recibe el concurso principal y el segundo el hermano. Mismas precondiciones que la transformación.
 */
export async function dividirCargoDeConcursoTx(
  tx: Prisma.TransactionClient,
  concursoId: string,
  codigoCargoOrigen: string,
  destino: DestinoTransformacion,
): Promise<ResultadoDivision> {
  if (destino.codigoRegistro !== '87') throw AppError.conflict('La división en 2 cargos ENF-ATP es solo para la carrera 87')
  const primero = await transformarCargoDeConcursoTx(tx, concursoId, codigoCargoOrigen, { ...destino, prefijoElegido: 'ENF-ATP' })
  const origen = await resolverCargoOrigen(tx, codigoCargoOrigen)
  const segundo = await insertarCargoDimTx(tx, {
    codigoRegistro: destino.codigoRegistro,
    efector: destino.efector,
    modalidad: origen.modalidad === 'POU' ? 'POU' : 'POF',
    literalPuesto: destino.literalPuesto,
    especialidad: destino.especialidadNombre,
    tipoCargoid: destino.tipoCargoId,
    especialidadId: destino.especialidadId,
    subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
    conConcurso: false,
    codigoRegistroId: null,
    expediente: null,
    prefijo: 'ENF-ATP',
  })
  return { cargoOrigen: primero.cargoOrigen, cargosNuevos: [primero.cargoNuevo, segundo] }
}
