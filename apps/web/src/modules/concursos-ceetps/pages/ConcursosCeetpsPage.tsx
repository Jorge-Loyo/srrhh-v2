import { ConcursosListaTab } from '@/modules/concursos-cph/components/ConcursosListaTab'
import { useBandejaGestionDim } from '@/modules/cargos/hooks/useBandejaGestionDim'
import type { ConcursoCphFilters } from '@srrhh/types'

// /concursos/ceetps: concursos CEETPS de dim_concurso desde la etapa 2 (ya pasaron la etapa 1), activos.
function useConcursosCeetpsEtapa2(filters: ConcursoCphFilters) {
  return useBandejaGestionDim({ ...filters, tipo: 'ceetps', etapaDesde: 2 })
}

export function ConcursosCeetpsPage() {
  return (
    <ConcursosListaTab
      titulo="Concursos CEETPS"
      descripcion="Concursos CEETPS activos desde la etapa 2 (ya completaron la etapa 1)."
      useData={useConcursosCeetpsEtapa2}
      variante="ceetps"
      ocultarEtapa1
      fuente="dim"
      tipoFijo="ceetps"
    />
  )
}
