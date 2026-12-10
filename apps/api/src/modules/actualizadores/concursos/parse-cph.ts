// Parseo del Excel "Seguimiento Concursos CPH": solo la hoja 'Base de Concursos',
// encabezado en la fila 1. Se leen solo campos de etapa 1 (decisión F).
import { dimEtapaDeSubEstado } from '../../dim-concursos-cph/dim-concursosCph.calc.js'
import { celda, leerHoja } from './hojas.js'
import { normClave, normExpediente, normTexto, parseBool, parseFecha, tipificadoresFormales } from './normalizar.js'
import type { EstadoConcursoArchivo, FilaConcursoNormalizada, MotivoOrigen } from './tipos.js'

export const HOJA_CPH = 'Base de Concursos'

/**
 * Mapeo de TIPIFICADOR 1 (ORIGEN) → motivo_origen. 'Bajas 20xx' => baja (por patrón).
 * Elección del coder (a confirmar con negocio): ampliación de dotación => 'ampliacion';
 * cargos que se retienen/regularizan (CARGO POU, Art. 48, Bajada Odoo) => 'retencion'.
 */
export const MAPEO_ORIGEN_CPH: Array<{ patron: RegExp; motivo: MotivoOrigen }> = [
  { patron: /^bajas?\s*\d{4}$/, motivo: 'baja' },
  { patron: /^ampliacion\s*\d{4}$/, motivo: 'ampliacion' },
  { patron: /^obras?\s*\d{4}$/, motivo: 'ampliacion' },
  { patron: /^cobertura dotacion\s*\d{4}$/, motivo: 'ampliacion' },
]

/**
 * Valores del TIPIFICADOR 1 que son solo etiquetas (decisión de Jorge, 2026-12-04): no definen el motivo.
 * El motivo sale de lo que declara el concurso: con baja declarada => baja; sin baja => ampliación.
 * En un concurso existente no se cambia el motivo (motivoInferido).
 */
const ORIGENES_SOLO_ETIQUETA = [/^cargo pou$/, /^art\.?\s*48\s*\d{4}$/, /^bajada odoo$/]
export function esOrigenSoloEtiqueta(valor: unknown): boolean {
  const k = normClave(valor)
  return k !== null && ORIGENES_SOLO_ETIQUETA.some((r) => r.test(k))
}

/** id_sial_rol de SIAL ("001279392-5"). */
const ROL_SIAL = /^\d{6,}-\d+$/

export function motivoOrigenCph(valor: unknown): MotivoOrigen | null {
  const k = normClave(valor)
  if (k === null) return null
  for (const { patron, motivo } of MAPEO_ORIGEN_CPH) if (patron.test(k)) return motivo
  return null
}

export function estadoCph(valor: unknown): EstadoConcursoArchivo | null {
  switch (normClave(valor)) {
    case 'activo': return 'activo'
    case 'suspendido': return 'suspendido'
    case 'no iniciado':
    case 'vacante': return 'no_iniciado'
    case 'finalizado': return 'finalizado'
    default: return null
  }
}

const SUBESTADOS_ETAPA_1 = new Set(['vacante', 'no iniciado', 'a-caratulado'])
const SUBESTADOS_ETAPA_2 = new Set([
  'a-autzn', 'b-sorteo jur', 'c-dispo de llamado', 'c2-inscripcion ex', 'd-examen publicado',
  'e-orden de merito', 'f-ifacs', 'g-insal', 'h-tad', 'i-carga docu', 'j-apto med', 'k-ite',
  'l-pycto de reso', 'm-reso a la firma', 'n-designado', 'o-alta sial',
])

/**
 * Etapa (1 a 5) según SUB ESTADO, con la misma regla que el wizard (dimEtapaDeSubEstado); si el
 * sub-estado no alcanza (p-suspendido, vacío), ETAPA TABLERO. 'q-desierto' vuelve a etapa 1.
 */
export function etapaCph(subEstado: unknown, etapaTablero: unknown): 1 | 2 | 3 | 4 | 5 | null {
  const s = normClave(subEstado)
  if (s !== null) {
    if (SUBESTADOS_ETAPA_1.has(s) || s === 'q-desierto') return 1
    const e = dimEtapaDeSubEstado(s)
    if (e > 1) return e
    if (SUBESTADOS_ETAPA_2.has(s)) return 2
  }
  const t = normClave(etapaTablero)
  if (t === null) return null
  return t === 'valid. vacan' ? 1 : 2
}

const RE_CODIGO_SEGUIMIENTO = /^CPH-[GP]-\d+$/i

function codigoSeguimiento(...valores: unknown[]): string | null {
  for (const v of valores) {
    const s = normTexto(v)
    if (s && RE_CODIGO_SEGUIMIENTO.test(s)) return s.toUpperCase()
  }
  return null
}

export function parsearCph(buffer: Buffer): FilaConcursoNormalizada[] {
  const hoja = leerHoja(buffer, [HOJA_CPH], 1, [['SIGLA'], ['TIPIFICADOR 1 (ORIGEN)'], ['ESTADO'], ['EE CONCURSO']]).get(HOJA_CPH)!
  const c = {
    sigla: hoja.col('SIGLA'),
    origen: hoja.col('TIPIFICADOR 1 (ORIGEN)'),
    tip2: hoja.col('TIPIFICADOR 2'),
    tip3: hoja.col('TIPIFICADOR 3'),
    tipAgrupado: hoja.col('TIPIFICADOR AGRUPADO'),
    estado: hoja.col('ESTADO'),
    subEstado: hoja.col('SUB ESTADO'),
    cambioEsp: hoja.col('CAMBIO ESPECIALIDAD'),
    cargoBaja: hoja.col('CARGO BAJA'),
    eeBaja: hoja.col('EE BAJA/ AMPLIACION', 'EE BAJA/AMPLIACION'),
    fechaBaja: hoja.col('FECHA BAJA'),
    esc1: hoja.col('ESCALAFON - 1'),
    puesto1: hoja.col('PUESTO- 1', 'PUESTO - 1'),
    espBaja: hoja.col('ESPECIALIDAD BAJA'),
    eeConcurso: hoja.col('EE CONCURSO'),
    esc2: hoja.col('ESCALAFON - 2'),
    puesto2: hoja.col('PUESTO- 2', 'PUESTO - 2'),
    espSol: hoja.col('ESPECIALIDAD SOLICITADA -2', 'ESPECIALIDAD SOLICITADA - 2'),
    idCargo: hoja.col('ID CARGO'),
    cargos20: hoja.col('CARGOS 2.0'),
    etapaTablero: hoja.col('ETAPA TABLERO'),
  }
  const filas: FilaConcursoNormalizada[] = []
  hoja.filas.forEach((f, i) => {
    const eeConcurso = normExpediente(celda(f, c.eeConcurso))
    const eeBaja = normExpediente(celda(f, c.eeBaja))
    const sigla = normTexto(celda(f, c.sigla))
    const estado = estadoCph(celda(f, c.estado))
    // Fila vacía, o sin estado ni expediente de concurso: no es un concurso.
    if (!sigla && !eeConcurso && !eeBaja) return
    if (estado === null && !eeConcurso) return
    const origenCrudo = normTexto(celda(f, c.origen))
    const soloEtiqueta = esOrigenSoloEtiqueta(origenCrudo)
    const declaraBaja = /\d{3,}/.test(eeBaja ?? '') || !!normTexto(celda(f, c.cargoBaja))
    // Con un rol en CARGO BAJA la fila es una baja aunque el ORIGEN diga Ampliación / Obra / Cobertura (decisión de
    // Jorge, 10/12/2026): el tipificador queda como etiqueta. El EE solo no alcanza (la columna es EE BAJA/ AMPLIACION).
    const declaraRolBaja = ROL_SIAL.test(normTexto(celda(f, c.cargoBaja)) ?? '')
    const motivoPorOrigen = motivoOrigenCph(origenCrudo)
    const bajaSobreAmpliacion = declaraRolBaja && motivoPorOrigen === 'ampliacion'
    const motivoOrigen = soloEtiqueta ? (declaraBaja ? 'baja' : 'ampliacion') : bajaSobreAmpliacion ? 'baja' : motivoPorOrigen
    const subEstado = normClave(celda(f, c.subEstado))
    // q-desierto: el concurso vuelve a no iniciado en la etapa 1 (decisión de Jorge), aunque el ESTADO diga suspendido.
    const estadoFinal = subEstado === 'q-desierto' ? 'no_iniciado' : estado
    filas.push({
      origen: 'cph',
      hoja: HOJA_CPH,
      filaOrigen: hoja.primeraFilaDatos + i,
      sigla: sigla ? sigla.toUpperCase() : null,
      motivoOrigen,
      origenCrudo,
      origenDesconocido: motivoOrigen === null,
      // Motivo deducido (no dicho por el ORIGEN): en un concurso existente no se cambia.
      motivoInferido: soloEtiqueta || bajaSobreAmpliacion,
      eeBaja,
      idSialRolBaja: normTexto(celda(f, c.cargoBaja)),
      eeConcurso,
      eeBajaCompleto: eeBaja ? normTexto(celda(f, c.eeBaja)) : null,
      eeConcursoCompleto: eeConcurso ? normTexto(celda(f, c.eeConcurso)) : null,
      estado: estadoFinal,
      sinEstado: estado === null,
      noProspera: false,
      subEstado,
      fechaBaja: parseFecha(celda(f, c.fechaBaja)),
      escalafon: normTexto(celda(f, c.esc2)) ?? normTexto(celda(f, c.esc1)),
      puestoSolicitado: normTexto(celda(f, c.puesto2)),
      puestoBaja: normTexto(celda(f, c.puesto1)),
      especialidadSolicitada: normTexto(celda(f, c.espSol)),
      especialidadBaja: normTexto(celda(f, c.espBaja)),
      cambioEspecialidad: parseBool(celda(f, c.cambioEsp)),
      codigoSeguimiento: codigoSeguimiento(celda(f, c.idCargo), celda(f, c.cargos20)),
      etapa: etapaCph(subEstado, celda(f, c.etapaTablero)),
      tipificadorObraServicio: null,
      tipificadores: tipificadoresFormales(celda(f, c.origen), celda(f, c.tip2), celda(f, c.tip3), celda(f, c.tipAgrupado)),
    })
  })
  return filas
}
