// Menú "Documentos" con los PDF de inicio del concurso (Validación / Autorización). Un solo botón compacto; adentro,
// una fila por documento con sus acciones (descargar PDF y editar), su estado y el motivo si no está disponible.
import { useEffect, useRef, useState } from 'react'

export interface DocumentoMenu {
  id: 'validacion' | 'autorizacion'
  label: string
  descripcion?: string
  disponible: boolean
  motivo?: string
  /** El documento tiene una versión editada guardada. */
  editado?: boolean
  /** Se puede editar (si no, solo se descarga). */
  editable?: boolean
}

interface Props {
  documentos: DocumentoMenu[]
  /** id del documento que se está generando, o null. */
  descargando: string | null
  onDescargar: (id: DocumentoMenu['id']) => void
  onEditar?: (id: DocumentoMenu['id']) => void
  /** Se llama al abrir el menú (p. ej. para saber qué documentos están editados). */
  onAbrir?: () => void
  /** Tamaño del botón: 'sm' en tablas, 'md' en encabezados. */
  tamano?: 'sm' | 'md'
}

const ICONO_PDF = (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
    <path d="M10 13a1 1 0 0 1-.7-.3l-3-3a1 1 0 1 1 1.4-1.4L9 9.6V3a1 1 0 1 1 2 0v6.6l1.3-1.3a1 1 0 1 1 1.4 1.4l-3 3a1 1 0 0 1-.7.3Z" />
    <path d="M4 14a1 1 0 0 1 1 1v1h10v-1a1 1 0 1 1 2 0v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a1 1 0 0 1 1-1Z" />
  </svg>
)
const ICONO_EDITAR = (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
    <path d="M13.6 2.6a2 2 0 0 1 2.8 2.8l-8.5 8.5-3.6.8.8-3.6 8.5-8.5Z" />
    <path d="M3 17h14a1 1 0 1 1 0 2H3a1 1 0 1 1 0-2Z" />
  </svg>
)

export function MenuDocumentos({ documentos, descargando, onDescargar, onEditar, onAbrir, tamano = 'md' }: Props) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const cerrar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', cerrar)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc) }
  }, [abierto])

  const ocupado = descargando !== null
  const editados = documentos.filter((d) => d.editado).length
  const boton =
    tamano === 'sm'
      ? 'gap-1.5 px-2.5 py-1.5 text-xs'
      : 'gap-2 px-3 py-2 text-sm'

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => { if (!abierto) onAbrir?.(); setAbierto((v) => !v) }}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={ocupado}
        className={`inline-flex items-center whitespace-nowrap rounded-lg border border-gray-300 bg-white font-semibold text-gray-700 shadow-sm transition-colors hover:border-gray-400 hover:bg-gray-50 disabled:opacity-50 ${boton}`}
      >
        <span className="rounded bg-red-600 px-1 py-px text-[9px] font-bold leading-tight text-white">PDF</span>
        {ocupado ? 'Generando…' : 'Documentos'}
        {editados > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Hay documentos editados" />}
        <span className={`text-gray-400 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden>▾</span>
      </button>
      {abierto && (
        <div role="menu" className="absolute right-0 z-30 mt-1.5 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
          <p className="border-b border-gray-100 bg-gray-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Documentos de inicio
          </p>
          <ul className="divide-y divide-gray-100">
            {documentos.map((d) => (
              <li key={d.id} className={`flex items-center gap-3 px-3 py-2.5 ${d.disponible ? '' : 'opacity-60'}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-800">{d.label}</span>
                    {d.editado && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800">Editado</span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-gray-500" title={d.disponible ? d.descripcion : d.motivo}>
                    {d.disponible ? d.descripcion : d.motivo}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!d.disponible || ocupado}
                    onClick={() => { setAbierto(false); onDescargar(d.id) }}
                    title={`Descargar ${d.label} en PDF`}
                    aria-label={`Descargar ${d.label} en PDF`}
                    className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {ICONO_PDF}
                    PDF
                  </button>
                  {onEditar && d.editable !== false && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!d.disponible}
                      onClick={() => { setAbierto(false); onEditar(d.id) }}
                      title={`Editar ${d.label}`}
                      aria-label={`Editar ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-secondary hover:bg-secondary/10 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {ICONO_EDITAR}
                      Editar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
