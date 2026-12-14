// Paneles laterales de detalle (persona y cargo) que se abren desde cualquier pantalla sin navegar: el organigrama,
// sus modales y sus KPIs los usan para mostrar a una persona (CUIL) o un cargo (código de dim_cargos).
import { create } from 'zustand'
import { PanelPersona } from '@/modules/personas/components/PanelPersona'
import { PanelCargoDim } from '@/modules/cargos/components/PanelCargoDim'

interface EstadoPaneles {
  persona: string | null
  cargo: string | null
  abrirPersona: (cuil: string) => void
  abrirCargo: (codigo: string) => void
  cerrarPersona: () => void
  cerrarCargo: () => void
}

export const usePanelesDetalle = create<EstadoPaneles>((set) => ({
  persona: null,
  cargo: null,
  abrirPersona: (cuil) => set({ persona: cuil }),
  abrirCargo: (codigo) => set({ cargo: codigo }),
  cerrarPersona: () => set({ persona: null }),
  cerrarCargo: () => set({ cargo: null }),
}))

/** Montar una vez por pantalla: dibuja el panel que esté abierto. */
export function PanelesDetalle() {
  const { persona, cargo, cerrarPersona, cerrarCargo } = usePanelesDetalle()
  return (
    <>
      {persona && <PanelPersona id={persona} onClose={cerrarPersona} />}
      {cargo && <PanelCargoDim codigo={cargo} onClose={cerrarCargo} />}
    </>
  )
}
