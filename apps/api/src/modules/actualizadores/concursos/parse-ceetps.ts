// Parseo del Excel "GO CONCURSOS ENF-TEC-SERV": hojas 'ENFERMERIA 2.0', 'TECNICOS 2.0' y
// 'SERVICIOS 2.0'. Fila 1 = grupos, fila 2 = encabezado real. Solo campos de etapa 1.
import { etapaDeSubEstado } from '../../../dominio/concursos/etapa1.core.js'
import { celda, leerHoja } from './hojas.js'
import { normClave, normExpediente, normTexto, parseFecha, tipificadoresFormales } from '../../../dominio/actualizadores/normalizar.js'
import type { EstadoConcursoArchivo, FilaConcursoNormalizada, MotivoOrigen } from '../../../dominio/actualizadores/tipos.js'

export const HOJAS_CEETPS = ['ENFERMERIA 2.0', 'TECNICOS 2.0', 'SERVICIOS 2.0']

/**
 * Mapeo de TIPIFICADOR → motivo_origen. 'Alta x Baja' => baja; 'Ampliacion' => ampliacion.
 * 'No Hallado' y vacío => origen desconocido (no se adivina).
 * 'TIPIFICADOR / OBRA / SERVICIO' solo se guarda como dato informativo.
 */
export const MAPEO_ORIGEN_CEETPS: Array<{ patron: RegExp; motivo: MotivoOrigen }> = [
  { patron: /^alta x baja$/, motivo: 'baja' },
  { patron: /^ampliacion$/, motivo: 'ampliacion' },
]

export function motivoOrigenCeetps(valor: unknown): MotivoOrigen | null {
  const k = normClave(valor)
  if (k === null) return null
  for (const { patron, motivo } of MAPEO_ORIGEN_CEETPS) if (patron.test(k)) return motivo
  return null
}

/** '8 - Finalizado' => finalizado, '2 - Autorizado' => autorizado, 3..7 => activo, 'No Prospera' => null. */
export function estadoCeetps(valor: unknown): { estado: EstadoConcursoArchivo | null; noProspera: boolean; numero: number | null } {
  const k = normClave(valor)
  if (k === null) return { estado: null, noProspera: false, numero: null }
  if (k === 'no prospera') return { estado: null, noProspera: true, numero: null }
  const m = /^(\d+)\s*-/.exec(k)
  if (!m) return { estado: null, noProspera: false, numero: null }
  const n = Number(m[1])
  if (n === 8) return { estado: 'finalizado', noProspera: false, numero: n }
  if (n === 2) return { estado: 'autorizado', noProspera: false, numero: n }
  if (n >= 3 && n <= 7) return { estado: 'activo', noProspera: false, numero: n }
  return { estado: null, noProspera: false, numero: n }
}

export function parsearCeetps(buffer: Buffer): FilaConcursoNormalizada[] {
  const hojas = leerHoja(buffer, HOJAS_CEETPS, 2, [
    ['ESTADO CONCURSO'], ['EXPEDIENTE CONCURSO'], ['EX BAJA/AMPLIACION'], ['CARGO'],
  ])
  const filas: FilaConcursoNormalizada[] = []
  for (const nombre of HOJAS_CEETPS) {
    const hoja = hojas.get(nombre)!
    const c = {
      estado: hoja.col('ESTADO CONCURSO'),
      sigla: hoja.col('SIGLA EFECTOR', 'SIGLA'),
      tipObra: hoja.col('TIPIFICADOR / OBRA / SERVICIO', 'TIPIFICADOR / OBRRA / SERVICIO'),
      tipPestana: hoja.col('TIPIFICADOR PESTAÑA', 'TIPIFICADOR PESTANA'),
      eeConcurso: hoja.col('EXPEDIENTE CONCURSO'),
      tipificador: hoja.col('TIPIFICADOR'),
      puestoSol: hoja.col('PUESTO SOLICITADO'),
      eeBaja: hoja.col('EX BAJA/AMPLIACION'),
      cargo: hoja.col('CARGO'),
      puestoBaja: hoja.col('PUESTO BAJA'),
      espBaja: hoja.col('ESPECIALIDAD BAJA'),
      fechaBaja: hoja.col('FECHA DE BAJA / AMPLIACION'),
    }
    hoja.filas.forEach((f, i) => {
      const { estado, noProspera, numero } = estadoCeetps(celda(f, c.estado))
      const eeConcurso = normExpediente(celda(f, c.eeConcurso))
      const eeBaja = normExpediente(celda(f, c.eeBaja))
      const sigla = normTexto(celda(f, c.sigla))
      // Filas sin estado ni expediente de concurso son solo bajas: no son concursos.
      if (estado === null && !noProspera && !eeConcurso) return
      if (!sigla && !eeConcurso && !eeBaja) return
      const origenCrudo = normTexto(celda(f, c.tipificador))
      const motivoOrigen = motivoOrigenCeetps(origenCrudo)
      const puestoBaja = normTexto(celda(f, c.puestoBaja))
      filas.push({
        origen: 'ceetps',
        hoja: nombre,
        filaOrigen: hoja.primeraFilaDatos + i,
        sigla: sigla ? sigla.toUpperCase() : null,
        motivoOrigen,
        origenCrudo,
        origenDesconocido: motivoOrigen === null,
        eeBaja,
        idSialRolBaja: normTexto(celda(f, c.cargo)),
        eeConcurso,
        eeBajaCompleto: eeBaja ? normTexto(celda(f, c.eeBaja)) : null,
        eeConcursoCompleto: eeConcurso ? normTexto(celda(f, c.eeConcurso)) : null,
        estado,
        sinEstado: estado === null && !noProspera,
        noProspera,
        // El sub-estado de CEETPS no viene en el Excel: se calcula con los datos cargados (subEstadoCeetps.ts).
        subEstado: null,
        fechaBaja: parseFecha(celda(f, c.fechaBaja)),
        escalafon: null,
        puestoSolicitado: normTexto(celda(f, c.puestoSol)) ?? puestoBaja,
        puestoBaja,
        especialidadSolicitada: null,
        especialidadBaja: normTexto(celda(f, c.espBaja)),
        cambioEspecialidad: null,
        codigoSeguimiento: null,
        // Etapa por el número del estado ("6 - tad" = etapa 5), con la regla del wizard; nunca menos de 2 si ya se autorizó.
        etapa: numero !== null && numero >= 2 ? (Math.max(2, etapaDeSubEstado('ceetps', `${numero} -`)) as 2 | 3 | 4 | 5) : estado !== null ? 1 : null,
        tipificadorObraServicio: normTexto(celda(f, c.tipObra)),
        tipificadores: tipificadoresFormales(celda(f, c.tipificador), celda(f, c.tipObra), celda(f, c.tipPestana)),
      })
    })
  }
  return filas
}
