import { useState } from 'react'
import { JuradosTab } from '../components/JuradosTab'
import { OrdenesMeritoTab } from '../components/OrdenesMeritoTab'
import { ConcursosListaTab } from '../components/ConcursosListaTab'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'
import type { ConcursoCphFilters } from '@srrhh/types'
import { useBandejaGestionDim } from '@/modules/cargos/hooks/useBandejaGestionDim'

// /concursos/cph: concursos CPH de dim_concurso desde la etapa 2 (ya pasaron la etapa 1), activos.
function useConcursosCphEtapa2(filters: ConcursoCphFilters) {
  return useBandejaGestionDim({ ...filters, tipo: 'cph', etapaDesde: 2 })
}

type TabId = 'concursos' | 'jurados' | 'ordenes'

export function ConcursosCphPage() {
  const { user } = useAuth()
  const [tab, setTab] = useState<TabId>('concursos')
  const tabs: { id: TabId; label: string }[] = [
    { id: 'concursos', label: 'Concursos' },
    { id: 'jurados', label: 'Jurados' },
    { id: 'ordenes', label: 'Órdenes de mérito' },
  ]
  if (!user) return <div className="p-8 text-sm text-gray-400">Cargando...</div>
  if (!can(user, 'concursos-cph', 'ver')) {
    return <div className="p-8 text-sm text-gray-500">No tenés permiso para ver esta sección.</div>
  }
  return (
    <div className="space-y-6">
      <div className="flex gap-1 border-b border-gray-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors ${
              tab === t.id
                ? 'border-secondary text-secondary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'concursos' && (
        <ConcursosListaTab
          titulo="Concursos CPH"
          descripcion="Concursos CPH activos desde la etapa 2 (ya completaron la etapa 1)."
          useData={useConcursosCphEtapa2}
          columnaRespaldatoria="concurso"
          ocultarEtapa1
          fuente="dim"
          tipoFijo="cph"
        />
      )}
      {tab === 'jurados' && <JuradosTab />}
      {tab === 'ordenes' && <OrdenesMeritoTab />}
    </div>
  )
}
