import { useState } from 'react'
import { ConcursosListaTab } from '@/modules/concursos-cph/components/ConcursosListaTab'
import { DimConcursosCeetpsTab } from '../components/DimConcursosCeetpsTab'
import { useBandejaGestionDim } from '@/modules/cargos/hooks/useBandejaGestionDim'
import type { ConcursoCphFilters } from '@srrhh/types'

// /concursos/ceetps: concursos CEETPS de dim_concurso desde la etapa 2 (ya pasaron la etapa 1), activos.
function useConcursosCeetpsEtapa2(filters: ConcursoCphFilters) {
  return useBandejaGestionDim({ ...filters, tipo: 'ceetps', etapaDesde: 2 })
}

type TabId = 'concursos' | 'dim'

export function ConcursosCeetpsPage() {
  const [tab, setTab] = useState<TabId>('concursos')

  const tabs: { id: TabId; label: string }[] = [
    { id: 'concursos', label: 'Concursos' },
    { id: 'dim',       label: 'Concursos dim' },
  ]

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
          titulo="Concursos CEETPS"
          descripcion="Concursos CEETPS activos desde la etapa 2 (ya completaron la etapa 1)."
          useData={useConcursosCeetpsEtapa2}
          variante="ceetps"
          ocultarEtapa1
          fuente="dim"
          tipoFijo="ceetps"
        />
      )}
      {tab === 'dim' && <DimConcursosCeetpsTab />}
    </div>
  )
}
