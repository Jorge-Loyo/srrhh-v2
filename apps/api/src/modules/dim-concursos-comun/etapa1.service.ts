// Etapa 1 del wizard de concursos sobre dim_* (CPH y CEETPS): detalle, catálogos, evaluar, guardar y
// aplicar. Todo sobre tablas dim_*; nada legacy. Diseño: .agents/tasks/dim-wizard-etapa1/diseno_etapa1.md
import { Prisma } from '@prisma/client'
import pino from 'pino'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { TX_OPTS_LARGA } from '../../shared/txOpts.js'
import { esAdmin } from '../../shared/esAdmin.js'
import { esCargoNoConcursable } from '../../shared/jefaturaBase.js'
import { concursoAbiertoDeCargo } from '../../shared/concursoAbierto.js'
import { bajaImpactadaEnSemanales } from './bajaImpactada.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import {
  prefijoDeCodigo,
  prefijosPermitidos,
  transformarCargoDeConcursoTx,
  dividirCargoDeConcursoTx,
} from '../../shared/transformacionCargo.js'
import { cerrarTareasDeConcurso } from '../tareas/tareas.service.js'
import { resolverSlugPorPermiso } from '../autorizaciones/autorizaciones.service.js'
import {
  bloqueosEtapa1,
  estaEnEtapa1,
  etapaDeSubEstado,
  evaluarEtapa1,
  normalizarSigla,
  PREFIJO_DIVISION,
  type BloqueoEtapa1,
  type EvaluacionEtapa1,
  type PropuestaEtapa1,
  type TipoConcursoDim,
} from './etapa1.core.js'
import type { Etapa1Body } from './etapa1.schema.js'

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

type Db = Prisma.TransactionClient | typeof prisma
const TIPO_AUT = { cph: 'concurso_cph', ceetps: 'concurso_ceetps' } as const

export interface UsuarioEtapa1 {
  id: string
  roleSlug: string
}

/** Payload de dim_autorizaciones para la etapa 1 (migración M1). */
export interface PayloadEtapa1 {
  version: 1
  paso: 'sgrasv' | 'director'
  requiereDirector: boolean
  cambios: { campo: string; de: unknown; a: unknown }[]
  propuesta: PropuestaEtapa1
}

const includeConcurso = {
  efectorRel: { select: { sigla: true, nombre: true } },
  tipoCargo: { select: { id: true, nombre: true, codigoRegistro: true } },
  especialidad: { select: { id: true, nombre: true, tipoCargoid: true } },
  cph: true,
  ceetps: true,
} satisfies Prisma.DimConcursoInclude

type ConcursoCompleto = Prisma.DimConcursoGetPayload<{ include: typeof includeConcurso }>

function hijaDe(c: ConcursoCompleto) {
  const h = c.tipo === 'cph' ? c.cph : c.ceetps
  if (!h) throw AppError.notFound(`Datos ${c.tipo.toUpperCase()} del concurso no encontrados`)
  return h
}

async function cargarConcurso(db: Db, tipo: TipoConcursoDim, id: string): Promise<ConcursoCompleto> {
  const c = await db.dimConcurso.findUnique({ where: { id }, include: includeConcurso })
  if (!c || c.tipo !== tipo) throw AppError.notFound(`Concurso ${tipo.toUpperCase()} no encontrado`)
  return c
}

/** Misma función que usa el resto para saber si un usuario tiene un permiso (admin siempre). */
export async function usuarioTienePermiso(db: Db, usuarioId: string, modulo: string, accion: string): Promise<boolean> {
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { role: { select: { id: true, slug: true } } } })
  if (!u?.role) return false
  if (esAdmin(u.role.slug)) return true
  const fila = await db.rolePermiso.findFirst({ where: { roleId: u.role.id, permiso: { modulo, accion } } })
  return !!fila
}

// ─── Contexto de evaluación ──────────────────────────────────────────────────

interface Resuelto {
  evaluacion: EvaluacionEtapa1
  bloqueos: BloqueoEtapa1[]
  enEtapa1: boolean
  cargo: { codigoCargo: string; estado: string | null; subEstado: string | null; especialidadId: number | null } | null
  efectorPropuesto: string
  codigoRegistroPropuesto: string
  tipoCargoIdPropuesto: number | null
  especialidadIdPropuesta: number | null
  puestoNombre: string | null
  especialidadNombre: string | null
  tipoConcursoDestino: TipoConcursoDim
  requiereMotivo: boolean
  completaEtapa1: boolean
  pendientes: number
  aprobadas: number
}

function error422(msg: string) {
  return new AppError('VALIDATION_ERROR', msg, 422)
}

async function resolverEfector(db: Db, sigla: string) {
  const buscada = normalizarSigla(sigla)
  const todos = await db.dimEfectores.findMany({ select: { sigla: true, activo: true } })
  return todos.find((e) => normalizarSigla(e.sigla) === buscada) ?? null
}

/** Calcula todo lo que necesitan evaluar, guardar y aprobar, sin escribir. */
async function resolverPropuesta(db: Db, c: ConcursoCompleto, p: PropuestaEtapa1): Promise<Resuelto> {
  const tipo = c.tipo as TipoConcursoDim
  const hija = hijaDe(c)
  const cargo = c.codigoCargo ? await db.dimCargos.findUnique({ where: { codigoCargo: c.codigoCargo } }) : null

  const efActual = (await resolverEfector(db, c.efector))?.sigla ?? c.efector
  let efPropuesto = efActual
  if (p.efector !== undefined && normalizarSigla(p.efector) !== normalizarSigla(efActual)) {
    const ef = await resolverEfector(db, p.efector)
    if (!ef || !ef.activo) throw error422(`El efector ${p.efector} no existe o no está activo`)
    efPropuesto = ef.sigla
  }

  const crActual = c.codigoRegistro
  const crProp = p.codigoRegistro ?? crActual
  const tipoActualId = c.tipoCargoid ?? cargo?.tipoCargoid ?? null
  const espActualId = c.especialidadId ?? cargo?.especialidadId ?? null
  const tipoPropId = p.tipoCargoId !== undefined ? p.tipoCargoId : tipoActualId
  const espPropId = p.especialidadId !== undefined ? p.especialidadId : espActualId
  const carreraCambia = crProp !== crActual
  const puestoCambia = tipoPropId !== tipoActualId
  const espCambia = espPropId !== espActualId

  // Catálogo: carrera gestionable, puesto de esa carrera, especialidad de ese puesto.
  let tipoConcursoDestino = tipo
  if (carreraCambia) {
    if (crProp === '22') throw error422('La carrera 22 es un duplicado de la 37: elegí la 37')
    const g = await db.dimGestionables.findUnique({ where: { codigoRegistro: crProp } })
    const t = g?.activo ? g.tipoConcurso?.toLowerCase() : null
    if (t !== 'cph' && t !== 'ceetps') throw error422(`La carrera ${crProp} no es gestionable como concurso`)
    tipoConcursoDestino = t
  }
  let puestoNombre = c.tipoCargo?.nombre ?? null
  let especialidadNombre = c.especialidad?.nombre ?? null
  if (tipoPropId == null) throw error422('Elegí el puesto')
  if (puestoCambia || carreraCambia || puestoNombre == null) {
    const t = await db.dimTiposCargos.findUnique({ where: { id: tipoPropId } })
    if (!t || !t.activo) throw error422('El puesto no existe o no está activo')
    const crTipo = t.codigoRegistro === '22' ? '37' : t.codigoRegistro
    if (crTipo !== (crProp === '22' ? '37' : crProp)) throw error422('El puesto no pertenece a la carrera elegida')
    puestoNombre = t.nombre
  }
  if (espPropId != null) {
    if (espCambia || puestoCambia || especialidadNombre == null) {
      const e = await db.dimEspecialidades.findUnique({ where: { id: espPropId } })
      if (!e || !e.activo) throw error422('La especialidad no existe o no está activa')
      if (e.tipoCargoid !== tipoPropId) throw error422('La especialidad no pertenece al puesto elegido')
      especialidadNombre = e.nombre
    }
  } else {
    especialidadNombre = null
    if (puestoCambia || carreraCambia || espCambia) {
      const hay = await db.dimEspecialidades.count({ where: { tipoCargoid: tipoPropId, activo: true } })
      if (hay > 0) throw error422('El puesto tiene especialidades: elegí una')
    }
  }

  // Cadena de autorizaciones registrada del concurso.
  const filas = await db.dimAutorizacion.findMany({
    where: { referenciaId: c.id, referenciaTipo: 'dim_concurso' },
    select: { estado: true },
  })
  const pendientes = filas.filter((f) => f.estado === 'pendiente').length
  const aprobadas = filas.filter((f) => f.estado === 'aprobada').length
  const enEtapa1 = estaEnEtapa1(tipo, hija.subEstado, c.etapa)

  const evaluacion = evaluarEtapa1(p, {
    actual: {
      eeConcurso: c.eeConcurso ?? (tipo === 'ceetps' ? c.ceetps?.expedienteConcurso ?? null : null),
      ifAutorizacion: hija.ifAutorizacion,
      efector: efActual,
      codigoRegistro: crActual,
      tipoCargoId: tipoActualId,
      especialidadId: espActualId,
    },
    literalPuestoPropuesto: puestoNombre ?? '',
    cargo: cargo ? { codigoCargo: cargo.codigoCargo } : null,
    efectorActualCanonico: efActual,
    efectorPropuestoCanonico: efPropuesto,
    aprobadas,
    pendientes,
    enEtapa1,
  })

  const cerrado = c.estado === 'finalizado' || c.estado === 'suspendido' || hija.suspendido === true
  const hayTransformacion = evaluacion.transformacion !== null
  const otro = c.codigoCargo ? await concursoAbiertoDeCargo(db, c.codigoCargo, c.id) : null
  let tieneDatos = false
  if (carreraCambia) tieneDatos = await tieneDatosDeEtapas(db, c)
  let cargoOcupado = false
  if (hayTransformacion && cargo) {
    const act = await db.dimActividadHechos.findFirst({ where: { codigoCargo: cargo.codigoCargo, fechaHasta: null }, select: { id: true } })
    cargoOcupado = !!act || cargo.subEstado === DIM_CARGO_SUB_ESTADO.OCUPADO
  }
  let yaDividido = false
  let expedienteRepetido: string | null = null
  if (p.division) {
    yaDividido = c.concursoPrincipalId != null || (await db.dimConcurso.count({ where: { concursoPrincipalId: c.id } })) > 0
    const repetido = await db.dimConcurso.findFirst({ where: { id: { not: c.id }, eeConcurso: { in: p.division.expedientes.map((e) => e.trim()) } }, select: { eeConcurso: true } })
    expedienteRepetido = repetido?.eeConcurso ?? null
  }
  const bloqueos = bloqueosEtapa1({
    estado: c.estado,
    subEstado: hija.subEstado,
    codigoCargo: c.codigoCargo,
    cargoEnDim: cargo ? { codigoCargo: cargo.codigoCargo, estado: cargo.estado } : null,
    otroConcursoAbiertoId: otro?.id ?? null,
    hayTransformacion,
    hayDivision: !!p.division,
    yaDividido,
    expedienteRepetido,
    cambiaCarrera: carreraCambia,
    tieneDatosDeEtapas: tieneDatos,
    cargoOcupado,
    suspendidoOFinalizado: cerrado,
  })
  // Completada la etapa 1, sus datos no se modifican (nadie, tampoco SGRASV): evita ediciones fuera de etapa.
  if (!enEtapa1) bloqueos.push({ codigo: 'etapa1_completa', mensaje: 'La etapa 1 ya está completa: sus datos no se pueden modificar' })
  // (La baja ya no bloquea el avance de la etapa 1: decisión de Jorge, 11/12/2026.)
  // Cargo de guardia POU (CPH-G): solo se concursa por uno igual; al caratular no se cambian sus atributos.
  if (cargo && /^(R-)?CPH-G-/.test(cargo.codigoCargo)) {
    const efectorCambia = normalizarSigla(efPropuesto) !== normalizarSigla(efActual)
    if (efectorCambia || carreraCambia || puestoCambia || espCambia || hayTransformacion || !!p.division) {
      bloqueos.push({ codigo: 'guardia_sin_cambios', mensaje: 'Un cargo de guardia (CPH-G) solo se concursa por uno igual: no se pueden cambiar efector, carrera, puesto ni especialidad' })
    }
  }
  if (hayTransformacion && !evaluacion.transformacion!.prefijoNuevo) {
    bloqueos.push({ codigo: 'sin_prefijo', mensaje: `Sin prefijo de código válido para la carrera ${crProp}` })
  }
  if (p.division) {
    const origenValido = crActual === '87' || crActual === '85'
    if (crProp !== '87' || !origenValido || !/enfermer/i.test(puestoNombre ?? '') || tipo !== 'ceetps' || tipoConcursoDestino !== 'ceetps') {
      bloqueos.push({ codigo: 'division_invalida', mensaje: 'La división en 2 cargos ENF-ATP es solo para enfermería de la carrera 87 (origen carrera 87 u 85)' })
    }
    if (!enEtapa1) bloqueos.push({ codigo: 'division_fuera_etapa1', mensaje: 'La división solo se pide en la caratulación (etapa 1)' })
  }
  if (p.transformar && cargo) {
    const permitidos = prefijosPermitidos({ cr: crProp, literalPuesto: puestoNombre ?? '', prefijoOrigen: prefijoDeCodigo(cargo.codigoCargo) })
    if (!permitidos.includes(p.transformar.prefijo)) {
      bloqueos.push({ codigo: 'prefijo_invalido', mensaje: `El prefijo ${p.transformar.prefijo} no corresponde a esta carrera y puesto (admite: ${permitidos.join(', ') || 'ninguno'})` })
    }
  }

  // Cambio de especialidad respecto de la del cargo: pide motivo (si el cargo no se transforma).
  const requiereMotivo =
    !hayTransformacion && !!cargo && cargo.especialidadId != null && espPropId != null && espPropId !== cargo.especialidadId
  const completaEtapa1 = !enEtapa1 || (!!c.eeConcurso && aprobadas > 0 && pendientes === 0)

  return {
    evaluacion, bloqueos, enEtapa1, cargo,
    efectorPropuesto: efPropuesto,
    codigoRegistroPropuesto: crProp,
    tipoCargoIdPropuesto: tipoPropId,
    especialidadIdPropuesta: espPropId,
    puestoNombre, especialidadNombre, tipoConcursoDestino,
    requiereMotivo, completaEtapa1, pendientes, aprobadas,
  }
}

async function tieneDatosDeEtapas(db: Db, c: ConcursoCompleto): Promise<boolean> {
  const w = { concursoId: c.id }
  const cuentas =
    c.tipo === 'cph'
      ? await Promise.all([db.dimSorteoJuradoCph.count({ where: w }), db.dimInscriptoCph.count({ where: w }), db.dimOrdenMeritoCph.count({ where: w })])
      : await Promise.all([db.dimMiembroJuradoCeetps.count({ where: w }), db.dimInscriptoCeetps.count({ where: w }), db.dimOrdenMeritoCeetps.count({ where: w })])
  const desiertos = await db.dimConcursoDesierto.count({ where: w })
  return [...cuentas, desiertos].some((n) => n > 0)
}

function propuestaDeBody(b: Etapa1Body): PropuestaEtapa1 {
  return {
    eeConcurso: b.eeConcurso,
    ifAutorizacion: b.ifAutorizacion,
    efector: b.efector,
    codigoRegistro: b.codigoRegistro,
    tipoCargoId: b.tipoCargoId,
    especialidadId: b.especialidadId,
    motivoCambioEspecialidad: b.motivoCambioEspecialidad,
    transformar: b.transformar,
    division: b.division,
  }
}

// ─── GET /:id ────────────────────────────────────────────────────────────────

export async function getConcursoDimDetalle(tipo: TipoConcursoDim, id: string) {
  const c = await cargarConcurso(prisma, tipo, id)
  const hija = hijaDe(c)
  // Todo se pide en paralelo: cada consulta es un viaje a la base (Neon), y en serie el detalle tardaba segundos.
  const [cargo, persona, bajaSemanal, carrera, gestionable, otro, ocupante, auts, vinculados] = await Promise.all([
    c.codigoCargo
      ? prisma.dimCargos.findUnique({
          where: { codigoCargo: c.codigoCargo },
          include: { dimTipoCargo: { select: { nombre: true } }, dimEspecialidad: { select: { nombre: true } } },
        })
      : Promise.resolve(null),
    personaDeLaBaja(c.motivoOrigen === 'ampliacion' ? null : c.idSialRolBaja, c.codigoCargo),
    // Etapa 1: la baja tiene que haber impactado en las bajas semanales para pasar a la etapa 2.
    bajaImpactadaEnSemanales(c),
    prisma.dimCarreras.findUnique({ where: { codigoRegistro: c.codigoRegistro } }),
    prisma.dimGestionables.findUnique({ where: { codigoRegistro: c.codigoRegistro } }),
    c.codigoCargo ? concursoAbiertoDeCargo(prisma, c.codigoCargo, c.id) : Promise.resolve(null),
    c.codigoCargo ? prisma.dimActividadHechos.findFirst({ where: { codigoCargo: c.codigoCargo, fechaHasta: null }, select: { id: true } }) : Promise.resolve(null),
    prisma.dimAutorizacion.findMany({
      where: { referenciaId: id, referenciaTipo: 'dim_concurso' },
      orderBy: { createdAt: 'desc' },
      include: {
        resueltoPor: { select: { nombre: true, apellido: true, username: true } },
        solicitadoPor: { select: { nombre: true, apellido: true, username: true } },
      },
    }),
    prisma.dimConcurso.findMany({
      where: { OR: [{ concursoPrincipalId: id }, ...(c.concursoPrincipalId ? [{ id: c.concursoPrincipalId }, { concursoPrincipalId: c.concursoPrincipalId, id: { not: id } }] : [])] },
      select: { id: true, codigoCargo: true, eeConcurso: true, concursoPrincipalId: true },
    }),
  ])
  const rolBaja = c.motivoOrigen !== 'ampliacion' && /^\d{6,}-\d+$/.test(c.idSialRolBaja ?? '') ? c.idSialRolBaja : (bajaSemanal.idSialRol ?? null)
  const puestoRolBaja = rolBaja ? (await prisma.dimPuestos.findUnique({ where: { idSialRol: rolBaja }, select: { literalPuesto: true } }))?.literalPuesto ?? null : null
  const nombre = (u: { nombre: string | null; apellido: string | null; username: string } | null) =>
    u ? [u.nombre, u.apellido].filter(Boolean).join(' ') || u.username : null
  const historial = auts.map((a) => ({
    id: a.id,
    estado: a.estado,
    paso: (a.payload as PayloadEtapa1 | null)?.paso ?? 'sgrasv',
    cambios: (a.payload as PayloadEtapa1 | null)?.cambios ?? [],
    observaciones: a.observaciones,
    solicitadaPor: nombre(a.solicitadoPor),
    resueltaPor: nombre(a.resueltoPor),
    createdAt: a.createdAt,
    resueltaAt: a.estado === 'pendiente' ? null : a.updatedAt,
  }))
  const pendiente = historial.find((h) => h.estado === 'pendiente') ?? null
  const rechazada = !pendiente ? historial.find((h) => h.estado === 'rechazada') ?? null : null
  const { cph, ceetps, ...padre } = c
  const eeConcurso = c.eeConcurso ?? ceetps?.expedienteConcurso ?? null
  return {
    ...padre,
    eeConcurso,
    cph,
    ceetps,
    version: c.updatedAt.toISOString(),
    etapa1: estaEnEtapa1(tipo, hija.subEstado, c.etapa),
    etapaActual: Math.max(c.etapa ?? 1, etapaDeSubEstado(tipo, hija.subEstado)),
    puesto: c.tipoCargo ? { id: c.tipoCargo.id, nombre: c.tipoCargo.nombre } : cargo?.dimTipoCargo ? { id: cargo.tipoCargoid, nombre: cargo.dimTipoCargo.nombre } : null,
    especialidadConcurso: c.especialidad ? { id: c.especialidad.id, nombre: c.especialidad.nombre } : cargo?.dimEspecialidad ? { id: cargo.especialidadId, nombre: cargo.dimEspecialidad.nombre } : null,
    carrera: carrera ? { codigoRegistro: carrera.codigoRegistro, litCodReg: carrera.litCodReg, tipoConcurso: gestionable?.tipoConcurso ?? null } : null,
    cargo: cargo
      ? {
          codigoCargo: cargo.codigoCargo,
          estado: cargo.estado,
          subEstado: cargo.subEstado,
          efector: cargo.efector,
          codigoRegistro: cargo.codigoRegistro,
          tipoCargo: cargo.dimTipoCargo?.nombre ?? cargo.literalPuestoLegacy ?? null,
          especialidad: cargo.dimEspecialidad?.nombre ?? cargo.especialidadLegacy ?? null,
          tieneOcupante: !!ocupante || cargo.subEstado === DIM_CARGO_SUB_ESTADO.OCUPADO,
        }
      : null,
    baja: {
      persona,
      sinImpactarEnSemanales: false,
      // Rol de la baja y el puesto de ese rol (literal del padrón), no el del cargo.
      idSialRol: rolBaja,
      puestoRol: puestoRolBaja,
      tipoBaja: c.tipoBaja,
      docRespaldatoria: c.docRespaldatoria,
      partidaPresupuestaria: c.partidaPresupuestaria,
      cargaHoraria: c.cargaHoraria,
      fechaPaseParalelo: c.fechaPaseParalelo,
      fechaBaja: hija.fechaBaja,
    },
    documentoOrigen: c.motivoOrigen === 'nuevo_cargo' ? c.eeCreacion : c.eeBaja,
    autorizacion: { pendiente, ultimaRechazada: rechazada },
    historialAutorizaciones: historial,
    /** División 1 -> 2: principal (si es hermano) y hermanos. Jurado, inscriptos y OM son los del principal. */
    division: {
      esHermano: c.concursoPrincipalId != null,
      principal: vinculados.find((v) => v.id === c.concursoPrincipalId) ?? null,
      hermanos: vinculados.filter((v) => v.id !== c.concursoPrincipalId),
    },
    esNoConcursable: esCargoNoConcursable(c.codigoCargo),
    otroConcursoAbierto: otro,
    cargoNoVigente: !!cargo && cargo.estado !== DIM_CARGO_ESTADO.VIGENTE && cargo.estado !== DIM_CARGO_ESTADO.EN_VALIDACION,
  }
}

/** Persona de la baja: por id_sial_rol_baja; si no, la última actividad del cargo. */
/** Persona de la baja (por el rol); si no resuelve, el último ocupante del cargo, marcado como tal (en una
 * ampliación no hay baja: se muestra el último ocupante). */
async function personaDeLaBaja(idSialRolBaja: string | null, codigoCargo: string | null) {
  let cuil: string | null = null
  let fuente: 'baja' | 'ocupante' = 'baja'
  if (idSialRolBaja) {
    const a = await prisma.dimActividadHechos.findFirst({ where: { idSialRol: idSialRolBaja, cuil: { not: null } }, orderBy: { fechaDesde: 'desc' }, select: { cuil: true } })
    cuil = a?.cuil ?? null
  }
  if (!cuil && codigoCargo) {
    const a = await prisma.dimActividadHechos.findFirst({ where: { codigoCargo, cuil: { not: null } }, orderBy: { fechaDesde: 'desc' }, select: { cuil: true } })
    cuil = a?.cuil ?? null
    fuente = 'ocupante'
  }
  if (!cuil) return null
  const p = await prisma.dimPersonas.findUnique({ where: { cuil }, select: { cuil: true, apellidoNombre: true } })
  return { cuil, apellidoNombre: p?.apellidoNombre ?? null, fuente }
}

// ─── GET /catalogos ──────────────────────────────────────────────────────────

export async function getCatalogosEtapa1() {
  const [efectores, gestionables, tipos, especialidades] = await Promise.all([
    prisma.dimEfectores.findMany({ where: { activo: true }, select: { sigla: true, nombre: true }, orderBy: { sigla: 'asc' } }),
    prisma.dimGestionables.findMany({
      where: { activo: true, codigoRegistro: { not: '22' }, tipoConcurso: { in: ['cph', 'ceetps', 'CPH', 'CEETPS'] } },
      include: { carrera: { select: { litCodReg: true } } },
      orderBy: { codigoRegistro: 'asc' },
    }),
    prisma.dimTiposCargos.findMany({ where: { activo: true }, select: { id: true, nombre: true, codigoRegistro: true }, orderBy: { nombre: 'asc' } }),
    prisma.dimEspecialidades.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipoCargoid: true }, orderBy: { nombre: 'asc' } }),
  ])
  const crs = new Set(gestionables.map((g) => g.codigoRegistro))
  const puestos = tipos.filter((t) => crs.has(t.codigoRegistro) && !/sin especificar/i.test(t.nombre))
  const idsPuestos = new Set(puestos.map((p) => p.id))
  return {
    efectores,
    carreras: gestionables.map((g) => ({
      codigoRegistro: g.codigoRegistro,
      litCodReg: g.carrera.litCodReg,
      tipoConcurso: (g.tipoConcurso ?? '').toLowerCase(),
    })),
    puestos: puestos.map((p) => ({
      ...p,
      prefijosPermitidos: prefijosPermitidos({ cr: p.codigoRegistro, literalPuesto: p.nombre }),
    })),
    especialidades: especialidades.filter((e) => idsPuestos.has(e.tipoCargoid)),
  }
}

// ─── POST /:id/etapa1/evaluar ────────────────────────────────────────────────

export async function evaluarEtapa1Service(tipo: TipoConcursoDim, id: string, body: Etapa1Body, usuarioId?: string) {
  const c = await cargarConcurso(prisma, tipo, id)
  const r = await resolverPropuesta(prisma, c, propuestaDeBody(body))
  // Mismo criterio que al guardar: pasar a la etapa 2 sin el permiso de SGRASV queda pendiente de SGRASV.
  const esSgrasv = usuarioId ? await usuarioTienePermiso(prisma, usuarioId, 'autorizaciones', 'resolver_sgrasv') : false
  const pasaAEtapa2 = estaEnEtapa1(tipo, hijaDe(c).subEstado, c.etapa)
  const autorizacion: ResultadoGuardado['autorizacion'] = pasaAEtapa2 && !esSgrasv ? 'sgrasv' : r.evaluacion.autorizacion
  return {
    cambios: r.evaluacion.cambios,
    autorizacion,
    transformacion: r.evaluacion.transformacion
      ? {
          cargoOrigen: r.evaluacion.transformacion.cargoOrigen,
          prefijoOrigen: r.evaluacion.transformacion.prefijoOrigen,
          prefijoNuevo: r.evaluacion.transformacion.prefijoNuevo,
          cambiaTipoConcurso: r.tipoConcursoDestino !== tipo,
          division: body.division ? { prefijo: PREFIJO_DIVISION, expedientes: body.division.expedientes } : null,
        }
      : null,
    requiereMotivoCambioEspecialidad: r.requiereMotivo,
    bloqueos: r.bloqueos,
    completaEtapa1: r.enEtapa1 && autorizacion === 'ninguna',
  }
}

// ─── PUT /:id/etapa1 ─────────────────────────────────────────────────────────

export interface ResultadoGuardado {
  aplicado: boolean
  autorizacionId: string | null
  paso: 'sgrasv' | 'director' | null
  autorizacion: 'ninguna' | 'sgrasv' | 'sgrasv_director'
}

async function bloquearCargo(tx: Prisma.TransactionClient, codigoCargo: string | null) {
  if (!codigoCargo) return
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${'dim_concurso:' + codigoCargo}))`)
}

function lanzarBloqueos(bloqueos: BloqueoEtapa1[], concursoId: string) {
  if (bloqueos.length === 0) return
  logger.warn({ concursoId, codigos: bloqueos.map((b) => b.codigo) }, 'etapa 1 bloqueada')
  throw AppError.conflict(bloqueos[0]!.mensaje, { bloqueos })
}

export async function guardarEtapa1Service(
  tipo: TipoConcursoDim,
  id: string,
  body: Etapa1Body,
  usuario: UsuarioEtapa1,
): Promise<ResultadoGuardado> {
  return prisma.$transaction(async (tx) => {
    const previo = await tx.dimConcurso.findUnique({ where: { id }, select: { codigoCargo: true, tipo: true } })
    if (!previo || previo.tipo !== tipo) throw AppError.notFound(`Concurso ${tipo.toUpperCase()} no encontrado`)
    await bloquearCargo(tx, previo.codigoCargo)
    const c = await cargarConcurso(tx, tipo, id)
    if (c.updatedAt.toISOString() !== body.version) {
      logger.warn({ concursoId: id, codigo: 'version' }, 'etapa 1: el concurso cambió')
      throw AppError.conflict('El concurso cambió mientras lo editabas: recargá la pantalla')
    }
    const propuesta = propuestaDeBody(body)
    const r = await resolverPropuesta(tx, c, propuesta)
    lanzarBloqueos(r.bloqueos, id)
    if (r.requiereMotivo && !body.motivoCambioEspecialidad) {
      throw error422('La especialidad difiere de la del cargo: indicá el motivo del cambio')
    }

    // Una autorización pendiente que haya quedado se reemplaza al guardar (se vuelve a pedir si corresponde).
    const esSgrasv = await usuarioTienePermiso(tx, usuario.id, 'autorizaciones', 'resolver_sgrasv')
    const pendientes = await tx.dimAutorizacion.findMany({ where: { referenciaId: id, referenciaTipo: 'dim_concurso', estado: 'pendiente' }, select: { id: true } })
    if (pendientes.length > 0) {
      await tx.dimAutorizacion.updateMany({
        where: { id: { in: pendientes.map((p) => p.id) } },
        data: { estado: 'rechazada', resueltoPorId: usuario.id, observaciones: 'Reemplazada al guardar: la etapa 1 ya no requiere autorización.' },
      })
    }

    const ev = r.evaluacion
    // Pasar a la etapa 2 lo autoriza SGRASV (decisión de Jorge, 11/12/2026): quien no tiene ese permiso (p. ej. un
    // Supervisor de Concursos) guarda la etapa 1 y queda pendiente de SGRASV. SGRASV la aplica directo. Sin paso Director.
    const pasaAEtapa2 = estaEnEtapa1(tipo, hijaDe(c).subEstado, c.etapa)
    const autorizacion: ResultadoGuardado['autorizacion'] = pasaAEtapa2 && !esSgrasv ? 'sgrasv' : 'ninguna'

    // Lo que no necesita autorización se aplica ya: IF y primera carga del expediente.
    const primeraCarga = !(c.eeConcurso ?? c.ceetps?.expedienteConcurso) && !!body.eeConcurso
    if (autorizacion === 'ninguna') {
      await aplicarEtapa1Tx(tx, id, tipo, propuesta, usuario.id, null)
      await cerrarTareasDeConcurso(tx as typeof prisma, id)
      return { aplicado: true, autorizacionId: null, paso: null, autorizacion }
    }
    await aplicarInmediatoTx(tx, c, tipo, propuesta, { primeraCarga, pendiente: true })
    await cerrarTareasDeConcurso(tx as typeof prisma, id)

    const base: Omit<PayloadEtapa1, 'paso'> = {
      version: 1,
      requiereDirector: false,
      cambios: ev.cambios,
      propuesta,
    }
    const slugSgrasv = await resolverSlugPorPermiso(tx, 'autorizaciones', 'resolver_sgrasv')
    if (esSgrasv) {
      // El paso SGRASV se autoaprueba (traza) y sigue el Director, o se aplica si no hace falta.
      await tx.dimAutorizacion.create({
        data: {
          tipo: TIPO_AUT[tipo], referenciaId: id, referenciaTipo: 'dim_concurso', estado: 'aprobada',
          resolverPorRolSlug: slugSgrasv, solicitadoPorId: usuario.id, resueltoPorId: usuario.id,
          observaciones: 'Aprobada automáticamente por quien tiene permiso de SGRASV.',
          payload: { ...base, paso: 'sgrasv' } as unknown as Prisma.InputJsonValue,
        },
      })
      if (!ev.requiereDirector) {
        await aplicarEtapa1Tx(tx, id, tipo, propuesta, usuario.id, null)
        return { aplicado: true, autorizacionId: null, paso: null, autorizacion }
      }
      const a = await crearPasoPendienteTx(tx, tipo, id, usuario.id, 'director', base)
      return { aplicado: false, autorizacionId: a.id, paso: 'director', autorizacion }
    }
    const a = await crearPasoPendienteTx(tx, tipo, id, usuario.id, 'sgrasv', base)
    return { aplicado: false, autorizacionId: a.id, paso: 'sgrasv', autorizacion }
  }, TX_OPTS_LARGA)
}

/** Crea el paso pendiente (SGRASV o Director) y avisa al rol que lo resuelve. */
export async function crearPasoPendienteTx(
  tx: Prisma.TransactionClient,
  tipo: TipoConcursoDim,
  concursoId: string,
  solicitadoPorId: string | null,
  paso: 'sgrasv' | 'director',
  base: Omit<PayloadEtapa1, 'paso'>,
) {
  const slug = await resolverSlugPorPermiso(tx, 'autorizaciones', paso === 'director' ? 'resolver_director' : 'resolver_sgrasv')
  const a = await tx.dimAutorizacion.create({
    data: {
      tipo: TIPO_AUT[tipo], referenciaId: concursoId, referenciaTipo: 'dim_concurso',
      resolverPorRolSlug: slug, solicitadoPorId,
      payload: { ...base, paso } as unknown as Prisma.InputJsonValue,
    },
  })
  // Sin notificación: la alerta de autorización pendiente ya avisa al rol que resuelve (decisión de Jorge, 10/12/2026).
  return a
}

// ─── Aplicar ─────────────────────────────────────────────────────────────────

const hoy = () => new Date(new Date().toISOString().slice(0, 10))

/** Cambios que no esperan autorización: expediente en la primera carga e IF. Deja el concurso "a caratulado". */
async function aplicarInmediatoTx(
  tx: Prisma.TransactionClient,
  c: ConcursoCompleto,
  tipo: TipoConcursoDim,
  p: PropuestaEtapa1,
  opts: { primeraCarga: boolean; pendiente: boolean },
) {
  const hija = hijaDe(c)
  const enEtapa1 = estaEnEtapa1(tipo, hija.subEstado, c.etapa)
  const ifa = p.ifAutorizacion !== undefined ? (p.ifAutorizacion?.trim() || null) : undefined
  if (opts.primeraCarga) {
    await tx.dimConcurso.update({
      where: { id: c.id },
      data: { eeConcurso: p.eeConcurso.trim(), ...(enEtapa1 ? { estado: 'activo', etapa: 1 } : {}) },
    })
  }
  const dataHija = {
    ...(ifa !== undefined ? { ifAutorizacion: ifa } : {}),
    pendienteAutorizacion: opts.pendiente,
    ...(enEtapa1 ? { subEstado: 'a-caratulado' } : {}),
    ...(tipo === 'cph' ? { aprobadoDirector: false } : {}),
  }
  if (opts.primeraCarga && tipo === 'ceetps') (dataHija as Record<string, unknown>).expedienteConcurso = p.eeConcurso.trim()
  if (tipo === 'cph') await tx.dimConcursoCph.update({ where: { concursoId: c.id }, data: dataHija })
  else await tx.dimConcursoCeetps.update({ where: { concursoId: c.id }, data: dataHija as Prisma.DimConcursoCeetpsUpdateInput })
}

/**
 * Aplica la etapa 1 completa: cambios del concurso, transformación del cargo si corresponde y, si el
 * concurso estaba en la etapa 1, lo pasa a la etapa 2. Revalida todo (si algo falla lanza y la
 * transacción no escribe nada). Se llama al guardar sin autorización o al aprobar el último paso.
 */
export async function aplicarEtapa1Tx(
  tx: Prisma.TransactionClient,
  concursoId: string,
  tipo: TipoConcursoDim,
  p: PropuestaEtapa1,
  usuarioId: string,
  autorizacionId: string | null,
) {
  const c0 = await tx.dimConcurso.findUnique({ where: { id: concursoId }, select: { codigoCargo: true } })
  await bloquearCargo(tx, c0?.codigoCargo ?? null)
  const c = await cargarConcurso(tx, tipo, concursoId)
  const hija = hijaDe(c)
  const r = await resolverPropuesta(tx, c, p)
  lanzarBloqueos(r.bloqueos, concursoId)
  const enEtapa1 = estaEnEtapa1(tipo, hija.subEstado, c.etapa)
  const ee = p.eeConcurso.trim()

  const dataPadre: Prisma.DimConcursoUncheckedUpdateInput = {
    eeConcurso: ee,
    efector: r.efectorPropuesto,
    codigoRegistro: r.codigoRegistroPropuesto,
    tipoCargoid: r.tipoCargoIdPropuesto,
    especialidadId: r.especialidadIdPropuesta,
  }
  const tr = r.evaluacion.transformacion
  const div = p.division
  let cargoHermano: string | null = null
  if (div && c.codigoCargo) {
    const res = await dividirCargoDeConcursoTx(tx, concursoId, c.codigoCargo, {
      efector: r.efectorPropuesto,
      codigoRegistro: r.codigoRegistroPropuesto,
      tipoCargoId: r.tipoCargoIdPropuesto,
      especialidadId: r.especialidadIdPropuesta,
      literalPuesto: r.puestoNombre,
      especialidadNombre: r.especialidadNombre,
    })
    cargoHermano = res.cargosNuevos[1]
    dataPadre.codigoCargo = res.cargosNuevos[0]
    dataPadre.eeConcurso = div.expedientes[0].trim()
    dataPadre.observaciones = [
      c.observaciones,
      `Cargo ${res.cargoOrigen} pasó a No vigente; dividido en ${res.cargosNuevos.join(' y ')} (etapa 1${autorizacionId ? `, autorización ${autorizacionId}` : ''}).`,
    ].filter(Boolean).join('\n')
    await tx.dimGestionConcurso.updateMany({ where: { codigoCargo: res.cargoOrigen }, data: { codigoCargo: res.cargosNuevos[0] } })
  } else if (tr && c.codigoCargo) {
    const res = await transformarCargoDeConcursoTx(tx, concursoId, c.codigoCargo, {
      efector: r.efectorPropuesto,
      codigoRegistro: r.codigoRegistroPropuesto,
      tipoCargoId: r.tipoCargoIdPropuesto,
      especialidadId: r.especialidadIdPropuesta,
      literalPuesto: r.puestoNombre,
      especialidadNombre: r.especialidadNombre,
      prefijoElegido: p.transformar?.prefijo ?? tr.prefijoNuevo,
    })
    dataPadre.codigoCargo = res.cargoNuevo
    dataPadre.observaciones = [
      c.observaciones,
      `Cargo ${res.cargoOrigen} pasó a No vigente; nuevo cargo ${res.cargoNuevo} (etapa 1${autorizacionId ? `, autorización ${autorizacionId}` : ''}).`,
    ].filter(Boolean).join('\n')
    await tx.dimGestionConcurso.updateMany({ where: { codigoCargo: res.cargoOrigen }, data: { codigoCargo: res.cargoNuevo } })
  }

  const destino = r.tipoConcursoDestino
  const cambioEsp = !!r.cargo && !tr && r.cargo.especialidadId != null && r.especialidadIdPropuesta != null && r.especialidadIdPropuesta !== r.cargo.especialidadId
  const motivo = p.motivoCambioEspecialidad?.trim() || null
  const ifa = p.ifAutorizacion !== undefined ? (p.ifAutorizacion?.trim() || null) : hija.ifAutorizacion
  const sub = enEtapa1 ? (destino === 'cph' ? 'b-sorteo jur' : 'a-autzn') : hija.subEstado
  const estado = enEtapa1 ? (destino === 'cph' ? 'activo' : 'autorizado') : c.estado
  if (enEtapa1) {
    dataPadre.estado = estado
    dataPadre.etapa = etapaDeSubEstado(destino, sub)
  }
  const fechaAut = hija.fechaAutorizacion ?? (enEtapa1 ? hoy() : null)

  if (destino === tipo) {
    if (tipo === 'cph') {
      await tx.dimConcursoCph.update({
        where: { concursoId },
        data: {
          ifAutorizacion: ifa, fechaAutorizacion: fechaAut, subEstado: sub,
          puestoSolicitado: r.puestoNombre, especialidadSolicitada: r.especialidadNombre,
          cambioEspecialidad: cambioEsp, motivoCambioEspecialidad: cambioEsp ? motivo : null,
          pendienteAutorizacion: false, aprobadoDirector: false,
        },
      })
    } else {
      await tx.dimConcursoCeetps.update({
        where: { concursoId },
        data: {
          expedienteConcurso: ee, ifAutorizacion: ifa, fechaAutorizacion: fechaAut, subEstado: sub,
          puestoSolicitado: r.puestoNombre, cambioEspecialidad: cambioEsp,
          docCambioEspecialidad: cambioEsp ? motivo?.slice(0, 500) ?? null : null,
          pendienteAutorizacion: false,
        },
      })
    }
    await tx.dimConcurso.update({ where: { id: concursoId }, data: dataPadre })
    if (div && cargoHermano) {
      await crearHermanoTx(tx, c, {
        codigoCargo: cargoHermano, ee: div.expedientes[1].trim(), efector: r.efectorPropuesto, codigoRegistro: r.codigoRegistroPropuesto,
        tipoCargoId: r.tipoCargoIdPropuesto, especialidadId: r.especialidadIdPropuesta,
        estado: dataPadre.estado as Prisma.DimConcursoUncheckedCreateInput['estado'], etapa: dataPadre.etapa as number,
        sub, ifa, fechaAut, puesto: r.puestoNombre, cambioEsp, motivo,
        observaciones: `Hermano de ${c.codigoCargo ?? concursoId}: cargo dividido en 2 ENF-ATP, comparte sorteo y orden de mérito con el concurso principal ${concursoId}.`,
      })
    }
  } else {
    // Cambio de carrera entre CPH y CEETPS: cambia el tipo y la fila hija (sin jurado ni inscriptos: ya validado).
    await cambiarTipoConcursoTx(tx, c, destino, { sub, ee, ifa, fechaAut, puesto: r.puestoNombre, especialidad: r.especialidadNombre, cambioEsp, motivo })
    dataPadre.tipo = destino
    await tx.dimConcurso.update({ where: { id: concursoId }, data: dataPadre })
  }
  await cerrarTareasDeConcurso(tx as typeof prisma, concursoId)
  void usuarioId
}

/** Concurso hermano de la división (diseño 8.3): datos comunes copiados, jurado/inscriptos/OM quedan en el principal. */
async function crearHermanoTx(
  tx: Prisma.TransactionClient,
  c: ConcursoCompleto,
  v: {
    codigoCargo: string; ee: string; efector: string; codigoRegistro: string; tipoCargoId: number | null; especialidadId: number | null
    estado: Prisma.DimConcursoUncheckedCreateInput['estado']; etapa: number; sub: string | null; ifa: string | null; fechaAut: Date | null
    puesto: string | null; cambioEsp: boolean; motivo: string | null; observaciones: string
  },
) {
  const hija = hijaDe(c)
  const nuevo = await tx.dimConcurso.create({
    data: {
      tipo: c.tipo, motivoOrigen: c.motivoOrigen, efector: v.efector, codigoRegistro: v.codigoRegistro,
      tipoCargoid: v.tipoCargoId, especialidadId: v.especialidadId, codigoCargo: v.codigoCargo,
      estado: v.estado, etapa: v.etapa, eeBaja: c.eeBaja, eeCreacion: c.eeCreacion, eeConcurso: v.ee,
      idSialRolBaja: c.idSialRolBaja, sesionId: c.sesionId, observaciones: v.observaciones,
      concursoPrincipalId: c.id,
    },
    select: { id: true },
  })
  await tx.dimConcursoCeetps.create({
    data: {
      concursoId: nuevo.id, expedienteConcurso: v.ee, fechaBaja: hija.fechaBaja, ifAutorizacion: v.ifa, fechaAutorizacion: v.fechaAut,
      tipoGestion: hija.tipoGestion, subEstado: v.sub, puestoSolicitado: v.puesto, cambioEspecialidad: v.cambioEsp,
      docCambioEspecialidad: v.cambioEsp ? v.motivo?.slice(0, 500) ?? null : null, pendienteAutorizacion: false,
    },
  })
  const etiquetas = await tx.dimEtiquetaConcurso.findMany({ where: { concursoId: c.id }, select: { etiquetaId: true } })
  if (etiquetas.length > 0) {
    await tx.dimEtiquetaConcurso.createMany({ data: etiquetas.map((e) => ({ etiquetaId: e.etiquetaId, concursoId: nuevo.id })), skipDuplicates: true })
  }
  const g = await tx.dimGestionConcurso.findUnique({ where: { concursoId: c.id } })
  if (g) {
    await tx.dimGestionConcurso.create({
      data: {
        tipo: g.tipo, usuarioId: g.usuarioId, codigoCargo: v.codigoCargo, efector: v.efector, codigoRegistro: v.codigoRegistro,
        puesto: g.puesto, especialidad: g.especialidad, documentoOrigen: g.documentoOrigen, cantidad: 1, concursoId: nuevo.id,
      },
    })
  }
  return nuevo.id
}

async function cambiarTipoConcursoTx(
  tx: Prisma.TransactionClient,
  c: ConcursoCompleto,
  destino: TipoConcursoDim,
  v: { sub: string | null; ee: string; ifa: string | null; fechaAut: Date | null; puesto: string | null; especialidad: string | null; cambioEsp: boolean; motivo: string | null },
) {
  const vieja = hijaDe(c)
  const comunes = {
    concursoId: c.id,
    fechaBaja: vieja.fechaBaja,
    ifAutorizacion: v.ifa,
    fechaAutorizacion: v.fechaAut,
    tipoGestion: vieja.tipoGestion,
    subEstado: v.sub,
    puestoSolicitado: v.puesto,
    cambioEspecialidad: v.cambioEsp,
    pendienteAutorizacion: false,
  }
  if (destino === 'ceetps') {
    await tx.dimConcursoCph.delete({ where: { concursoId: c.id } })
    await tx.dimConcursoCeetps.create({
      data: { ...comunes, expedienteConcurso: v.ee, docCambioEspecialidad: v.cambioEsp ? v.motivo?.slice(0, 500) ?? null : null },
    })
  } else {
    await tx.dimConcursoCeetps.delete({ where: { concursoId: c.id } })
    await tx.dimConcursoCph.create({
      data: { ...comunes, especialidadSolicitada: v.especialidad, motivoCambioEspecialidad: v.cambioEsp ? v.motivo : null },
    })
  }
}

// ─── Suspensión: el cargo vacante pasa a No vigente ──────────────────────────

/** p-suspendido = concurso cancelado: su cargo vacante (sin actividad abierta) pasa a No vigente. */
export async function cargoDeSuspendidoANoVigenteTx(tx: Prisma.TransactionClient, codigoCargo: string | null): Promise<boolean> {
  if (!codigoCargo) return false
  const cargo = await tx.dimCargos.findUnique({ where: { codigoCargo }, select: { estado: true, subEstado: true } })
  if (!cargo || (cargo.estado !== DIM_CARGO_ESTADO.VIGENTE && cargo.estado !== DIM_CARGO_ESTADO.EN_VALIDACION)) return false
  if (cargo.subEstado !== DIM_CARGO_SUB_ESTADO.VACANTE) return false
  const act = await tx.dimActividadHechos.findFirst({ where: { codigoCargo, fechaHasta: null }, select: { id: true } })
  if (act) return false
  await tx.dimCargos.update({ where: { codigoCargo }, data: { estado: DIM_CARGO_ESTADO.NO_VIGENTE, subEstado: null } })
  return true
}

/** El PATCH de etapas 2 a 5 no acepta campos de etapa 1: se guardan con PUT /:id/etapa1. */
export function rechazarCamposDeEtapa1(body: object, campos: readonly string[]) {
  const presentes = campos.filter((k) => (body as Record<string, unknown>)[k] !== undefined)
  if (presentes.length > 0) {
    throw AppError.badRequest(`Los campos de la etapa 1 (${presentes.join(', ')}) se guardan con PUT /:id/etapa1`)
  }
}

export const CAMPOS_ETAPA1_CPH = [
  'eeConcurso', 'ifAutorizacion', 'especialidadSolicitada', 'puestoSolicitado', 'puestoCargoSolicitadoId',
  'siglaSolicitada', 'codigoRegistroSolicitadoId', 'cambioEspecialidad', 'motivoCambioEspecialidad', 'pendienteAutorizacion',
] as const
export const CAMPOS_ETAPA1_CEETPS = [
  'eeConcurso', 'ifAutorizacion', 'puestoSolicitado', 'puestoCargoSolicitadoId', 'cambioEspecialidad',
  'docCambioEspecialidad', 'pendienteAutorizacion',
] as const

// ─── POST /:id/suspender ─────────────────────────────────────────────────────
/**
 * Suspender concurso (decisión de Jorge, 10/12/2026): el concurso ya no es válido, así que se finaliza y su cargo
 * pasa a No vigente. Si el cargo tiene ocupante no se toca (un cargo ocupado no está en concurso): solo se
 * finaliza el concurso. Queda asentado en las observaciones con el motivo, el usuario y la fecha.
 */
export async function suspenderConcursoService(
  tipo: TipoConcursoDim,
  id: string,
  motivo: string,
  usuario: { id: string; nombre?: string | null },
) {
  const c = await prisma.dimConcurso.findUnique({ where: { id }, select: { id: true, tipo: true, estado: true, codigoCargo: true, observaciones: true } })
  if (!c || c.tipo !== tipo) throw AppError.notFound('Concurso no encontrado')
  if (c.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  const hoy = new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
  return prisma.$transaction(async (tx) => {
    const ocupante = c.codigoCargo
      ? await tx.dimActividadHechos.findFirst({ where: { codigoCargo: c.codigoCargo, fechaHasta: null }, select: { idSialRol: true } })
      : null
    let cargoNoVigente = false
    if (c.codigoCargo && !ocupante) {
      const r = await tx.dimCargos.updateMany({
        where: { codigoCargo: c.codigoCargo, estado: { not: DIM_CARGO_ESTADO.NO_VIGENTE } },
        data: { estado: DIM_CARGO_ESTADO.NO_VIGENTE, subEstado: null },
      })
      cargoNoVigente = r.count > 0
    }
    const nota = `Concurso suspendido por ${usuario.nombre || usuario.id} (${hoy}): ${motivo}` +
      (c.codigoCargo ? (ocupante ? `. El cargo ${c.codigoCargo} sigue ocupado y no se modificó.` : `. Cargo ${c.codigoCargo} a No vigente.`) : '')
    await tx.dimConcurso.update({
      where: { id },
      data: { estado: 'finalizado', observaciones: [c.observaciones?.trim(), nota].filter(Boolean).join(' | ') },
    })
    await cerrarTareasDeConcurso(tx as typeof prisma, id)
    return { id, estado: 'finalizado' as const, codigoCargo: c.codigoCargo, cargoNoVigente, cargoOcupado: !!ocupante }
  }, TX_OPTS_LARGA)
}

// ─── IF de autorización después de la etapa 1 ───────────────────────────────
/**
 * Con la etapa 1 ya avanzada, el único dato que se completa es el IF de autorización (decisión de Jorge, 12/2026).
 * No toca nada más del concurso ni pide autorización. No se puede en un concurso suspendido.
 */
export async function guardarIfAutorizacionService(tipo: TipoConcursoDim, id: string, ifAutorizacion: string | null, usuarioId: string) {
  const c = await prisma.dimConcurso.findUnique({ where: { id }, select: { tipo: true, estado: true } })
  if (!c || c.tipo !== tipo) throw AppError.notFound(`Concurso ${tipo.toUpperCase()} no encontrado`)
  if (c.estado === 'suspendido') throw AppError.conflict('El concurso está suspendido: no se puede modificar')
  const valor = ifAutorizacion?.trim() || null
  if (tipo === 'cph') await prisma.dimConcursoCph.update({ where: { concursoId: id }, data: { ifAutorizacion: valor } })
  else await prisma.dimConcursoCeetps.update({ where: { concursoId: id }, data: { ifAutorizacion: valor } })
  await prisma.dimConcurso.update({ where: { id }, data: { updatedAt: new Date() } })
  logger.info({ concursoId: id, usuarioId }, 'IF de autorización actualizado')
  return { ifAutorizacion: valor }
}
