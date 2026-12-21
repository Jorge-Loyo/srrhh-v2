// /dotacion: dotación actual sobre el esquema dim (cada actividad abierta de dim_actividad_hechos con su
// puesto del padrón, persona, efector y carrera). Mismo formato que /cargos: resumen arriba, filtros,
// tabla y detalle en panel lateral (la persona al hacer clic en la fila, el cargo al tocar su código).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { MultiSelectDropdown } from '@/shared/components/ui/MultiSelectDropdown'
import { capitalizar, capitalizarEtiqueta, fechaCorta, nombrePersona } from '@/shared/lib/utils'
import { PanelPersona } from '@/modules/personas/components/PanelPersona'
import { PanelCargoDim } from '@/modules/cargos/components/PanelCargoDim'
import {
  descargarExcelUltimaCarga, useDimCarreras, useDimDotacion, useDimDotacionKpis, useDimEfectores, useDimPuestos,
  type DimDotacionFilters,
} from '../hooks/useDimDotacion'

const LIMIT = 50
const INPUT = 'h-10 w-full pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30'
const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'
const MULTI = ['efector', 'codigoRegistro', 'situacionRevista', 'literalPuesto', 'especialidad'] as const
const TEXTO = ['apellidoNombre', 'cuil', 'idSialRol'] as const

// Situaciones de revista del padrón (dim_actividad_hechos.situacion_revista).
const SITUACIONES: { valor: string; label: string; color: string }[] = [
  { valor: 'activo', label: 'Activo', color: 'bg-green-50 border-green-200' },
  { valor: 'retencion de cargo', label: 'Retención de cargo', color: 'bg-amber-50 border-amber-200' },
  { valor: 'comision', label: 'Comisión', color: 'bg-blue-50 border-blue-200' },
]

function colorSituacion(s: string | null): string {
  if (s === 'activo') return 'bg-green-50 text-green-700 border-green-200'
  if (s === 'retencion de cargo') return 'bg-amber-50 text-amber-800 border-amber-200'
  if (s === 'comision') return 'bg-blue-50 text-blue-700 border-blue-200'
  return 'bg-gray-50 text-gray-600 border-gray-200'
}

function Kpi({ label, value, color, activo, onClick }: { label: string; value: number | undefined; color: string; activo?: boolean; onClick?: () => void }) {
  const contenido = (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">{label}</p>
      <p className="mt-0.5 text-2xl font-bold text-gray-900 tabular-nums">{value === undefined ? '…' : value.toLocaleString('es-AR')}</p>
    </>
  )
  if (!onClick) return <div className={`rounded-xl border px-4 py-3 shadow-sm ${color}`}>{contenido}</div>
  return (
    <button type="button" onClick={onClick} className={`rounded-xl border px-4 py-3 text-left shadow-sm transition-colors ${color} ${activo ? 'ring-2 ring-secondary' : 'hover:brightness-95'}`}>
      {contenido}
    </button>
  )
}

export function DotacionPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const get = (k: string) => searchParams.get(k) ?? ''
  const getCsv = (k: string) => (get(k) ? get(k).split(',').filter(Boolean) : [])
  function set(k: string, v: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (v) next.set(k, v); else next.delete(k)
      if (k !== 'page' && k !== 'persona') next.delete('page')
      return next
    }, { replace: k === 'page' })
  }

  const page = Number(get('page') || '1')
  const sortBy = get('sortBy') || undefined
  const sortDir = (get('sortDir') || 'asc') as 'asc' | 'desc'
  const efector = getCsv('efector')
  const codigoRegistro = getCsv('codigoRegistro')
  const situacionRevista = getCsv('situacionRevista')
  const literalPuesto = getCsv('literalPuesto')
  const especialidad = getCsv('especialidad')
  const apellidoNombre = useDebounce(get('apellidoNombre').trim(), 300)
  const cuil = useDebounce(get('cuil').trim(), 300)
  const idSialRol = useDebounce(get('idSialRol').trim(), 300)
  const personaAbierta = get('persona') || null
  const [cargoAbierto, setCargoAbierto] = useState<string | null>(null)
  const [exportando, setExportando] = useState(false)
  const [errorExport, setErrorExport] = useState('')

  const sinSituacion = {
    ...(efector.length && { efector }),
    ...(codigoRegistro.length && { codigoRegistro }),
    ...(literalPuesto.length && { literalPuesto }),
    ...(especialidad.length && { especialidad }),
    ...(apellidoNombre && { apellidoNombre }),
    ...(cuil && { cuil }),
    ...(idSialRol && { idSialRol }),
  }
  const filtrosSinPagina = { ...sinSituacion, ...(situacionRevista.length && { situacionRevista }) }
  const filters: DimDotacionFilters = { page, limit: LIMIT, ...(sortBy && { sortBy }), sortDir, ...filtrosSinPagina }

  const { data, isLoading, isFetching, isError } = useDimDotacion(filters)
  // El resumen no aplica la situación de revista: así cada tarjeta muestra su número y sirve para filtrar.
  const { data: kpis } = useDimDotacionKpis(sinSituacion)
  const { data: efectoresCat } = useDimEfectores()
  const { data: carrerasCat } = useDimCarreras()
  const { data: puestosCat } = useDimPuestos(efector.length === 1 ? efector[0] : undefined, codigoRegistro.length === 1 ? codigoRegistro[0] : undefined)

  const porSituacion = (s: string) => kpis ? (kpis.porSituacionRevista.find((x) => x.situacion === s)?.total ?? 0) : undefined
  const elegirSituacion = (s: string) => set('situacionRevista', situacionRevista.length === 1 && situacionRevista[0] === s ? '' : s)

  const efectorLabel = (sigla: string) => {
    const e = efectoresCat?.find((x) => x.sigla === sigla)
    return e?.nombre && e.nombre !== sigla ? `${sigla} — ${capitalizarEtiqueta(e.nombre)}` : sigla
  }
  const carreraLabel = (cr: string) => {
    const c = carrerasCat?.find((x) => x.codigoRegistro === cr)
    return c?.litCodReg ? `CR ${cr} — ${capitalizarEtiqueta(c.litCodReg)}` : `CR ${cr}`
  }
  const puestosDeCarrera = (puestosCat ?? []).filter((p) => !codigoRegistro.length || (p.codigoRegistro && codigoRegistro.includes(p.codigoRegistro)))
  const puestoOpts = [...new Set(puestosDeCarrera.map((p) => p.literalPuesto).filter(Boolean))] as string[]
  const especialidadOpts = [...new Set(puestosDeCarrera
    .filter((p) => !literalPuesto.length || (p.literalPuesto && literalPuesto.includes(p.literalPuesto)))
    .map((p) => p.especialidad).filter(Boolean))] as string[]

  const hayFiltros = MULTI.some((k) => get(k)) || TEXTO.some((k) => get(k))
  function limpiar() {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const k of [...MULTI, ...TEXTO, 'page', 'sortBy', 'sortDir']) next.delete(k)
      return next
    })
  }
  function ordenar(k: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('sortDir', prev.get('sortBy') === k && (prev.get('sortDir') ?? 'asc') === 'asc' ? 'desc' : 'asc')
      next.set('sortBy', k)
      next.delete('page')
      return next
    })
  }
  async function exportar() {
    setErrorExport('')
    setExportando(true)
    try {
      await descargarExcelUltimaCarga()
    } catch {
      setErrorExport('No se pudo descargar la dotación.')
    } finally {
      setExportando(false)
    }
  }

  const columnas: { label: string; sort?: string }[] = [
    { label: 'Persona', sort: 'apellidoNombre' },
    { label: 'Puesto', sort: 'literalPuesto' },
    { label: 'Efector', sort: 'efector' },
    { label: 'Carrera', sort: 'carrera' },
    { label: 'Situación', sort: 'situacionRevista' },
    { label: 'Cargo' },
    { label: 'En el padrón desde' },
  ]

  return (
    <div className="space-y-4">
      {/* Resumen (las situaciones filtran con un clic) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Puestos activos" value={kpis?.totalActivos} color="bg-white border-gray-200" />
        <Kpi label="Personas" value={kpis?.personasUnicas} color="bg-white border-gray-200" />
        {SITUACIONES.map((s) => (
          <Kpi key={s.valor} label={s.label} value={porSituacion(s.valor)} color={s.color}
            activo={situacionRevista.length === 1 && situacionRevista[0] === s.valor} onClick={() => elegirSituacion(s.valor)} />
        ))}
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_14rem_14rem]">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>👤</span>
            <input type="search" value={get('apellidoNombre')} onChange={(e) => set('apellidoNombre', e.target.value)} placeholder="Apellido y nombre" className={`${INPUT} pl-9`} />
          </div>
          <input type="search" value={get('cuil')} onChange={(e) => set('cuil', e.target.value)} placeholder="CUIL" className={`${INPUT} pl-3`} />
          <input type="search" value={get('idSialRol')} onChange={(e) => set('idSialRol', e.target.value)} placeholder="Id SIAL rol" className={`${INPUT} pl-3`} />
        </div>
        <div className="flex flex-wrap gap-3">
          <MultiSelectDropdown label="Efectores" value={efector} options={(efectoresCat ?? []).map((e) => e.sigla)} onChange={(v) => set('efector', v.join(','))} formatOption={efectorLabel} />
          <MultiSelectDropdown label="Carreras" value={codigoRegistro} options={(carrerasCat ?? []).map((c) => c.codigoRegistro)} onChange={(v) => set('codigoRegistro', v.join(','))} formatOption={carreraLabel} />
          <MultiSelectDropdown label="Puestos" value={literalPuesto} options={puestoOpts} onChange={(v) => set('literalPuesto', v.join(','))} formatOption={capitalizar} />
          <MultiSelectDropdown label="Especialidades" value={especialidad} options={especialidadOpts} onChange={(v) => set('especialidad', v.join(','))} formatOption={capitalizar} />
          <MultiSelectDropdown label="Situación de revista" value={situacionRevista} options={SITUACIONES.map((s) => s.valor)} onChange={(v) => set('situacionRevista', v.join(','))} formatOption={(v) => SITUACIONES.find((s) => s.valor === v)?.label ?? v} />
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          {data && (
            <span className="inline-flex items-center rounded-full bg-navy px-3 py-1 font-semibold text-white">
              {data.total.toLocaleString('es-AR')} {data.total === 1 ? 'puesto' : 'puestos'}
            </span>
          )}
          {isFetching && <span>Actualizando…</span>}
          {errorExport && <span className="text-red-600">{errorExport}</span>}
          <div className="ml-auto flex items-center gap-3">
            {hayFiltros && <button type="button" onClick={limpiar} className="text-secondary hover:underline">Limpiar filtros</button>}
            <button type="button" onClick={exportar} disabled={exportando}
              title="Excel de la última importación de cargos"
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50">
              <span className="rounded bg-green-100 px-1 text-[9px] font-bold text-green-700">XLS</span>
              {exportando ? 'Descargando…' : 'Exportar dotación'}
            </button>
          </div>
        </div>
      </div>

      {/* Tabla */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {isLoading ? (
          <p className="p-6 text-sm text-gray-400">Cargando dotación…</p>
        ) : isError ? (
          <p className="p-6 text-sm text-red-600">No se pudo cargar la dotación.</p>
        ) : !data?.rows.length ? (
          <p className="p-6 text-sm text-gray-400">No hay puestos con estos filtros.</p>
        ) : (
          <div className={`overflow-x-auto ${isFetching ? 'opacity-60' : ''}`}>
            <table className="min-w-full text-sm">
              <thead className="bg-navy">
                <tr>
                  {columnas.map((c) => (
                    <th key={c.label} className={`${TH} ${c.sort ? 'cursor-pointer select-none hover:bg-white/10' : ''}`} onClick={c.sort ? () => ordenar(c.sort!) : undefined}>
                      {c.label}{c.sort && sortBy === c.sort ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} onClick={() => r.cuil && set('persona', r.cuil)} title={r.cuil ? 'Ver el detalle de la persona' : undefined}
                    className={`border-b border-gray-200 last:border-b-0 transition-colors ${r.cuil ? 'cursor-pointer hover:bg-primary/10' : ''} ${personaAbierta && personaAbierta === r.cuil ? 'bg-primary/10' : 'odd:bg-white even:bg-gray-50'}`}>
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                      <p className="font-mono text-[11px] text-gray-500">{r.cuil ? `CUIL ${r.cuil} · ` : ''}{r.idSialRol}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{capitalizar(r.literalPuesto) || '—'}</p>
                      {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      {r.descRep && <p className="text-[11px] text-gray-400">{capitalizar(r.descRep)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs font-semibold text-gray-800" title={r.efectorNombre ?? undefined}>{r.efector ?? '—'}</td>
                    <td className="px-4 py-3 align-top">
                      {r.codigoRegistro && <span className="inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-xs font-semibold text-secondary-dark">CR {r.codigoRegistro}</span>}
                      {r.litCodReg && <p className="mt-1 text-xs text-gray-600">{capitalizarEtiqueta(r.litCodReg)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${colorSituacion(r.situacionRevista)}`}>
                        {SITUACIONES.find((s) => s.valor === r.situacionRevista)?.label ?? (capitalizar(r.situacionRevista) || '—')}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      {r.codigoCargo ? (
                        <button type="button" onClick={(e) => { e.stopPropagation(); setCargoAbierto(r.codigoCargo) }}
                          className="font-mono text-xs font-semibold text-secondary hover:underline" title="Ver el detalle del cargo">
                          {r.codigoCargo}
                        </button>
                      ) : <span className="text-xs text-amber-700">Sin cargo</span>}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-gray-600 whitespace-nowrap">{fechaCorta(r.fechaDesde)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600">
            <button type="button" disabled={page <= 1} onClick={() => set('page', String(page - 1))} className="rounded border bg-white px-3 py-1 disabled:opacity-40">← Anterior</button>
            <span>Página {data.page} de {data.pages}</span>
            <button type="button" disabled={page >= data.pages} onClick={() => set('page', String(page + 1))} className="rounded border bg-white px-3 py-1 disabled:opacity-40">Siguiente →</button>
          </div>
        )}
      </div>
      {personaAbierta && <PanelPersona id={personaAbierta} onClose={() => set('persona', '')} />}
      {cargoAbierto && <PanelCargoDim codigo={cargoAbierto} onClose={() => setCargoAbierto(null)} />}
    </div>
  )
}
