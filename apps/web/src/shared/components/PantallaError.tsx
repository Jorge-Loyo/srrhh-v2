import { useEffect } from 'react'
import { Link, useRouteError } from 'react-router-dom'

/** errorElement del router: reemplaza la pantalla cruda de React Router cuando una vista se rompe. */
export function PantallaError() {
  const error = useRouteError()

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div role="alert" className="bg-white rounded-lg shadow-sm p-8 text-center">
      <h2 className="font-primary text-xl font-bold text-gray-700 mb-2">Algo salió mal</h2>
      <p className="text-sm text-gray-400 mb-4">No pudimos mostrar esta pantalla. Probá de nuevo o volvé al inicio.</p>
      <div className="flex items-center justify-center gap-4">
        <button type="button" onClick={() => window.location.reload()} className="btn-secondary">
          Reintentar
        </button>
        {/* Link y no <a>: recargar la página puede cerrar la sesión. */}
        <Link to="/" className="text-secondary text-sm font-semibold hover:underline">
          Volver al inicio
        </Link>
      </div>
    </div>
  )
}
