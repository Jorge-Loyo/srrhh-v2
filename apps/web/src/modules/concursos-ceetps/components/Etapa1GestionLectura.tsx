import { useMemo } from 'react'
import { Etapa1Form } from '@/modules/concursos-dim/components/Etapa1Form'
import { mensajeDeError, useCatalogosEtapa1, useConcursoDim } from '@/modules/concursos-dim/hooks/useConcursoDim'
import { formInicial } from '@/modules/concursos-dim/lib/etapa1'

// Etapa 1 dentro del módulo Concursos CEETPS: la misma pantalla de Gestión de Cargos › Concurso, en solo lectura
// (la caratulación se edita solo desde Gestión de Cargos). Pedido de Agustín, 2026-12-28.
export function Etapa1GestionLectura({ id }: { id: string }) {
  const concurso = useConcursoDim('ceetps', id)
  const catalogos = useCatalogosEtapa1('ceetps')
  const form = useMemo(() => (concurso.data ? formInicial(concurso.data) : null), [concurso.data])

  if (concurso.isError || catalogos.isError)
    return <p className="text-sm text-red-700">{mensajeDeError(concurso.error ?? catalogos.error, 'No se pudo cargar la etapa 1.')}</p>
  if (!concurso.data || !form || !catalogos.data) return <p className="text-sm text-gray-500">Cargando etapa 1…</p>
  return (
    <div className="space-y-4">
      <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
        La caratulación (etapa 1) se gestiona desde Gestión de Cargos.
      </p>
      <Etapa1Form concurso={concurso.data} catalogos={catalogos.data} form={form} onChange={() => {}} soloLectura tipo="ceetps" puedeEditarIf={false} />
    </div>
  )
}
