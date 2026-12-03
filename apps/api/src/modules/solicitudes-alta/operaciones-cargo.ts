// D2: operaciones sobre cargos existentes (Eliminar, Pasar POU a POF, Modificar cargo POU,
// Editar Estructura). Reglas: .agents/tasks/d2-operaciones-cargo/reglas.md.
// Todo sobre tablas dim_*: la aprobación actúa sobre el cargo original de dim_cargos y nunca
// toca la tabla legacy `cargos`. No importa autorizaciones.service.ts (evita el ciclo).
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import pino from 'pino'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import { prefijoCodigoMsgc } from '../../shared/acronimoMsgc.js'
import { siguienteCodigoCargoDim } from '../../shared/codigoCargoDim.js'
import { esConduccionPorPrefijo } from '../../shared/codigoCargo.js'
import { perfilEspecialidadPou } from '../pou/pou.service.js'
import { crearDimConcursosParaCargosTx, resolverTipoCargoEspecialidad } from '../dim-incidencias/dim-incidencias.service.js'
import type { MarcadorOperacion, OperacionCargo } from './marcador-operacion.js'

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

type Db = Prisma.TransactionClient | typeof prisma

// reglas.md §3: concurso abierto = estado no_iniciado / autorizado / activo / suspendido.
const ESTADOS_CONCURSO_ABIERTO = ['no_iniciado', 'autorizado', 'activo', 'suspendido'] as const
// reglas.md §5: CR siempre de conducción (mismo criterio que conduccion.dim.ts).
const CR_SIEMPRE_CONDUCCION = ['25', '60']
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const cargoOrigenSelect = {
  codigoCargo: true,
  codigoRegistro: true,
  tipoCargoid: true,
  especialidadId: true,
  efector: true,
  modalidad: true,
  estado: true,
  subEstado: true,
  cargoIdSistema: true,
  literalPuestoLegacy: true,
  especialidadLegacy: true,
} as const

export type CargoOrigen = Prisma.DimCargosGetPayload<{ select: typeof cargoOrigenSelect }>

/** Datos de la solicitud que usan las operaciones. */
export interface SolicitudOperacion {
  id: string
  literalPuesto: string
  especialidad: string | null
  codigoRegistroId: string | null
  expediente: string | null
}

const OPERACIONES_POU: OperacionCargo[] = ['pou_a_pof', 'pou_eliminar', 'pou_modificar']

function errorNorma(mensaje: string) {
  return new AppError('VALIDATION_ERROR', mensaje, 422)
}

/**
 * T2: el origen se identifica por dim_cargos.codigo_cargo. Un UUID legacy se resuelve por
 * cargo_id_sistema; si no resuelve, 409. Código inexistente: 404.
 */
export async function resolverCargoOrigen(db: Db, ref: string): Promise<CargoOrigen> {
  const porCodigo = await db.dimCargos.findUnique({ where: { codigoCargo: ref }, select: cargoOrigenSelect })
  if (porCodigo) return porCodigo
  if (UUID_RE.test(ref)) {
    const porSistema = await db.dimCargos.findFirst({ where: { cargoIdSistema: ref }, select: cargoOrigenSelect })
    if (porSistema) return porSistema
    throw AppError.conflict(`El cargo origen (${ref}) no se encuentra en dim_cargos; volvé a elegirlo en el listado`)
  }
  throw AppError.notFound(`Cargo origen no encontrado: ${ref}`)
}

/** T3: ocupado si hay una fila abierta en dim_actividad_hechos con su código; respaldo sub_estado. */
export async function cargoTieneOcupante(db: Db, origen: Pick<CargoOrigen, 'codigoCargo' | 'subEstado'>): Promise<boolean> {
  const fila = await db.dimActividadHechos.findFirst({
    where: { codigoCargo: origen.codigoCargo, fechaHasta: null },
    select: { id: true },
  })
  return !!fila || origen.subEstado === DIM_CARGO_SUB_ESTADO.OCUPADO
}

/** Concurso abierto del cargo en dim_concurso (o null). */
export async function concursoAbiertoDeCargo(db: Db, codigoCargo: string): Promise<{ id: string } | null> {
  return db.dimConcurso.findFirst({
    where: { codigoCargo, estado: { in: [...ESTADOS_CONCURSO_ABIERTO] } },
    select: { id: true },
  })
}

/** T4: (efector, perfil, especialidad) en dim_pou_ocupacion. Si el POU no aplica, no se rechaza. */
async function asegurarEnNorma(db: Db, efector: string | null, literalPuesto: string | null, especialidad: string | null, que: string) {
  const clave = perfilEspecialidadPou(literalPuesto, especialidad)
  if (!clave) return
  const fila = efector
    ? await db.dimPouOcupacion.findFirst({
        where: { sigla: efector, perfil: clave.perfil, especialidad: clave.especialidad },
        select: { id: true },
      })
    : null
  if (!fila) {
    throw errorNorma(
      `${que} (${clave.perfil} / ${clave.especialidad || 'sin especialidad'}) no está en la norma POU de ${efector ?? 'sin efector'}`,
    )
  }
}

/**
 * T8: precondiciones de cada operación (se revalidan al crear la solicitud y al aprobar).
 * 409 si el origen no está Vigente, no es POU (operaciones POU), tiene ocupante (Eliminar y
 * Modificar) o, en Editar Estructura, no es de conducción o el nodo no corresponde.
 * 422 si el origen (o el cargo nuevo de Modificar) no está vinculado a la norma POU.
 */
export async function validarPrecondicionesOperacion(
  db: Db,
  marcador: Pick<MarcadorOperacion, 'operacion' | 'nodo'>,
  origen: CargoOrigen,
  solicitud: Pick<SolicitudOperacion, 'literalPuesto' | 'especialidad'>,
): Promise<void> {
  const { operacion } = marcador
  const codigo = origen.codigoCargo
  if (origen.estado !== DIM_CARGO_ESTADO.VIGENTE) {
    throw AppError.conflict(`El cargo ${codigo} no está Vigente (estado: ${origen.estado ?? 'sin estado'})`)
  }
  if (operacion === 'editar_estructura') {
    const conduccion = esConduccionPorPrefijo(codigo) || CR_SIEMPRE_CONDUCCION.includes(origen.codigoRegistro ?? '')
    if (!conduccion) throw AppError.conflict(`El cargo ${codigo} no es de estructura o conducción`)
    const codRep = marcador.nodo?.codigoReparticion
    const nodo = codRep
      ? await db.dimOrganigrama.findUnique({ where: { codigoReparticion: codRep }, select: { sigla: true } })
      : null
    if (!nodo) throw AppError.conflict(`El nodo ${codRep ?? '(sin nodo)'} no existe en el organigrama`)
    if ((nodo.sigla ?? '').toUpperCase() !== (origen.efector ?? '').toUpperCase()) {
      throw AppError.conflict(`El nodo ${codRep} es de ${nodo.sigla} y el cargo ${codigo} de ${origen.efector ?? 'sin efector'}`)
    }
    return
  }
  if (!OPERACIONES_POU.includes(operacion)) throw AppError.badRequest(`Operación desconocida: ${operacion}`)
  if (origen.modalidad !== 'POU') {
    throw AppError.conflict(`El cargo ${codigo} no es POU (modalidad: ${origen.modalidad ?? 'sin modalidad'})`)
  }
  if (operacion === 'pou_eliminar' || operacion === 'pou_modificar') {
    if (await cargoTieneOcupante(db, origen)) throw AppError.conflict(`El cargo ${codigo} tiene ocupante`)
  }
  await asegurarEnNorma(db, origen.efector, origen.literalPuestoLegacy, origen.especialidadLegacy, `El cargo ${codigo}`)
  if (operacion === 'pou_modificar') {
    await asegurarEnNorma(db, origen.efector, solicitud.literalPuesto, solicitud.especialidad, 'El cargo nuevo')
  }
}

export interface DatosCargoNuevo {
  codigoRegistro: string | null
  efector: string | null
  modalidad: 'POU' | 'POF'
  literalPuesto: string | null
  especialidad: string | null
  /** Ids del catálogo dim_*; si no vienen, se resuelven por nombre dentro de la carrera. */
  tipoCargoid?: number | null
  especialidadId?: number | null
  subEstado: (typeof DIM_CARGO_SUB_ESTADO)[keyof typeof DIM_CARGO_SUB_ESTADO]
  /** Crear el dim_concurso del cargo (T10). Solo para cargos vacantes. */
  conConcurso: boolean
  /** Datos del concurso (crearDimConcursosParaCargosTx resuelve la carrera por el CR legacy). */
  codigoRegistroId: string | null
  expediente: string | null
}

/**
 * T10: crea un cargo en dim_cargos (Vigente) con el código de su carrera (X-5) y, si es vacante
 * y la carrera es gestionable, su dim_concurso no_iniciado. Devuelve el código creado.
 */
export async function crearCargoDimTx(tx: Prisma.TransactionClient, datos: DatosCargoNuevo): Promise<string> {
  const prefijo = datos.codigoRegistro
    ? prefijoCodigoMsgc({
        cr: datos.codigoRegistro,
        literalPuesto: datos.literalPuesto ?? '',
        // Modificar cargo POU: el cargo nuevo es de guardia (CPH-G, reglas.md §4).
        plantaGuardia: datos.modalidad === 'POU' ? 'GUARDIA' : 'Planta',
        tieneLineaArbol: false,
      })
    : null
  if (!prefijo) {
    throw AppError.conflict(`Sin regla de código de cargo para la carrera ${datos.codigoRegistro ?? '(sin carrera)'}`)
  }
  const codigoCargo = await siguienteCodigoCargoDim(prefijo, tx)
  const ids =
    datos.tipoCargoid !== undefined
      ? { tipoCargoid: datos.tipoCargoid ?? null, especialidadId: datos.especialidadId ?? null }
      : datos.codigoRegistro
      ? await resolverTipoCargoEspecialidad(tx, datos.codigoRegistro, datos.literalPuesto, datos.especialidad)
      : { tipoCargoid: null, especialidadId: null }
  await tx.dimCargos.create({
    data: {
      codigoCargo,
      codigoRegistro: datos.codigoRegistro,
      efector: datos.efector,
      modalidad: datos.modalidad,
      estado: DIM_CARGO_ESTADO.VIGENTE,
      subEstado: datos.subEstado,
      tipoCargoid: ids.tipoCargoid,
      especialidadId: ids.especialidadId,
      literalPuestoLegacy: datos.literalPuesto,
      especialidadLegacy: datos.especialidad,
    },
  })
  if (datos.conConcurso) {
    // El helper cruza por codigoCargo; cargoId es uuid (cargo_id_sistema) y este cargo no tiene
    // gemelo legacy, así que se pasa un uuid que no matchea nada.
    const creados = datos.efector
      ? await crearDimConcursosParaCargosTx(tx, [{ cargoId: randomUUID(), cargoCodigo: codigoCargo }], {
          codigoRegistroId: datos.codigoRegistroId,
          hospitalSigla: datos.efector,
          eeBaja: null,
          fechaBaja: null,
          especialidad: datos.especialidad,
          literalPuesto: datos.literalPuesto,
          observaciones: datos.expediente ? `Expediente de alta: ${datos.expediente}` : null,
          motivoOrigen: 'nuevo_cargo',
        })
      : 0
    if (creados === 0) {
      logger.warn(
        { codigoCargo, codigoRegistro: datos.codigoRegistro },
        'operación de cargo: cargo nuevo sin tipo de concurso (carrera no gestionable); no se crea concurso',
      )
    }
  }
  return codigoCargo
}

async function darDeBajaTx(tx: Prisma.TransactionClient, codigoCargo: string) {
  await tx.dimCargos.update({
    where: { codigoCargo },
    data: { estado: DIM_CARGO_ESTADO.NO_VIGENTE, subEstado: null },
  })
}

export interface ResultadoOperacion {
  operacion: OperacionCargo
  origenCodigo: string
  codigosCreados: string[]
}

/**
 * Ejecuta la operación aprobada sobre el cargo original (reglas.md §2-§4). Revalida las
 * precondiciones: si fallan lanza y la transacción no escribe nada.
 */
export async function ejecutarOperacionCargoTx(
  tx: Prisma.TransactionClient,
  input: {
    solicitud: SolicitudOperacion
    operacion: OperacionCargo
    origenRef: string
    nodo?: MarcadorOperacion['nodo']
    usuarioId: string
  },
): Promise<ResultadoOperacion> {
  const { solicitud, operacion } = input
  const origen = await resolverCargoOrigen(tx, input.origenRef)
  await validarPrecondicionesOperacion(tx, { operacion, nodo: input.nodo }, origen, solicitud)
  const origenCodigo = origen.codigoCargo

  if (operacion === 'pou_eliminar') {
    await darDeBajaTx(tx, origenCodigo)
    return { operacion, origenCodigo, codigosCreados: [] }
  }

  if (operacion === 'pou_a_pof') {
    const ocupado = await cargoTieneOcupante(tx, origen)
    await darDeBajaTx(tx, origenCodigo)
    const nuevo = await crearCargoDimTx(tx, {
      codigoRegistro: origen.codigoRegistro,
      efector: origen.efector,
      modalidad: 'POF',
      literalPuesto: origen.literalPuestoLegacy,
      especialidad: origen.especialidadLegacy,
      tipoCargoid: origen.tipoCargoid,
      especialidadId: origen.especialidadId,
      subEstado: ocupado ? DIM_CARGO_SUB_ESTADO.OCUPADO : DIM_CARGO_SUB_ESTADO.VACANTE,
      conConcurso: !ocupado,
      codigoRegistroId: solicitud.codigoRegistroId,
      expediente: solicitud.expediente,
    })
    if (ocupado) {
      // La persona pasa al cargo nuevo: sus filas abiertas cambian de código (versión básica).
      await tx.dimActividadHechos.updateMany({
        where: { codigoCargo: origenCodigo, fechaHasta: null },
        data: { codigoCargo: nuevo },
      })
    }
    return { operacion, origenCodigo, codigosCreados: [nuevo] }
  }

  if (operacion === 'pou_modificar') {
    await darDeBajaTx(tx, origenCodigo)
    const nuevo = await crearCargoDimTx(tx, {
      codigoRegistro: origen.codigoRegistro,
      efector: origen.efector,
      modalidad: 'POU',
      literalPuesto: solicitud.literalPuesto,
      especialidad: solicitud.especialidad,
      subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
      conConcurso: true,
      codigoRegistroId: solicitud.codigoRegistroId,
      expediente: solicitud.expediente,
    })
    return { operacion, origenCodigo, codigosCreados: [nuevo] }
  }

  // Editar Estructura: se implementa con dim_cargos_reparticion (ítem 7 del plan).
  throw AppError.conflict('Editar Estructura todavía no está implementada')
}
