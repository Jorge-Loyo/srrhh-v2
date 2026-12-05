import { capitalizar } from '@/shared/lib/utils'
import { useState } from 'react'
import { ETIQUETA_CAMPO, TEXTO_AUTORIZACION, type EvaluacionEtapa1 } from '../lib/etapa1'

const valor = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : capitalizar(String(v)))

interface Props {
  evaluacion: EvaluacionEtapa1
  guardando: boolean
  error: string | null
  onConfirmar: (motivo: string) => void
  onCancelar: () => void
}

export function ConfirmarCambiosModal({ evaluacion, guardando, error, onConfirmar, onCancelar }: Props) {
  const [motivo, setMotivo] = useState('')
  const bloqueado = evaluacion.bloqueos.length > 0
  const faltaMotivo = evaluacion.requiereMotivoCambioEspecialidad && !motivo.trim()
  const t = evaluacion.transformacion
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onCancelar}>
      <div className="bg-white rounded-lg shadow-xl max-w-xl w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-gray-900">Confirmar etapa 1</h2>

        {bloqueado ? (
          <ul className="list-disc pl-5 text-sm text-red-700 space-y-1">
            {evaluacion.bloqueos.map((b) => <li key={b.codigo}>{b.mensaje}</li>)}
          </ul>
        ) : (
          <>
            {evaluacion.cambios.length > 0 && (
              <ul className="text-sm space-y-1">
                {evaluacion.cambios.map((c) => (
                  <li key={c.campo}><span className="font-semibold">{ETIQUETA_CAMPO[c.campo] ?? c.campo}:</span> {valor(c.de)} → {valor(c.a)}</li>
                ))}
              </ul>
            )}
            {t?.division && (
              <p className="text-sm bg-amber-50 border border-amber-200 rounded p-3">
                El cargo <b>{t.cargoOrigen}</b> pasará a No vigente y se crearán <b>2 cargos {t.division.prefijo}-</b>, con los expedientes de concurso{' '}
                <b>{t.division.expedientes[0]}</b> y <b>{t.division.expedientes[1]}</b>. Los dos concursos comparten sorteo y orden de mérito.
              </p>
            )}
            {t && !t.division && (
              <p className="text-sm bg-amber-50 border border-amber-200 rounded p-3">
                El cargo <b>{t.cargoOrigen}</b> pasará a No vigente y se creará un cargo nuevo con prefijo <b>{t.prefijoNuevo}-</b>
                {t.cambiaTipoConcurso ? '. El concurso cambia de tipo (CPH ↔ CEETPS).' : '.'}
              </p>
            )}
            {evaluacion.requiereMotivoCambioEspecialidad && (
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-gray-700">La especialidad difiere de la del cargo: indicá el motivo *</span>
                <textarea className="w-full border border-gray-300 rounded p-2 text-sm" rows={3} maxLength={2000} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </label>
            )}
            <p className="text-sm text-gray-700">{TEXTO_AUTORIZACION[evaluacion.autorizacion]}</p>
          </>
        )}

        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-outline" onClick={onCancelar} disabled={guardando}>{bloqueado ? 'Cerrar' : 'Cancelar'}</button>
          {!bloqueado && (
            <button className="btn-primary" disabled={guardando || faltaMotivo} onClick={() => onConfirmar(motivo)}>
              {guardando ? 'Guardando…' : evaluacion.autorizacion === 'ninguna' ? 'Guardar' : 'Guardar y solicitar autorización'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
