import { ConcursosListaTab } from '@/modules/concursos-cph/components/ConcursosListaTab'
import { useBandejaGestionDim } from '../hooks/useBandejaGestionDim'

export function BandejaConcursosPage() {
  return (
    <ConcursosListaTab
      titulo="Gestión de Concursos"
      descripcion="Bandeja de todos los concursos (CPH y CEETPS) desde el esquema dim_*."
      useData={useBandejaGestionDim}
      fuente="dim"
      columnaRespaldatoria="concurso"
    />
  )
}
