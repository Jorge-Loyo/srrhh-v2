import { useState } from 'react'
import { useCadenaRetencion } from '../hooks/useCadenaRetencion'
import { CadenaRetencionTree } from './CadenaRetencionTree'

interface Props {
  codigoCargo: string | null | undefined
}

// Panel autocontenido, colapsado por defecto. Solo aparece si el cargo forma parte
// de una cadena (mismo criterio que la ficha del organigrama), por eso consulta al montar.
export function CadenaRetencionPanel({ codigoCargo }: Props) {
  const [open, setOpen] = useState(false)
  const { data } = useCadenaRetencion(codigoCargo ?? undefined)

  if (!data || data.nodos.length < 2) return null

  return (
    <div className="bg-white rounded-lg shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full bg-navy px-6 py-3 flex items-center justify-between hover:bg-navy/90 transition-colors"
      >
        <h2 className="text-white font-semibold text-sm uppercase tracking-wide">Cadena de retención</h2>
        <span className="text-white/70 text-xs">{open ? '▲ Cerrar' : '▼ Ver'}</span>
      </button>

      {open && (
        <div className="px-6 py-4">
          <CadenaRetencionTree nodos={data.nodos} />
        </div>
      )}
    </div>
  )
}
