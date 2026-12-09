// Botón desplegable "Descargar PDF" con los documentos de inicio del concurso (Validación / Autorización).
import { useEffect, useRef, useState } from 'react'

export interface OpcionDescarga {
  id: string
  label: string
  disponible: boolean
  motivo?: string
}

interface Props {
  opciones: OpcionDescarga[]
  descargando: string | null
  onElegir: (id: string) => void
}

export function DescargasPdf({ opciones, descargando, onElegir }: Props) {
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
  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={ocupado}
        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap"
      >
        <span className="rounded bg-red-100 px-1 text-[9px] font-bold text-red-600">PDF</span>
        {ocupado ? 'Generando…' : 'Descargar'}
        <span className="text-gray-400" aria-hidden>▾</span>
      </button>
      {abierto && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          {opciones.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitem"
              disabled={!o.disponible}
              title={o.disponible ? undefined : o.motivo}
              onClick={() => { setAbierto(false); onElegir(o.id) }}
              className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-sm text-gray-700 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
