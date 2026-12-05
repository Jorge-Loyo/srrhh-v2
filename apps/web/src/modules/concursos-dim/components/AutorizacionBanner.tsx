import { capitalizar } from '@/shared/lib/utils'
import { useState } from 'react'
import { useAprobarAutorizacion, useRechazarAutorizacion } from '@/modules/autorizaciones/hooks/useAutorizaciones'
import { mensajeDeError } from '../hooks/useConcursoDim'
import { ETIQUETA_CAMPO, type ConcursoDimDetalle } from '../lib/etapa1'

interface Props {
  concurso: ConcursoDimDetalle
  puedeResolverSgrasv: boolean
  puedeResolverDirector: boolean
  onResuelta: () => void
}

const NOMBRE_PASO = { sgrasv: 'SGRASV', director: 'el Director' } as const

export function AutorizacionBanner({ concurso, puedeResolverSgrasv, puedeResolverDirector, onResuelta }: Props) {
  const aprobar = useAprobarAutorizacion()
  const rechazar = useRechazarAutorizacion()
  const [rechazando, setRechazando] = useState(false)
  const [obs, setObs] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { pendiente, ultimaRechazada } = concurso.autorizacion

  async function resolver(accion: 'aprobar' | 'rechazar') {
    if (!pendiente) return
    setError(null)
    try {
      if (accion === 'aprobar') await aprobar.mutateAsync({ id: pendiente.id })
      else await rechazar.mutateAsync({ id: pendiente.id, observaciones: obs.trim() })
      setRechazando(false)
      setObs('')
      onResuelta()
    } catch (e) {
      setError(mensajeDeError(e))
    }
  }

  if (!pendiente && ultimaRechazada) {
    return (
      <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        <b>Autorización rechazada</b>{ultimaRechazada.resueltaPor ? ` por ${ultimaRechazada.resueltaPor}` : ''}: {ultimaRechazada.observaciones ?? 'sin observación'}
      </div>
    )
  }
  if (!pendiente) return null
  const puede = pendiente.paso === 'director' ? puedeResolverDirector : puedeResolverSgrasv
  return (
    <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 space-y-2">
      <p>
        <b>Autorización pendiente de {NOMBRE_PASO[pendiente.paso]}</b>
        {pendiente.solicitadaPor ? `, pedida por ${pendiente.solicitadaPor}` : ''}.
      </p>
      {pendiente.cambios.length > 0 && (
        <ul className="list-disc pl-5">
          {pendiente.cambios.map((c) => (
            <li key={c.campo}>{ETIQUETA_CAMPO[c.campo] ?? c.campo}: {capitalizar(String(c.de ?? '—'))} → {capitalizar(String(c.a ?? '—'))}</li>
          ))}
        </ul>
      )}
      {puede && !rechazando && (
        <div className="flex gap-2">
          <button className="btn-primary" disabled={aprobar.isPending} onClick={() => resolver('aprobar')}>Aprobar</button>
          <button className="btn-outline" onClick={() => setRechazando(true)}>Rechazar</button>
        </div>
      )}
      {puede && rechazando && (
        <div className="space-y-2">
          <textarea className="w-full border border-gray-300 rounded p-2" rows={2} placeholder="Motivo del rechazo (obligatorio)" value={obs} onChange={(e) => setObs(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn-danger" disabled={!obs.trim() || rechazar.isPending} onClick={() => resolver('rechazar')}>Confirmar rechazo</button>
            <button className="btn-outline" onClick={() => setRechazando(false)}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <p className="text-red-700">{error}</p>}
    </div>
  )
}
