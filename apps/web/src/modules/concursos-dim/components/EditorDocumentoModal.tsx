// Editor de los PDF de validación / autorización. El documento se genera primero con los datos del concurso;
// el usuario puede corregir textos y campos, guardar la versión editada (queda para todos) o volver a la generada.
import { useEffect, useState } from 'react'
import { exportSeccionDocumento, seccionGeneradaGestion } from '@/shared/lib/exportConcursoDocs'
import type { CampoDocumento, GestionDocumentosDto, GestionRef, SeccionDocumento } from '@/modules/cargos/lib/gestionesConcurso'
import { mensajeDeError } from '../hooks/useConcursoDim'

type Documento = 'validacion' | 'autorizacion'

interface Props {
  documento: Documento
  gestion: GestionRef
  cargar: () => Promise<GestionDocumentosDto>
  guardar: (contenido: SeccionDocumento) => Promise<void>
  borrar: () => Promise<void>
  onCerrar: () => void
}

const TITULO: Record<Documento, string> = { validacion: 'Validación', autorizacion: 'Autorización' }

function TablaCampos({
  titulo,
  color,
  campos,
  onChange,
}: {
  titulo: string
  color: string
  campos: CampoDocumento[]
  onChange: (c: CampoDocumento[]) => void
}) {
  const set = (i: number, j: 0 | 1, valor: string) =>
    onChange(campos.map((c, k) => (k === i ? ((j === 0 ? [valor, c[1]] : [c[0], valor]) as CampoDocumento) : c)))
  return (
    <div className="rounded-lg border border-gray-200">
      <div className={`rounded-t-lg px-3 py-1.5 text-center text-xs font-bold text-white ${color}`}>{titulo}</div>
      <div className="divide-y divide-gray-100">
        {campos.map(([l, val], i) => (
          <div key={i} className="flex items-center gap-2 px-2 py-1">
            <input className="input w-44 shrink-0 py-1 text-xs font-semibold" value={l} onChange={(e) => set(i, 0, e.target.value)} aria-label="Campo" />
            <input className="input flex-1 py-1 text-xs" value={val} onChange={(e) => set(i, 1, e.target.value)} aria-label={`Valor de ${l}`} />
            <button
              type="button"
              className="px-1 text-gray-400 hover:text-red-600"
              title="Quitar campo"
              onClick={() => onChange(campos.filter((_, k) => k !== i))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="w-full px-3 py-1.5 text-left text-xs font-semibold text-primary-dark hover:bg-gray-50" onClick={() => onChange([...campos, ['', '']])}>
        + Agregar campo
      </button>
    </div>
  )
}

export function EditorDocumentoModal({ documento, gestion, cargar, guardar, borrar, onCerrar }: Props) {
  const [dto, setDto] = useState<GestionDocumentosDto | null>(null)
  const [seccion, setSeccion] = useState<SeccionDocumento | null>(null)
  const [editado, setEditado] = useState(false)
  const [ocupado, setOcupado] = useState<'' | 'guardar' | 'borrar'>('')
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let vivo = true
    cargar()
      .then((d) => {
        if (!vivo) return
        const e = d.editados?.[documento]?.contenido ?? null
        setDto(d)
        setEditado(!!e)
        setSeccion(e ?? seccionGeneradaGestion(d, documento, gestion))
      })
      .catch((e) => vivo && setError(mensajeDeError(e, 'No se pudo cargar el documento.')))
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documento, gestion.id])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onCerrar])

  const cambiar = (p: Partial<SeccionDocumento>) => {
    setAviso('')
    setSeccion((s) => (s ? { ...s, ...p } : s))
  }

  async function onGuardar() {
    if (!seccion) return
    setError('')
    setOcupado('guardar')
    try {
      const limpio: SeccionDocumento = {
        ...seccion,
        campos: seccion.campos.filter(([l, val]) => l.trim() || val.trim()),
        ...(seccion.camposVerde ? { camposVerde: seccion.camposVerde.filter(([l, val]) => l.trim() || val.trim()) } : {}),
      }
      await guardar(limpio)
      setSeccion(limpio)
      setEditado(true)
      setAviso('Documento guardado. Las próximas descargas usan esta versión.')
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar el documento.'))
    } finally {
      setOcupado('')
    }
  }

  async function onRestablecer() {
    if (!dto) return
    setError('')
    setOcupado('borrar')
    try {
      if (editado) await borrar()
      setEditado(false)
      setSeccion(seccionGeneradaGestion({ ...dto, editados: { validacion: null, autorizacion: null } }, documento, gestion))
      setAviso('Se volvió al documento generado con los datos del concurso.')
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo restablecer el documento.'))
    } finally {
      setOcupado('')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Editar ${TITULO[documento]}`}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div>
            <h2 className="font-primary text-lg font-bold text-gray-900">Editar {TITULO[documento]}</h2>
            <p className="text-xs text-gray-500">
              {editado ? 'Versión editada guardada.' : 'Generado con los datos del concurso (sin editar).'}
              {dto?.codigoCargo ? ` · ${dto.codigoCargo}` : ''}
            </p>
          </div>
          <button className="text-xl leading-none text-gray-400 hover:text-gray-600" onClick={onCerrar} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!seccion && !error && <p className="text-sm text-gray-500">Cargando…</p>}
          {seccion && (
            <>
              <div>
                <label className="label">Texto inicial</label>
                <textarea className="input min-h-[2.5rem] text-sm" rows={2} value={seccion.intro} onChange={(e) => cambiar({ intro: e.target.value })} />
              </div>
              <div>
                <label className="label">Título del cuadro</label>
                <input className="input text-sm" value={seccion.boxTitulo} onChange={(e) => cambiar({ boxTitulo: e.target.value })} />
              </div>
              <TablaCampos titulo={seccion.boxTitulo || 'Cuadro'} color="bg-[#CC0000]" campos={seccion.campos} onChange={(campos) => cambiar({ campos })} />
              <div>
                <label className="label">Texto de cierre</label>
                <textarea className="input text-sm" rows={4} value={seccion.cierre} onChange={(e) => cambiar({ cierre: e.target.value })} />
                <p className="mt-1 text-[11px] text-gray-500">Una línea en blanco separa párrafos.</p>
              </div>
              {seccion.camposVerde && (
                <TablaCampos titulo="AUTORIZACIÓN" color="bg-[#38761D]" campos={seccion.camposVerde} onChange={(camposVerde) => cambiar({ camposVerde })} />
              )}
              {seccion.pie !== undefined && (
                <div>
                  <label className="label">Texto al pie</label>
                  <textarea className="input text-sm" rows={3} value={seccion.pie} onChange={(e) => cambiar({ pie: e.target.value })} />
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 px-5 py-3">
          <div className="min-h-[1.25rem] text-sm">
            {error && <span className="text-red-700">{error}</span>}
            {!error && aviso && <span className="text-green-700">{aviso}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" disabled={!dto || ocupado !== ''} onClick={onRestablecer} title="Descarta la edición y vuelve al documento generado">
              {ocupado === 'borrar' ? 'Restableciendo…' : 'Volver al generado'}
            </button>
            <button className="btn-outline" disabled={!seccion || !dto} onClick={() => seccion && dto && exportSeccionDocumento(seccion, documento, dto)}>
              Descargar PDF
            </button>
            <button className="btn-primary" disabled={!seccion || ocupado !== ''} onClick={onGuardar}>
              {ocupado === 'guardar' ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
