import { capitalizar } from '@/shared/lib/utils'
import type { ConcursoDimDetalle } from '../lib/etapa1'

// Campos de la fila hija (dim_concurso_cph / dim_concurso_ceetps) que se muestran en cada etapa.
const CAMPOS: Record<2 | 3 | 4 | 5, { cph: [string, string][]; ceetps: [string, string][] }> = {
  2: {
    cph: [['fechaAutorizacion', 'Fecha de autorización'], ['sorteoJurado', 'Sorteo de jurado'], ['disposicion', 'Disposición de llamado']],
    ceetps: [['fechaAutorizacion', 'Fecha de autorización'], ['dispoLlamado', 'Disposición de llamado']],
  },
  3: {
    cph: [['fechaInscDesde', 'Inscripción desde'], ['fechaInscHasta', 'Inscripción hasta'], ['fechaExamen', 'Examen'], ['fechaOrdenMerito', 'Orden de mérito'], ['qInscriptos', 'Inscriptos']],
    ceetps: [['fechaInscDesde', 'Inscripción desde'], ['fechaInscHasta', 'Inscripción hasta'], ['fechaExamen', 'Examen'], ['fechaOrdenMerito', 'Orden de mérito']],
  },
  4: {
    cph: [['fechaIfacs', 'IFACS'], ['fechaInsal', 'INSAL'], ['ifacs', 'N.º IFACS'], ['insal', 'N.º INSAL']],
    ceetps: [['fechaIfacs', 'IFACS'], ['fechaInsal', 'INSAL']],
  },
  5: {
    cph: [['eeDesignacion', 'Expediente de designación'], ['fechaAptoMedico', 'Apto médico'], ['fechaIte', 'ITE'], ['resolucionDesignacion', 'Resolución'], ['fechaResolucion', 'Fecha de resolución'], ['designadoRefNombre', 'Designado/a'], ['cargoSial', 'Cargo SIAL']],
    ceetps: [['expedienteDesignacion', 'Expediente de designación'], ['dispoDesignacion', 'Disposición de designación'], ['resolucionDesignacion', 'Resolución'], ['codigoSial', 'Código SIAL']],
  },
}

function mostrar(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleDateString('es-AR', { timeZone: 'UTC' })
  return capitalizar(String(v))
}

/** Etapas 2 a 5 en solo lectura: todavía se editan desde la carga semanal / Actualizadores. */
export function EtapasSoloLectura({ concurso, etapa }: { concurso: ConcursoDimDetalle; etapa: 2 | 3 | 4 | 5 }) {
  const hija = (concurso.tipo === 'cph' ? concurso.cph : concurso.ceetps) ?? {}
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">Esta etapa todavía se edita desde la carga semanal / Actualizadores.</p>
      <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {CAMPOS[etapa][concurso.tipo].map(([campo, etiqueta]) => (
          <div key={campo}>
            <dt className="text-xs text-gray-500">{etiqueta}</dt>
            <dd className="text-sm text-gray-900">{mostrar(hija[campo])}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
