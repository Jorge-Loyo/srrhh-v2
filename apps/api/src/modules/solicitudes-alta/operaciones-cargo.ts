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
import { concursoAbiertoDeCargo } from '../../shared/concursoAbierto.js'
import { esConduccionPorPrefijo, CR_SIEMPRE_CONDUCCION } from '../../shared/codigoCargo.js'
import { CR_CPH_DUPLICADO, CR_CPH_VIGENTE } from '../../shared/crCph.js'
import { perfilEspecialidadPou } from '../pou/pou.service.js'
import { crearDimConcursosParaCargosTx, resolverTipoCargoEspecialidad } from '../dim-incidencias/dim-incidencias.service.js'
import type { MarcadorOperacion, OperacionCargo } from './marcador-operacion.js'

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

type Db = Prisma.TransactionClient | typeof prisma

// reglas.md §5: CR siempre de conducción (mismo criterio que conduccion.dim.ts).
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
  pouId: true,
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

// Concurso abierto: ver shared/concursoAbierto.ts (no_iniciado / autorizado / activo; no cuenta suspendido).
export { concursoAbiertoDeCargo }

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
  // Un cargo ya vinculado a su fila de la norma (dim_cargos.pou_id) está en la norma aunque el nombre de su
  // especialidad no coincida con el de la norma, p. ej. «clinica medica (medicina interna)» y «clinica medica».
  if (!origen.pouId) await asegurarEnNorma(db, origen.efector, origen.literalPuestoLegacy, origen.especialidadLegacy, `El cargo ${codigo}`)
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
  /** Prefijo del código forzado (p. ej. ENF-ATP); si no viene sale de la carrera. */
  prefijo?: string
}

/**
 * T10: crea un cargo en dim_cargos (Vigente) con el código de su carrera (X-5) y, si es vacante
 * y la carrera es gestionable, su dim_concurso no_iniciado. Devuelve el código creado.
 */
export async function crearCargoDimTx(tx: Prisma.TransactionClient, datos: DatosCargoNuevo): Promise<string> {
  return (await crearCargoDimConConcursoTx(tx, datos)).codigoCargo
}
/** Datos del concurso que se arma para un cargo nuevo (expediente y carrera de la solicitud). */
function datosConcursoCargoNuevo(datos: DatosCargoNuevo & { efector: string }) {
  return {
    codigoRegistroId: datos.codigoRegistroId,
    hospitalSigla: datos.efector,
    eeBaja: null,
    fechaBaja: null,
    especialidad: datos.especialidad,
    literalPuesto: datos.literalPuesto,
    observaciones: datos.expediente ? `Expediente de alta: ${datos.expediente}` : null,
    motivoOrigen: 'nuevo_cargo',
  }
}
/** Inserta el cargo Vigente en dim_cargos con el código de su carrera, sin crear concurso. */
export async function insertarCargoDimTx(tx: Prisma.TransactionClient, datos: DatosCargoNuevo): Promise<string> {
  const prefijo = datos.prefijo ?? (datos.codigoRegistro
    ? prefijoCodigoMsgc({
        cr: datos.codigoRegistro,
        literalPuesto: datos.literalPuesto ?? '',
        // Modificar cargo POU: el cargo nuevo es de guardia (CPH-G, reglas.md §4).
        plantaGuardia: datos.modalidad === 'POU' ? 'GUARDIA' : 'Planta',
        tieneLineaArbol: false,
      })
    : null)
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
  return codigoCargo
}
async function crearCargoDimConConcursoTx(
  tx: Prisma.TransactionClient,
  datos: DatosCargoNuevo,
): Promise<{ codigoCargo: string; concursoCreado: boolean; sinTipo: boolean }> {
  const codigoCargo = await insertarCargoDimTx(tx, datos)
  let concursoCreado = false
  let sinTipo = false
  if (datos.conConcurso) {
    // El helper cruza por codigoCargo; cargoId es uuid (cargo_id_sistema) y este cargo no tiene
    // gemelo legacy, así que se pasa un uuid que no matchea nada.
    const creados = datos.efector
      ? await crearDimConcursosParaCargosTx(
          tx,
          [{ cargoId: randomUUID(), cargoCodigo: codigoCargo }],
          datosConcursoCargoNuevo({ ...datos, efector: datos.efector }),
        )
      : 0
    concursoCreado = creados > 0
    if (creados === 0) {
      sinTipo = true
      logger.warn(
        { codigoCargo, codigoRegistro: datos.codigoRegistro },
        'operación de cargo: cargo nuevo sin tipo de concurso (carrera no gestionable); no se crea concurso',
      )
    }
  }
  return { codigoCargo, concursoCreado, sinTipo }
}

export async function darDeBajaTx(tx: Prisma.TransactionClient, codigoCargo: string) {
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

  // Editar Estructura (reglas.md §5): escribe o pisa la repartición del cargo original. No crea
  // cargo ni cambia estado, código, persona ni concurso. validarPrecondicionesOperacion ya
  // garantizó que el nodo existe y es del mismo efector.
  const codigoReparticion = input.nodo?.codigoReparticion
  if (!codigoReparticion) throw AppError.conflict('Editar Estructura sin nodo de destino')
  await asignarReparticionTx(tx, origenCodigo, codigoReparticion, input.usuarioId)
  return { operacion, origenCodigo, codigosCreados: [] }
}
async function asignarReparticionTx(tx: Prisma.TransactionClient, codigoCargo: string, codigoReparticion: string, usuarioId: string) {
  await tx.dimCargosReparticion.upsert({
    where: { codigoCargo },
    create: { codigoCargo, codigoReparticion, asignadoPorId: usuarioId },
    update: { codigoReparticion, asignadoPorId: usuarioId, asignadoAt: new Date() },
  })
}
/**
 * Repartición de un cargo (reglas.md §5): 1) si alguien lo ocupa, la de su puesto en el padrón
 * (dim_puestos.cod_rep por id_sial_rol); 2) si está vacante, la asignada en dim_cargos_reparticion;
 * 3) si no hay asignada, la del último puesto que tuvo; 4) si no, null.
 */
export async function reparticionDeCargo(db: Db, codigoCargo: string): Promise<string | null> {
  const codRepDePuesto = async (idSialRol: string | undefined) => {
    if (!idSialRol) return null
    const puesto = await db.dimPuestos.findUnique({ where: { idSialRol }, select: { codRep: true } })
    return puesto?.codRep ?? null
  }
  const actual = await db.dimActividadHechos.findFirst({
    where: { codigoCargo, fechaHasta: null },
    orderBy: { fechaDesde: 'desc' },
    select: { idSialRol: true },
  })
  if (actual) {
    const codRep = await codRepDePuesto(actual.idSialRol)
    if (codRep) return codRep
  }
  const asignada = await db.dimCargosReparticion.findUnique({ where: { codigoCargo }, select: { codigoReparticion: true } })
  if (asignada) return asignada.codigoReparticion
  const ultimo = await db.dimActividadHechos.findFirst({
    where: { codigoCargo, fechaHasta: { not: null } },
    orderBy: { fechaHasta: 'desc' },
    select: { idSialRol: true },
  })
  return codRepDePuesto(ultimo?.idSialRol)
}
/** Datos de una solicitud de alta nueva (sin origen) ya resuelta contra el catálogo. */
export interface AltaNuevaDatos {
  solicitud: SolicitudOperacion & { cantidad: number }
  codigoRegistro: string | null
  efector: string
  /** Nodo del organigrama elegido en una solicitud de Estructura ("nodo:" sin origen). */
  codigoReparticion: string | null
  usuarioId: string
}
/**
 * T9: el alta nueva (Ejecución POF y Estructura) crea `cantidad` cargos Vigente + Vacante en
 * dim_cargos, con su dim_concurso si la carrera es gestionable. Con nodo, deja la repartición
 * asignada en dim_cargos_reparticion. Devuelve los códigos creados.
 */
export async function crearAltaNuevaDimTx(
  tx: Prisma.TransactionClient,
  datos: AltaNuevaDatos,
): Promise<{ codigos: string[]; concursosCreados: number; concursosSinTipo: number }> {
  const { solicitud } = datos
  // CPH: el CR 22 es un duplicado del 37 (se crea siempre con el 37).
  const cr = datos.codigoRegistro === CR_CPH_DUPLICADO ? CR_CPH_VIGENTE : datos.codigoRegistro
  let codigoReparticion: string | null = null
  if (datos.codigoReparticion) {
    const nodo = await tx.dimOrganigrama.findUnique({
      where: { codigoReparticion: datos.codigoReparticion },
      select: { codigoReparticion: true },
    })
    if (nodo) codigoReparticion = nodo.codigoReparticion
    else {
      logger.warn(
        { solicitudId: solicitud.id, codigoReparticion: datos.codigoReparticion },
        'alta aprobada: el nodo de la solicitud ya no existe en dim_organigrama; el cargo queda sin repartición',
      )
    }
  }
  // Puesto y especialidad se resuelven una vez: son iguales para los `cantidad` cargos.
  const ids = cr
    ? await resolverTipoCargoEspecialidad(tx, cr, solicitud.literalPuesto, solicitud.especialidad)
    : { tipoCargoid: null, especialidadId: null }
  const codigos: string[] = []
  for (let i = 0; i < solicitud.cantidad; i++) {
    const codigoCargo = await insertarCargoDimTx(tx, {
      codigoRegistro: cr,
      efector: datos.efector,
      modalidad: 'POF',
      literalPuesto: solicitud.literalPuesto,
      especialidad: solicitud.especialidad,
      tipoCargoid: ids.tipoCargoid,
      especialidadId: ids.especialidadId,
      subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
      conConcurso: true,
      codigoRegistroId: solicitud.codigoRegistroId,
      expediente: solicitud.expediente,
    })
    codigos.push(codigoCargo)
    if (codigoReparticion) await asignarReparticionTx(tx, codigoCargo, codigoReparticion, datos.usuarioId)
  }
  // Los concursos se crean una sola vez para todos los cargos (el helper por lote resuelve carrera, gemelos
  // y concursos abiertos con consultas fijas); un helper por cargo era el N+1 que agotaba la transacción.
  const concursosCreados = await crearDimConcursosParaCargosTx(
    tx,
    codigos.map((codigoCargo) => ({ cargoId: randomUUID(), cargoCodigo: codigoCargo })),
    datosConcursoCargoNuevo({
      codigoRegistro: cr,
      efector: datos.efector,
      modalidad: 'POF',
      literalPuesto: solicitud.literalPuesto,
      especialidad: solicitud.especialidad,
      subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
      conConcurso: true,
      codigoRegistroId: solicitud.codigoRegistroId,
      expediente: solicitud.expediente,
    }),
  )
  if (concursosCreados < codigos.length) {
    logger.warn(
      { codigos, codigoRegistro: cr, concursosCreados },
      'alta aprobada: cargos nuevos sin concurso (carrera no gestionable, jefatura o concurso abierto)',
    )
  }
  return { codigos, concursosCreados, concursosSinTipo: codigos.length - concursosCreados }
}
