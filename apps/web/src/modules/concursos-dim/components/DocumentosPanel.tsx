import { useState } from 'react'
import { exportGestionDocumento } from '@/shared/lib/exportConcursoDocs'
import { mensajeDeError, obtenerDocumentosConcurso } from '../hooks/useConcursoDim'
import type { TipoDim } from '../lib/etapa1'

interface Props {
  tipo: TipoDim
  id: string
  tieneExpediente: boolean
}

/** PDF de validación (siempre) y de autorización (solo con expediente de concurso cargado). */
export function DocumentosPanel({ tipo, id, tieneExpediente }: Props) {
  const [bajando, setBajando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function descargar(doc: 'validacion' | 'autorizacion') {
    setError(null)
    setBajando(doc)
    try {
      const dto = await obtenerDocumentosConcurso(tipo, id)
      exportGestionDocumento(dto, doc, { id, tipo: 'alta_por_baja' })
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo descargar el documento.'))
    } finally {
      setBajando(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-outline" disabled={bajando !== null} onClick={() => descargar('validacion')}>
        {bajando === 'validacion' ? 'Generando…' : 'Validación (PDF)'}
      </button>
      <button className="btn-outline" disabled={bajando !== null || !tieneExpediente} title={tieneExpediente ? '' : 'Cargá el expediente de concurso'} onClick={() => descargar('autorizacion')}>
        {bajando === 'autorizacion' ? 'Generando…' : 'Autorización (PDF)'}
      </button>
      {error && <span className="text-sm text-red-700">{error}</span>}
    </div>
  )
}
