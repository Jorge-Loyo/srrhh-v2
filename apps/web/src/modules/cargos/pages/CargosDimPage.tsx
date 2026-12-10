// Pestaña "Ver cargos" (/cargos) sobre el esquema nuevo: dim_cargos con su ocupante (dim_actividad_hechos).
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { capitalizar, capitalizarEtiqueta, nombrePersona } from '@/shared/lib/utils'
import { PanelCargoDim } from '../components/PanelCargoDim'
import { descargarExcelCargosDim, useCargosDim, useCatalogosCargosDim, useResumenCargosDim, type FiltrosCargosDim } from '../hooks/useCargosDim'

const PAGE_SIZE = 50
const SELECT = 'h-10 rounded-lg border border-gray-300 bg-white px-2.5 text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30 min-w-0'
const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'

const ESTADOS: { value: string; label: string }[] = [
  { value: '', label: 'Vigente y En validación' },
  { value: 'vigente', label: 'Vigente' },
  { value: 'validacion_vacante', label: 'En validación' },
  { value: 'no_vigente', label: 'No vigente' },
  { value: 'todos', label: 'Todos los estados' },
]

function colorEstado(estado: string | null): string {
  if (estado === 'Vigente') return 'bg-green-50 text-green-700 border-green-200'
  if (estado === 'En validación') return 'bg-amber-50 text-amber-800 border-amber-200'
  if (estado === 'No vigente') return 'bg-gray-100 text-gray-600 border-gray-300'
  return 'bg-gray-50 text-gray-600 border-gray-200'
}

function Kpi({ label, value, color, activo, onClick }: { label: string; value: number; color: string; activo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-left shadow-sm transition-colors ${color} ${activo ? 'ring-2 ring-secondary' : 'hover:brightness-95'}`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">{label}</p>
      <p className="mt-0.5 text-2xl font-bold text-gray-900">{value.toLocaleString('es-AR')}</p>
    </button>
  )
}

export function CargosDimPage() {
  const [page, setPage] = useState(1)
  const [texto, setTexto] = useState('')
  const [persona, setPersona] = useState('')
  const [efector, setEfector] = useState('')
  const [codigoRegistro, setCodigoRegistro] = useState('')
  const [puestoId, setPuestoId] = useState('')
  const [especialidadId, setEspecialidadId] = useState('')
  const [estado, setEstado] = useState('')
  const [subEstado, setSubEstado] = useState('')
  const [modalidad, setModalidad] = useState('')
  // ?cargo=CODIGO abre el detalle de ese cargo (lo usan los enlaces de Nuevos cargos).
  const [searchParams] = useSearchParams()
  const [abierto, setAbierto] = useState<string | null>(searchParams.get('cargo'))
  const [exportando, setExportando] = useState(false)
  const [errorExport, setErrorExport] = useState('')
  const search = useDebounce(texto.trim(), 300)
  const personaSearch = useDebounce(persona.trim(), 300)

  const { data: cat } = useCatalogosCargosDim()
  // En cadena: el puesto se elige después de la carrera y la especialidad después del puesto.
  const puestos = useMemo(() => (codigoRegistro ? (cat?.puestos ?? []).filter((p) => p.codigoRegistro === codigoRegistro) : []), [cat, codigoRegistro])
  const especialidades = useMemo(() => (puestoId ? (cat?.especialidades ?? []).filter((e) => e.tipoCargoid === Number(puestoId)) : []), [cat, puestoId])
  const puestoNombre = cat?.puestos.find((p) => String(p.id) === puestoId)?.nombre
  const especialidadNombre = cat?.especialidades.find((e) => String(e.id) === especialidadId)?.nombre

  const filtros: FiltrosCargosDim = {
    page, limit: PAGE_SIZE,
    search: search.length >= 2 ? search : undefined,
    personaSearch: personaSearch.length >= 2 ? personaSearch : undefined,
    efector: efector || undefined,
    codigoRegistro: codigoRegistro || undefined,
    puesto: puestoNombre,
    especialidad: especialidadNombre,
    estado: estado || undefined,
    subEstado: subEstado || undefined,
    modalidad: modalidad || undefined,
  }
  const q = useCargosDim(filtros)
  async function exportar() {
    setErrorExport('')
    setExportando(true)
    try {
      const { page: _p, limit: _l, ...resto } = filtros
      await descargarExcelCargosDim(resto)
    } catch {
      setErrorExport('No se pudo generar el Excel.')
    } finally {
      setExportando(false)
    }
  }
  const resumen = useResumenCargosDim({ efector: efector || undefined, codigoRegistro: codigoRegistro || undefined })

  const cuenta = (e: string, s?: string) =>
    (resumen.data?.porEstado ?? []).filter((g) => g.estado === e && (s === undefined || g.subEstado === s)).reduce((n, g) => n + g.cantidad, 0)
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1) }
  const elegirKpi = (e: string, s: string) => {
    const mismo = estado === e && subEstado === s
    setEstado(mismo ? '' : e)
    setSubEstado(mismo ? '' : s)
    setPage(1)
  }
  const hayFiltros = texto || persona || efector || codigoRegistro || puestoId || especialidadId || estado || subEstado || modalidad
  const limpiarTodo = () => {
    setTexto(''); setPersona(''); setEfector(''); setCodigoRegistro(''); setPuestoId(''); setEspecialidadId('')
    setEstado(''); setSubEstado(''); setModalidad(''); setPage(1)
  }

  return (
    <div className="space-y-4">
      {/* Resumen por estado (clic = filtrar) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Vigentes ocupados" value={cuenta('Vigente', 'Ocupado')} color="bg-green-50 border-green-200" activo={estado === 'vigente' && subEstado === 'Ocupado'} onClick={() => elegirKpi('vigente', 'Ocupado')} />
        <Kpi label="Vigentes vacantes" value={cuenta('Vigente', 'Vacante')} color="bg-white border-gray-200" activo={estado === 'vigente' && subEstado === 'Vacante'} onClick={() => elegirKpi('vigente', 'Vacante')} />
        <Kpi label="En validación ocupados" value={cuenta('En validación', 'Ocupado')} color="bg-amber-50 border-amber-200" activo={estado === 'validacion_vacante' && subEstado === 'Ocupado'} onClick={() => elegirKpi('validacion_vacante', 'Ocupado')} />
        <Kpi label="En validación vacantes" value={cuenta('En validación', 'Vacante')} color="bg-amber-50 border-amber-200" activo={estado === 'validacion_vacante' && subEstado === 'Vacante'} onClick={() => elegirKpi('validacion_vacante', 'Vacante')} />
        <Kpi label="No vigentes" value={cuenta('No vigente')} color="bg-gray-50 border-gray-200" activo={estado === 'no_vigente' && !subEstado} onClick={() => elegirKpi('no_vigente', '')} />
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
            <input type="search" value={texto} onChange={(e) => reset(setTexto)(e.target.value)}
              placeholder="Buscar por código de cargo, puesto, especialidad o id SIAL rol"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30" />
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>👤</span>
            <input type="search" value={persona} onChange={(e) => reset(setPersona)(e.target.value)}
              placeholder="Buscar por persona: nombre o CUIL"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <select className={SELECT} value={efector} onChange={(e) => reset(setEfector)(e.target.value)}>
            <option value="">Todos los efectores</option>
            {(cat?.efectores ?? []).map((e) => <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre && e.nombre !== e.sigla ? ` — ${capitalizarEtiqueta(e.nombre)}` : ''}</option>)}
          </select>
          <select className={SELECT} value={codigoRegistro} onChange={(e) => { reset(setCodigoRegistro)(e.target.value); setPuestoId(''); setEspecialidadId('') }}>
            <option value="">Todas las carreras</option>
            {(cat?.carreras ?? []).map((c) => <option key={c.codigoRegistro} value={c.codigoRegistro}>CR {c.codigoRegistro} — {capitalizarEtiqueta(c.litCodReg)}</option>)}
          </select>
          <select className={SELECT} value={puestoId} disabled={!codigoRegistro} title={codigoRegistro ? undefined : 'Elegí primero la carrera'} onChange={(e) => { reset(setPuestoId)(e.target.value); setEspecialidadId('') }}>
            <option value="">{codigoRegistro ? 'Todos los puestos' : 'Puesto (elegí la carrera)'}</option>
            {puestos.map((p) => <option key={p.id} value={p.id}>{capitalizar(p.nombre)}</option>)}
          </select>
          <select className={SELECT} value={especialidadId} onChange={(e) => reset(setEspecialidadId)(e.target.value)} disabled={!especialidades.length} title={puestoId ? undefined : 'Elegí primero el puesto'}>
            <option value="">{!puestoId ? 'Especialidad (elegí el puesto)' : especialidades.length ? 'Todas las especialidades' : 'El puesto no tiene especialidades'}</option>
            {especialidades.map((e) => <option key={e.id} value={e.id}>{capitalizar(e.nombre)}</option>)}
          </select>
          <select className={SELECT} value={estado} onChange={(e) => reset(setEstado)(e.target.value)}>
            {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
          </select>
          <select className={SELECT} value={subEstado} onChange={(e) => reset(setSubEstado)(e.target.value)}>
            <option value="">Ocupados y vacantes</option>
            <option value="Ocupado">Ocupados</option>
            <option value="Vacante">Vacantes</option>
          </select>
          <select className={SELECT} value={modalidad} onChange={(e) => reset(setModalidad)(e.target.value)}>
            <option value="">POF y POU</option>
            <option value="POF">POF</option>
            <option value="POU">POU</option>
          </select>
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          {q.data && (
            <span className="inline-flex items-center rounded-full bg-navy px-3 py-1 font-semibold text-white">
              {q.data.total.toLocaleString('es-AR')} {q.data.total === 1 ? 'cargo' : 'cargos'}
            </span>
          )}
          {q.isFetching && <span>Actualizando…</span>}
          {errorExport && <span className="text-red-600">{errorExport}</span>}
          <div className="ml-auto flex items-center gap-3">
            {hayFiltros && <button type="button" onClick={limpiarTodo} className="text-secondary hover:underline">Limpiar filtros</button>}
            <button type="button" onClick={exportar} disabled={exportando || !q.data?.total}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50">
              <span className="rounded bg-green-100 px-1 text-[9px] font-bold text-green-700">XLS</span>
              {exportando ? 'Generando…' : 'Exportar a Excel'}
            </button>
          </div>
        </div>
      </div>

      {/* Tabla */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {q.isLoading ? (
          <p className="p-6 text-sm text-gray-400">Cargando cargos…</p>
        ) : q.isError ? (
          <p className="p-6 text-sm text-red-600">No se pudo cargar el listado de cargos.</p>
        ) : !q.data?.rows.length ? (
          <p className="p-6 text-sm text-gray-400">No hay cargos con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-navy">
                <tr>
                  {['Cargo', 'Puesto', 'Carrera', 'Efector', 'Estado', 'Ocupante', 'Situación'].map((h) => <th key={h} className={TH}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => {
                  const o = r.ocupante
                  return (
                    <tr key={r.codigoCargo} onClick={() => setAbierto(r.codigoCargo)} title="Ver el detalle del cargo"
                      className="cursor-pointer border-b border-gray-200 last:border-b-0 odd:bg-white even:bg-gray-50 hover:bg-primary/10 transition-colors">
                      <td className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-semibold text-gray-900 whitespace-nowrap">{r.codigoCargo}</p>
                        {r.reparticion && (
                          <p className="mt-0.5 text-xs text-gray-700" title={r.reparticion.codigo ? `Repartición ${r.reparticion.codigo}` : undefined}>
                            {capitalizar(r.reparticion.nombre)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="font-semibold text-gray-900">{capitalizar(r.puesto) || '—'}</p>
                        {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {r.codigoRegistro && <span className="inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-xs font-semibold text-secondary-dark">CR {r.codigoRegistro}</span>}
                        {r.carrera && <p className="mt-1 text-xs text-gray-600">{capitalizarEtiqueta(r.carrera)}</p>}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-xs font-semibold text-gray-800">{r.efector ?? '—'}</td>
                      <td className="px-4 py-3 align-top">
                        <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${colorEstado(r.estado)}`}>{r.estado ?? '—'}</span>
                        {r.subEstado && <p className="mt-1 text-xs text-gray-500">{r.subEstado}</p>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {o ? (
                          <>
                            <p className={o.vigente ? 'text-gray-900' : 'text-gray-500'}>{nombrePersona(o.apellidoNombre) || '—'}</p>
                            <p className="font-mono text-[11px] text-gray-400">{o.cuil ? `CUIL ${o.cuil}` : o.idSialRol}</p>
                            {!o.vigente && <p className="text-[11px] text-gray-400">Último ocupante{r.docRespBaja ? ` · baja ${r.docRespBaja}` : ''}</p>}
                          </>
                        ) : <span className="text-xs text-gray-400">Sin ocupante registrado</span>}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-gray-700">{o?.vigente ? capitalizar(o.situacionRevista) || '—' : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {q.data && q.data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">← Anterior</button>
            <span>Página {q.data.page} de {q.data.pages}</span>
            <button type="button" disabled={page >= q.data.pages} onClick={() => setPage((p) => p + 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">Siguiente →</button>
          </div>
        )}
      </div>
      {abierto && <PanelCargoDim codigo={abierto} onClose={() => setAbierto(null)} />}
    </div>
  )
}
