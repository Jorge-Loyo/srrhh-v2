import { useState } from 'react'
import { exportGestionDocumento } from '@/shared/lib/exportConcursoDocs'
import { borrarDocumentoConcurso, guardarDocumentoConcurso, mensajeDeError, obtenerDocumentosConcurso } from '../hooks/useConcursoDim'
import type { TipoDim } from '../lib/etapa1'
import { EditorDocumentoModal } from './EditorDocumentoModal'
interface Props {
  tipo: TipoDim
  id: string
  tieneExpediente: boolean
}
type Doc = 'validacion' | 'autorizacion'
/** PDF de validación (siempre) y de autorización (solo con expediente de concurso cargado); los dos se pueden editar. */
export function DocumentosPanel({ tipo, id, tieneExpediente }: Props) {
  const [bajando, setBajando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState<Doc | null>(null)
  const gestion = { id, tipo: 'alta_por_baja' as const }
  async function descargar(doc: Doc) {
    setError(null)
    setBajando(doc)
    try {
      const dto = await obtenerDocumentosConcurso(tipo, id)
      exportGestionDocumento(dto, doc, gestion)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo descargar el documento.'))
    } finally {
      setBajando(null)
    }
  }
  const sinExpediente = tieneExpediente ? '' : 'Cargá el expediente de concurso'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-outline" disabled={bajando !== null} onClick={() => descargar('validacion')}>
        {bajando === 'validacion' ? 'Generando…' : 'Validación (PDF)'}
      </button>
      <button className="btn-outline" disabled={bajando !== null} onClick={() => setEditando('validacion')} title="Editar y guardar el documento de validación">
        Editar validación
      </button>
      <button className="btn-outline" disabled={bajando !== null || !tieneExpediente} title={sinExpediente} onClick={() => descargar('autorizacion')}>
        {bajando === 'autorizacion' ? 'Generando…' : 'Autorización (PDF)'}
      </button>
      <button className="btn-outline" disabled={bajando !== null || !tieneExpediente} title={sinExpediente || 'Editar y guardar el documento de autorización'} onClick={() => setEditando('autorizacion')}>
        Editar autorización
      </button>
      {error && <span className="text-sm text-red-700">{error}</span>}
      {editando && (
        <EditorDocumentoModal
          documento={editando}
          gestion={gestion}
          cargar={() => obtenerDocumentosConcurso(tipo, id)}
          guardar={(contenido) => guardarDocumentoConcurso(tipo, id, editando, contenido)}
          borrar={() => borrarDocumentoConcurso(tipo, id, editando)}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  )
}
