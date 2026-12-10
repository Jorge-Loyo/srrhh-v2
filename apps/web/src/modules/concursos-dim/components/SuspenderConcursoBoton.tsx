// Botón "Suspender concurso": el concurso deja de ser válido, se finaliza y su cargo pasa a No vigente.
// Si el cargo tiene ocupante, el cargo no se toca (un cargo ocupado no está en concurso).
import { useState } from 'react'
import { mensajeDeError, useSuspenderConcurso, type ResultadoSuspension } from '../hooks/useConcursoDim'
import type { TipoDim } from '../lib/etapa1'

interface Props {
  tipo: TipoDim
  id: string
  codigoCargo: string | null
  cargoOcupado: boolean
  onHecho: (r: ResultadoSuspension) => void
}

export function SuspenderConcursoBoton({ tipo, id, codigoCargo, cargoOcupado, onHecho }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const suspender = useSuspenderConcurso(tipo, id)

  async function confirmar() {
    setError('')
    try {
      const r = await suspender.mutateAsync(motivo.trim())
      setAbierto(false)
      setMotivo('')
      onHecho(r)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo suspender el concurso.'))
    }
  }

  return (
    <>
      <button type="button" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-danger transition-colors hover:border-red-300 hover:bg-red-50" onClick={() => setAbierto(true)}>
        <span aria-hidden>⏸</span>
        Suspender concurso
      </button>
      {abierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !suspender.isPending && setAbierto(false)}>
          <div role="dialog" aria-modal="true" aria-label="Suspender concurso" className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-primary text-lg font-bold text-gray-900">Suspender concurso</h2>
            <div className="space-y-1 text-sm text-gray-700">
              <p>El concurso deja de ser válido y queda <strong>Finalizado</strong>.</p>
              {codigoCargo && (cargoOcupado ? (
                <p>El cargo <strong>{codigoCargo}</strong> tiene ocupante, así que no se modifica.</p>
              ) : (
                <p>El cargo <strong>{codigoCargo}</strong> pasa a <strong>No vigente</strong>.</p>
              ))}
              <p className="text-gray-500">No se puede deshacer desde la pantalla.</p>
            </div>
            <div>
              <label className="label" htmlFor="motivo-suspension">Motivo *</label>
              <textarea id="motivo-suspension" className="input text-sm" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </div>
            {error && <p className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn-outline" disabled={suspender.isPending} onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn-primary bg-danger hover:bg-red-700 text-white" disabled={motivo.trim().length < 3 || suspender.isPending} onClick={confirmar}>
                {suspender.isPending ? 'Suspendiendo…' : 'Suspender'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
