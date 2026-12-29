import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'

// Layout con pestañas para Importación. Las pestañas Padrón Semanal, Bajas
// Consolidadas, Árbol Organigrama y Carga POU se retiraron: Carga Semanal
// procesa esos mismos archivos sobre el esquema dim_*. Se mantiene el layout
// para sumar pestañas futuras; cada una se filtra por su permiso propio.
const TABS = [
  { to: '/carga-semanal',     label: 'Carga Semanal',      icono: '📂', end: false, permiso: { modulo: 'carga_semanal', accion: 'ver' } },
  { to: '/actualizadores',    label: 'Actualizadores',     icono: '🔄', end: false, permiso: { modulo: 'actualizadores', accion: 'ver' } },
  { to: '/consultas',         label: 'Consultas',          icono: '📝', end: false, permiso: { modulo: 'actualizadores', accion: 'ver' } },
]
export function ImportacionLayout() {
  const { user } = useAuth()
  const tabs = TABS.filter((t) => can(user, t.permiso.modulo, t.permiso.accion))

  return (
    <div className="space-y-6">
      <div className="flex gap-1 border-b border-gray-200 flex-wrap">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `flex items-center gap-1.5 px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors ${
                isActive
                  ? 'border-secondary text-secondary'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`
            }
          >
            <span>{t.icono}</span>
            {t.label}
          </NavLink>
        ))}
      </div>

      <Outlet />
    </div>
  )
}
