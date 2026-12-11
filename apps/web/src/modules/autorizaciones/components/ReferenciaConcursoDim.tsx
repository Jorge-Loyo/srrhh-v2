// Detalle de una autorización sobre un concurso dim_* (referenciaTipo = 'dim_concurso'): muestra los cambios
// pedidos en la etapa 1 (payload.cambios: campo, antes → después) con los nombres del catálogo.
import { rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { Link } from 'react-router-dom'
import { capitalizar } from '@/shared/lib/utils'
import { useCatalogosEtapa1, useConcursoDim } from '@/modules/concursos-dim/hooks/useConcursoDim'
import { ETIQUETA_CAMPO, type CatalogosEtapa1, type TipoDim } from '@/modules/concursos-dim/lib/etapa1'

interface CambioPayload { campo: string; de: unknown; a: unknown }
interface Props {
  tipo: TipoDim
  concursoId: string
  payload: unknown
}

function texto(campo: string, v: unknown, cat: CatalogosEtapa1 | undefined): string {
  if (v === null || v === undefined || v === '') return '—'
  if (campo === 'tipoCargoId') return capitalizar(cat?.puestos.find((p) => p.id === Number(v))?.nombre) || String(v)
  if (campo === 'especialidadId') return capitalizar(cat?.especialidades.find((e) => e.id === Number(v))?.nombre) || String(v)
  if (campo === 'codigoRegistro') {
    const c = cat?.carreras.find((x) => x.codigoRegistro === String(v))
    return c ? `${c.codigoRegistro} — ${c.litCodReg}` : String(v)
  }
  if (campo === 'efector') {
    const e = cat?.efectores.find((x) => x.sigla === String(v))
    return e?.nombre ? `${e.sigla} — ${e.nombre}` : String(v)
  }
  return String(v)
}

export function ReferenciaConcursoDim({ tipo, concursoId, payload }: Props) {
  const { data: c } = useConcursoDim(tipo, concursoId)
  const { data: cat } = useCatalogosEtapa1(tipo)
  const p = (payload ?? {}) as { cambios?: CambioPayload[]; paso?: string; requiereDirector?: boolean }
  const cambios = Array.isArray(p.cambios) ? p.cambios : []
  return (
    <div className="min-w-0 space-y-2">
      <div>
        <p className="text-sm font-semibold text-gray-900 truncate">
          {capitalizar(c?.puesto?.nombre) || 'Concurso'}
          {c?.efector && <span className="font-normal text-gray-500"> · {c.efector}</span>}
        </p>
        <p className="text-xs text-gray-400 font-mono">
          {tipo.toUpperCase()} · {c?.codigoCargo ?? 'sin cargo'}
          {p.paso && <> · paso {p.paso === 'director' ? 'Director' : 'SGRASV'}</>}
        </p>
      </div>
      {cambios.length === 0 ? (
        <p className="rounded bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-700">Sin cambios registrados en la solicitud.</p>
      ) : (
        <div className="space-y-1.5">
          {cambios.map((x, i) => (
            <div key={`${x.campo}-${i}`} className="rounded bg-white border border-amber-200 px-3 py-1.5 text-xs">
              <span className="font-semibold text-gray-500 uppercase tracking-wide text-[10px]">{ETIQUETA_CAMPO[x.campo] ?? x.campo}</span>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="text-red-500 line-through">{texto(x.campo, x.de, cat)}</span>
                <span className="text-gray-400">→</span>
                <span className="text-green-700 font-medium">{texto(x.campo, x.a, cat)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <Link to={rutaWizardGestion(tipo, concursoId)} className="text-xs text-secondary hover:underline">
        Abrir wizard →
      </Link>
    </div>
  )
}
