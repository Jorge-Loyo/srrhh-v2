import { useState } from 'react'
import { exportGestionDocumento } from '@/shared/lib/exportConcursoDocs'
import { MenuDocumentos } from '@/modules/cargos/components/MenuDocumentos'
import { borrarDocumentoConcurso, guardarDocumentoConcurso, mensajeDeError, obtenerDocumentosConcurso } from '../hooks/useConcursoDim'
import type { TipoDim } from '../lib/etapa1'
import { EditorDocumentoModal } from './EditorDocumentoModal'
interface Props {
  tipo: TipoDim
  id: string
  tieneExpediente: boolean
}
type Doc = 'validacion' | 'autorizacion'
/** Menú de documentos del concurso: Validación (siempre) y Autorización (con expediente de concurso); los dos se editan. */
export function DocumentosPanel({ tipo, id, tieneExpediente }: Props) {
  const [bajando, setBajando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState<Doc | null>(null)
  const [editados, setEditados] = useState<Record<Doc, boolean>>({ validacion: false, autorizacion: false })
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
  // Al abrir el menú se consulta qué documentos tienen una versión editada guardada.
  function alAbrir() {
    obtenerDocumentosConcurso(tipo, id)
      .then((d) => setEditados({ validacion: !!d.editados?.validacion, autorizacion: !!d.editados?.autorizacion }))
      .catch(() => undefined)
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <MenuDocumentos
        descargando={bajando}
        onDescargar={descargar}
        onEditar={setEditando}
        onAbrir={alAbrir}
        documentos={[
          { id: 'validacion', label: 'Validación', descripcion: 'Solicitud de validación de la vacante', disponible: true, editado: editados.validacion },
          {
            id: 'autorizacion',
            label: 'Autorización',
            descripcion: 'Autorización para la cobertura',
            disponible: tieneExpediente,
            motivo: 'Cargá el expediente de concurso',
            editado: editados.autorizacion,
          },
        ]}
      />
      {error && <span className="text-xs text-red-700">{error}</span>}
      {editando && (
        <EditorDocumentoModal
          documento={editando}
          gestion={gestion}
          cargar={() => obtenerDocumentosConcurso(tipo, id)}
          guardar={async (contenido) => {
            await guardarDocumentoConcurso(tipo, id, editando, contenido)
            setEditados((e) => ({ ...e, [editando]: true }))
          }}
          borrar={async () => {
            await borrarDocumentoConcurso(tipo, id, editando)
            setEditados((e) => ({ ...e, [editando]: false }))
          }}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  )
}
