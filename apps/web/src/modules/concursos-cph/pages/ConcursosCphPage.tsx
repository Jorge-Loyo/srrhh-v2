import { useState } from 'react'
import { JuradosTab } from '../components/JuradosTab'
import { OrdenesMeritoTab } from '../components/OrdenesMeritoTab'
import { JornadasSorteoTab } from '../components/JornadasSorteoTab'
import { ConcursosListaTab } from '../components/ConcursosListaTab'
import { DimConcursosCphTab } from '../components/DimConcursosCphTab'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'
import type { ConcursoCphFilters } from '@srrhh/types'
import { useBandejaGestionDim } from '@/modules/cargos/hooks/useBandejaGestionDim'

// /concursos/cph: concursos CPH de dim_concurso desde la etapa 2 (ya pasaron la etapa 1), activos.
function useConcursosCphEtapa2(filters: ConcursoCphFilters) {
  return useBandejaGestionDim({ ...filters, tipo: 'cph', etapaDesde: 2 })
}

type TabId = 'concursos' | 'jurados' | 'ordenes' | 'jornadas' | 'dim'

export function ConcursosCphPage() {
  const { user } = useAuth()
  const [tabRaw, setTab] = useState<TabId>('concursos')
  const TAB_SLUG: Record<TabId, string> = {
    concursos: 'concursos',
    jurados: 'jurados',
    ordenes: 'ordenes-merito',
    jornadas: 'jornadas-sorteo',
    dim: 'concursos',
  }
  const todasLasTabs: { id: TabId; label: string }[] = [
    { id: 'concursos', label: 'Concursos' },
    { id: 'jurados', label: 'Jurados' },
    { id: 'ordenes', label: 'Órdenes de mérito' },
    { id: 'jornadas', label: 'Jornada de sorteos' },
    { id: 'dim', label: 'Concursos dim' },
  ]
  const tabsPermitidas = todasLasTabs.filter((t) =>
    t.id === 'dim' || can(user, 'concursos-cph', `tab:${TAB_SLUG[t.id]}`)
  )
  const tabs = tabsPermitidas
  const tab = tabs.some((t) => t.id === tabRaw) ? tabRaw : tabs[0]?.id
  if (!user) return <div className="p-8 text-sm text-gray-400">Cargando...</div>
  if (tabs.length === 0) {
    return <div className="p-8 text-sm text-gray-500">Sin acceso a ninguna pestaña.</div>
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
      {tab === 'jornadas' && <JornadasSorteoTab />}
      {tab === 'dim' && <DimConcursosCphTab />}
    </div>
  )
}
