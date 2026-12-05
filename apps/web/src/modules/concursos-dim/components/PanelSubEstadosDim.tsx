// Columna derecha del wizard dim: línea de tiempo de sub-estados (mismo aspecto que el wizard legacy).
// Verde = completado, amarillo = paso actual. Los sub-estados son los que calcula el backend
// (dim-concursosCph.calc.ts / dim-concursosCeetps.calc.ts).
import type { TipoDim } from '../lib/etapa1'

export const SUB_ESTADOS_DIM: Record<TipoDim, { key: string; label: string }[]> = {
  cph: [
    { key: 'vacante', label: 'Vacante' },
    { key: 'a-caratulado', label: 'A — Caratulado' },
    { key: 'a-autzn', label: 'A — Autorización' },
    { key: 'b-sorteo jur', label: 'B — Sorteo de jurado' },
    { key: 'c-dispo de llamado', label: 'C — Dispo de llamado' },
    { key: 'c2-inscripcion ex', label: 'C — Inscripción de exámenes' },
    { key: 'd-examen publicado', label: 'D — Publicación examen' },
    { key: 'e-orden de merito', label: 'E — Orden de mérito' },
    { key: 'f-ifacs', label: 'F — IFACS' },
    { key: 'g-insal', label: 'G — INSAL' },
    { key: 'h-tad', label: 'H — TAD' },
    { key: 'i-carga docu', label: 'I — Carga documentación' },
    { key: 'j-apto med', label: 'J — Apto médico' },
    { key: 'k-ite', label: 'K — ITE' },
    { key: 'l-pycto de reso', label: 'L — Proyecto resolución' },
    { key: 'm-reso a la firma', label: 'M — Reso a la firma' },
    { key: 'n-designado', label: 'N — Designado' },
    { key: 'o-alta sial', label: 'O — Alta SIAL' },
  ],
  ceetps: [
    { key: 'vacante', label: 'Vacante' },
    { key: 'a-caratulado', label: 'A — Caratulado' },
    { key: 'a-autzn', label: 'A — Autorización' },
    { key: 'b-dispo llamado', label: 'B — Dispo de llamado' },
    { key: 'b2-inscripcion ex', label: 'B — Inscripción de exámenes' },
    { key: 'c-examen publicado', label: 'C — Publicación examen' },
    { key: 'd-orden de merito', label: 'D — Orden de mérito' },
    { key: 'e-ifacs', label: 'E — IFACS' },
    { key: 'f-insal', label: 'F — INSAL' },
    { key: 'g-expediente desig', label: 'G — Expediente designación' },
    { key: 'h-dispo designacion', label: 'H — Dispo designación' },
    { key: 'i-designado', label: 'I — Designado' },
    { key: 'j-alta sial', label: 'J — Alta SIAL' },
  ],
}

export function subEstadoDe(hija: Record<string, unknown> | null): string | null {
  const s = hija?.['subEstado']
  return typeof s === 'string' && s ? s.toLowerCase() : null
}

export function etiquetaSubEstado(tipo: TipoDim, subEstado: string | null): string | null {
  if (!subEstado) return null
  if (subEstado === 'k-desierto') return 'Desierto'
  return SUB_ESTADOS_DIM[tipo].find((s) => s.key === subEstado)?.label ?? subEstado
}

interface Props {
  tipo: TipoDim
  subEstado: string | null
  pendienteAutorizacion: boolean
}

export function PanelSubEstadosDim({ tipo, subEstado, pendienteAutorizacion }: Props) {
  const lista = SUB_ESTADOS_DIM[tipo]
  const currentIdx = Math.max(0, lista.findIndex((s) => s.key === subEstado))
  return (
    <div className="w-52 shrink-0 sticky top-[var(--header-offset,160px)]">
      <div className="bg-white rounded-lg shadow-sm p-4">
        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-3">Sub-estado actual</p>
        {pendienteAutorizacion && (
          <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2">
            <span className="text-amber-500 text-sm">⏳</span>
            <div>
              <p className="text-[10px] font-bold text-amber-700 leading-tight">Autorización pendiente</p>
              <p className="text-[10px] text-amber-600 leading-tight">Esperando la aprobación para continuar</p>
            </div>
          </div>
        )}
        {subEstado === 'k-desierto' && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10px] font-bold text-red-700">Concurso desierto</p>
        )}
        <div className="space-y-1.5">
          {lista.map((s, idx) => {
            const isCurrent = idx === currentIdx
            const isPast = idx < currentIdx
            return (
              <div key={s.key} className="flex items-center gap-2">
                <div className="flex flex-col items-center self-stretch">
                  <span
                    className={[
                      'w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5',
                      isCurrent && pendienteAutorizacion
                        ? 'bg-amber-400 ring-2 ring-amber-200 animate-pulse'
                        : isCurrent
                          ? 'bg-amber-400 ring-2 ring-amber-200'
                          : isPast
                            ? 'bg-green-400'
                            : 'bg-gray-200',
                    ].join(' ')}
                  />
                  {idx < lista.length - 1 && <span className={`w-px flex-1 mt-0.5 ${isPast ? 'bg-green-300' : 'bg-gray-200'}`} />}
                </div>
                <span
                  className={[
                    'text-xs pb-1.5 leading-tight',
                    isCurrent ? 'font-bold text-amber-700' : isPast ? 'text-gray-500' : 'text-gray-300',
                  ].join(' ')}
                >
                  {s.label}
                  {isCurrent && pendienteAutorizacion && <span className="ml-1 text-[10px] text-amber-500">⏳</span>}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
