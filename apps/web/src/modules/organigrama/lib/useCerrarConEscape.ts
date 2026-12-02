import { useEffect } from 'react'

/** Cierra un modal con la tecla Escape mientras está abierto. */
export function useCerrarConEscape(abierto: boolean, onClose: () => void) {
  useEffect(() => {
    if (!abierto) return
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [abierto, onClose])
}
