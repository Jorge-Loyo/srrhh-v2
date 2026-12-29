// Cargo al que va un concurso que nace de una baja (lógica pura, sin BD). Decisión de Jorge (12/2026):
// el concurso cubre EL MISMO cargo que dejó la persona de la baja; solo si no se puede resolver se PROPONE
// un cargo nuevo (no se crea solo). Si la persona retiene ese cargo, el concurso es del cargo de reemplazo R-.
import { prefijoCodigoMsgc } from '../../shared/acronimoMsgc.js'
import { esSituacionRetencion } from '../../shared/situacionRevista.js'
import { normTexto, normClave } from '../actualizadores/normalizar.js'
import { codigoRegistroDe, type CatalogosCargo } from '../catalogos.js'
import type { DatosPropuestaCargo, FilaConcursoNormalizada, MotivoPropuestaCargo, ResolucionCargo } from '../actualizadores/tipos.js'

/** Código del cargo de reemplazo de una retención (R-… o …-TTR en conducción; shared/codigoReemplazo). */
export { codigoReemplazo } from '../../shared/codigoReemplazo.js'
import { codigoReemplazo } from '../../shared/codigoReemplazo.js'

/** Datos del puesto anterior de la persona de la baja (dim_puestos, también las bajas semanales). */
export interface PuestoPrevio {
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  hospitalSigla: string | null
}
export interface OcupanteCargo { idSialRol: string; cuil: string | null }

/** Todo lo que la resolución necesita de la BD, ya cargado en memoria por lote. */
export interface ContextoCargoBaja {
  /** codigo_cargo de la actividad más reciente del id_sial_rol (abierta primero). */
  cargoPorActividad: Map<string, string>
  /** codigo_cargo de dim_mapeo_cargo por id_sial_rol. */
  cargoPorMapeo: Map<string, string>
  puestoPorRol: Map<string, PuestoPrevio>
  /** Actividades abiertas (fecha_hasta null) por codigo_cargo. */
  ocupantesPorCargo: Map<string, OcupanteCargo[]>
  /** Fila del padrón (última carga) por id_sial_rol. */
  padronPorRol: Map<string, { situacionRevista: string | null; cuil: string | null }>
  /** Cargos con actividad abierta por cuil. */
  cargosAbiertosPorCuil: Map<string, string[]>
  catalogos: CatalogosCargo
  /** id_sial_rol con la baja confirmada: figuran en Bajas SIAL o en las bajas semanales (dim_puestos.bajas_exist). */
  rolesConBajaConfirmada?: Set<string>
  /**
   * Cargos vacantes sin concurso abierto, por efector|puesto|especialidad (ver claveVacante). Un concurso nuevo sin
   * persona de baja de la guardia (CPH-G) toma uno de estos antes de proponer un cargo nuevo: la norma POU fija
   * cuántos cargos de guardia hay. Cada cargo se usa una sola vez.
   */
  vacantesLibres?: Map<string, string[]>
}
/** Clave de un grupo de cargos vacantes iguales (mismo efector, puesto y especialidad). */
export function claveVacante(efector: string | null | undefined, tipoCargoId: number | null | undefined, especialidadId: number | null | undefined): string {
  return `${String(efector ?? '').toUpperCase()}|${tipoCargoId ?? ''}|${especialidadId ?? ''}`
}

/** Prefijo del código del cargo propuesto, o null si no hay regla para la carrera. */
export function prefijoPropuesta(cr: string, literalPuesto: string | null, especialidad: string | null): string | null {
  const prefijo = prefijoCodigoMsgc({ cr, literalPuesto: literalPuesto ?? '', tieneLineaArbol: false })
  if (prefijo === 'ENF' && cr === '87' && /(^|[^a-z])atp([^a-z]|$)/.test(normClave(especialidad) ?? '')) return 'ENF-ATP'
  return prefijo
}

/** Año desde el que se cargan cargos nuevos desde la subida: lo anterior es historia, no se propone. */
export const ANIO_MINIMO_CARGO_NUEVO = 2026
const anioDe = (ee: string | null | undefined): number | null => {
  const m = /^(\d{4})-/.exec(String(ee ?? '').trim())
  return m ? Number(m[1]) : null
}
const esExpedienteReal = (ee: string | null | undefined): boolean => /\d{3,}/.test(ee ?? '')
/**
 * Por qué un concurso no justifica proponer un cargo nuevo (se descarta solo y no se muestra):
 * suspendido; sin expediente de baja ni de concurso que lo respalde; o de antes de 2026.
 * El año es el del expediente más reciente (concurso o baja/ampliación).
 */
export function motivoDescarteCargoNuevo(fila: FilaConcursoNormalizada): string | null {
  if (fila.estado === 'suspendido') return 'Concurso suspendido en el Excel: no se crea cargo (el cargo de un concurso suspendido queda No vigente)'
  if (!esExpedienteReal(fila.eeBaja) && !esExpedienteReal(fila.eeConcurso)) {
    return 'Sin expediente de baja ni de concurso que lo respalde: no se crea cargo ni se carga el concurso'
  }
  const anios = [anioDe(fila.eeBaja), anioDe(fila.eeConcurso)].filter((a): a is number => a !== null)
  if (anios.length && Math.max(...anios) < ANIO_MINIMO_CARGO_NUEVO) {
    return `Concurso anterior a ${ANIO_MINIMO_CARGO_NUEVO} (expediente de ${Math.max(...anios)}): no se crea cargo ni se carga el concurso`
  }
  return null
}
function proponer(
  fila: FilaConcursoNormalizada,
  ctx: ContextoCargoBaja,
  motivo: MotivoPropuestaCargo,
  detalle: string,
  extra: { codigoCargoBaja?: string | null; ocupante?: string | null } = {},
): ResolucionCargo {
  const previo = fila.idSialRolBaja ? ctx.puestoPorRol.get(fila.idSialRolBaja) : undefined
  // Datos del ocupante anterior cuando se conocen; si no, los de la fila del Excel.
  const cr = previo?.codigoRegistro ?? codigoRegistroDe(fila.origen, fila.escalafon, fila.hoja)
  const literalPuesto = previo?.literalPuesto ?? fila.puestoSolicitado ?? fila.puestoBaja
  // La especialidad del padrón a veces viene vacía: en ese caso vale la del Excel.
  const especialidad = previo?.especialidad || fila.especialidadSolicitada || fila.especialidadBaja
  const tipoPrevio = previo?.literalPuesto ? ctx.catalogos.resolverTipoCargoId(cr, previo.literalPuesto) : null
  const tipoCargoId = tipoPrevio ?? fila.tipoCargoId ?? null
  const especialidadId = tipoPrevio
    ? ctx.catalogos.resolverEspecialidadId(tipoPrevio, especialidad)
    : fila.especialidadId ?? null
  const datos: DatosPropuestaCargo = {
    efector: previo?.hospitalSigla ?? fila.sigla,
    codigoRegistro: cr,
    tipoCargoId,
    especialidadId,
    literalPuesto: literalPuesto ?? null,
    especialidad: especialidad ?? null,
    codigoCargoBaja: extra.codigoCargoBaja ?? null,
    ocupante: extra.ocupante ?? null,
  }
  const prefijo = prefijoPropuesta(cr, literalPuesto ?? null, especialidad ?? null)
  // Suspendido, sin respaldo o anterior a 2026: no se crea cargo ni se carga el concurso.
  const descarte = motivoDescarteCargoNuevo(fila)
  if (descarte) return { tipo: 'propuesta', motivo, prefijo, datos, descartada: true, detalle: descarte }
  if (!prefijo) {
    return { tipo: 'propuesta', motivo: 'sin_regla', detalle: `Sin regla de código de cargo para la carrera ${cr}`, prefijo: null, datos }
  }
  const libres = ctx.vacantesLibres?.get(claveVacante(datos.efector, tipoCargoId, especialidadId)) ?? []
  // Guardia (CPH-G): los cargos los fija la norma POU y no se crean desde la subida (Jorge, 17/12/2026). El concurso
  // va a una vacante libre del mismo hospital, puesto y especialidad; si no hay, no se crea el cargo ni se carga el concurso.
  if (prefijo === 'CPH-G') {
    if (libres.length) {
      return {
        tipo: 'vinculado', codigoCargo: libres.shift()!, fuente: 'vacante',
        ...(motivo === 'sin_cargo' && fila.idSialRolBaja ? { mapearRol: fila.idSialRolBaja } : {}),
      }
    }
    return {
      tipo: 'propuesta', motivo, prefijo, datos, descartada: true,
      detalle: 'Guardia (CPH-G): los cargos de guardia los fija la norma POU y no se crean desde la subida; no hay una vacante libre del mismo puesto y especialidad en el hospital',
    }
  }
  const pista = libres.length ? ` · Hay vacantes libres del mismo puesto: ${libres.slice(0, 5).join(', ')}` : ''
  return { tipo: 'propuesta', motivo, detalle: detalle + pista, prefijo, datos }
}

/**
 * Resuelve el cargo de un concurso nuevo. Orden:
 * 1. Sin persona de la baja (ampliación, sin CARGO BAJA) o sin cargo conocido de esa persona → propuesta
 *    (automática si la baja está confirmada en Bajas SIAL / bajas semanales y hay regla de código).
 * 2. La persona retiene el cargo (padrón: retención de cargo, o el concurso es por retención) → R-<cargo>.
 * 3. El cargo lo ocupa otra persona → propuesta (no se pisa).
 * 4. Si no → el cargo de la persona de la baja.
 */
export function resolverCargoBaja(fila: FilaConcursoNormalizada, ctx: ContextoCargoBaja): ResolucionCargo {
  const rol = normTexto(fila.idSialRolBaja)
  if (!rol || fila.motivoOrigen === 'ampliacion') {
    return proponer(fila, ctx, 'sin_baja', 'Ampliación o concurso sin persona de baja: no hay cargo previo')
  }
  const deActividad = ctx.cargoPorActividad.get(rol)
  const cargo = deActividad ?? ctx.cargoPorMapeo.get(rol) ?? null
  if (!cargo) {
    // Baja confirmada y la persona no tenía cargo: el cargo se crea solo (evita aceptar a mano). Decisión de Jorge 12/2026.
    if (ctx.rolesConBajaConfirmada?.has(rol)) {
      const res = proponer(fila, ctx, 'sin_cargo', `Baja confirmada en SIAL sin cargo previo (${rol}): se crea el cargo automáticamente`)
      return res.tipo === 'propuesta' && res.prefijo && !res.descartada ? { ...res, automatica: true } : res
    }
    return proponer(fila, ctx, 'sin_cargo', `No se encontró el cargo de la persona de la baja (${rol})`)
  }
  const fuente = deActividad ? 'actividad' : 'mapeo'

  const padron = ctx.padronPorRol.get(rol)
  // Toda retención de cargo (situación de revista del padrón o concurso con origen retención) va a su R-.
  // Decisión de Jorge 12/2026: por cada retención de cargo hay un R-, tenga o no otro cargo abierto.
  if (esSituacionRetencion(padron?.situacionRevista) || fila.motivoOrigen === 'retencion') {
    return { tipo: 'retencion', codigoCargo: codigoReemplazo(cargo), cargoRetenido: cargo, fuente }
  }

  const ocupantes = ctx.ocupantesPorCargo.get(cargo) ?? []
  const cuilBaja = padron?.cuil ?? ocupantes.find((o) => o.idSialRol === rol)?.cuil ?? null
  const otro = ocupantes.find((o) => o.idSialRol !== rol && !(cuilBaja && o.cuil === cuilBaja))
  if (otro) {
    return proponer(fila, ctx, 'cargo_ocupado', `El cargo ${cargo} lo ocupa otra persona (${otro.idSialRol})`, { codigoCargoBaja: cargo, ocupante: otro.idSialRol })
  }
  return { tipo: 'vinculado', codigoCargo: cargo, fuente }
}
