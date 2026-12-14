import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Squares2X2Icon } from '@heroicons/react/24/outline'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { useHospitales, useEscalafones } from '@/shared/hooks/useCatalogos'
import { useAreasProgramaticas, useAreaProgramatica, useUnidadesFijas } from '@/modules/areas-programaticas/hooks/useAreasProgramaticas'
import { MultiSelectDropdown } from '@/shared/components/ui/MultiSelectDropdown'
import { escalafonLabel } from '@/shared/lib/escalafonLabel'
import { hospitalLabel } from '@/shared/lib/hospitalLabel'
import { capitalizar, capitalizarEtiqueta, fechaCorta, nombrePersona } from '@/shared/lib/utils'
import { DotacionKpisPanel } from '../components/DotacionKpisPanel'
import { DotacionHospitalPanel } from '../components/DotacionHospitalPanel'
import {
  useDotacion, useExportDotacion, useDotacionCortes, useDotacionDesglose, toDotacionParams,
  DOTACION_GROUP_BY_OPTIONS, DOTACION_SIN_DATO,
  type DotacionFilters, type DotacionListResponse, type DotacionRow, type GrupoDotacion,
  type DotacionGroupByKey,
} from '../hooks/useDotacion'
import { useDimDotacion, useDimDotacionKpis, useDimActividadDetalle, useDimEfectores, useDimCarreras, useDimPuestos, type DimDotacionFilters, type DimDotacionRow } from '../hooks/useDimDotacion'

// La ficha "Sin dato" del panel de Fichas representa un NULL (ver
// DOTACION_SIN_DATO) — se traduce a ida y vuelta entre lo que se MUESTRA
// ("Sin dato") y lo que se GUARDA en el filtro (el sentinel), para no andar
// filtrando por el texto literal "Sin dato" (que no existe en la base).
function valorParaFiltro(valorFicha: string): string {
  return valorFicha === 'Sin dato' ? DOTACION_SIN_DATO : valorFicha
}
function valorParaMostrar(valorFiltro: string): string {
  return valorFiltro === DOTACION_SIN_DATO ? 'Sin dato' : valorFiltro
}

// Traduce cada dimensión del panel "Fichas" al campo de DotacionFilters que ya
// existe en esta pantalla. 9 de las 10 dimensiones comparten el mismo valor de
// texto; `escalafon` es la excepción (el desglose agrupa por nombre, Dotación
// filtra por `escalafonId` — se resuelve con `escalafonNombreToId`, ya
// definido más abajo en este componente).
const FICHA_DIM_TO_FILTRO: Partial<Record<DotacionGroupByKey, keyof DotacionFilters>> = {
  sigla: 'sigla',
  universoTotalizador: 'universoTotalizador',
  tipoHospital: 'tipoHospital',
  monovalencia: 'monovalencia',
  literalPuesto: 'puestoNombre',
  especialidad: 'especialidadNombre',
  sexo: 'sexo',
  situacionRevista: 'situacionRevista',
  reparticion: 'reparticion',
}

// 'YYYY-MM' → 'Agosto 2026' (para el selector de fecha de corte).
function formatMesLargo(mes: string): string {
  const [y, m] = mes.split('-').map(Number)
  const d = new Date(y!, (m ?? 1) - 1, 1)
  const s = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Dimensiones que participan de las UNIONES (OR). Son las que se "congelan" en
// un grupo al apretar "+ Unión". Las búsquedas rápidas, edad/antigüedad, solo
// jefes y estado NO entran al grupo: se aplican como filtros globales (AND).
const DIMENSIONES_UNION = [
  'sigla', 'universoTotalizador', 'tipoHospital', 'monovalencia',
  'escalafonId', 'modalidad', 'puestoNombre', 'especialidadNombre', 'grupoEspecialidad',
  'codigoRegistroId', 'regimen', 'tipoOrigen',
  'sexo', 'situacionRevista', 'reparticion', 'especialidadCph', 'provincia', 'localidad',
  'areaProgramaticaId', 'cesacId', 'unidadFijaId',
] as const

const LIMIT = 50
const DIM_LIMIT = 50

// ─── Panel MSGC (dim_actividad_hechos) ───────────────────────────────────────

const DIM_COLUMNS: { key: keyof DimDotacionRow; label: string; sortKey?: string; cap?: boolean }[] = [
  { key: 'idSialRol',        label: 'Cód. SIAL',           sortKey: 'cuil' },
  { key: 'cuil',             label: 'CUIL',                sortKey: 'cuil' },
  { key: 'apellidoNombre',   label: 'Apellido y Nombre',   sortKey: 'apellidoNombre', cap: true },
  { key: 'efector',          label: 'Efector',             sortKey: 'efector' },
  { key: 'litCodReg',        label: 'Carrera',             sortKey: 'carrera', cap: true },
  { key: 'codigoRegistro',   label: 'Cód. Registro' },
  { key: 'literalPuesto',    label: 'Puesto',              sortKey: 'literalPuesto', cap: true },
  { key: 'especialidad',     label: 'Especialidad',        cap: true },
  { key: 'situacionRevista', label: 'Situación de Revista', sortKey: 'situacionRevista' },
  { key: 'descRep',          label: 'Repartición (SIAL)',  cap: true },
  { key: 'fechaDesde',       label: 'Desde' },
]

function PanelMsgc() {
  const [searchParams, setSearchParams] = useSearchParams()
  const prefix = 'dim_'

  function getP(key: string) { return searchParams.get(prefix + key) ?? '' }
  function getCsvP(key: string) {
    const v = getP(key)
    return v ? v.split(',').filter(Boolean) : []
  }
  function setP(key: string, value: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(prefix + key, value); else next.delete(prefix + key)
      next.delete(prefix + 'page')
      return next
    })
  }

  const page = Number(getP('page') || '1')
  const sortBy = getP('sortBy') || undefined
  const sortDir = (getP('sortDir') as 'asc' | 'desc' | null) || 'asc'
  const efector = getCsvP('efector')
  const codigoRegistro = getCsvP('codigoRegistro')
  const situacionRevista = getCsvP('situacionRevista')
  const literalPuesto = getCsvP('literalPuesto')
  const especialidad = getCsvP('especialidad')
  const apellidoNombreRaw = getP('apellidoNombre')
  const cuilRaw = getP('cuil')
  const idSialRolRaw = getP('idSialRol')
  const apellidoNombre = useDebounce(apellidoNombreRaw, 300)
  const cuil = useDebounce(cuilRaw, 300)
  const idSialRol = useDebounce(idSialRolRaw, 300)

  const [detalleRol, setDetalleRol] = useState<string | null>(null)

  const filters: DimDotacionFilters = {
    page, limit: DIM_LIMIT,
    ...(sortBy && { sortBy }),
    sortDir,
    ...(efector.length && { efector }),
    ...(codigoRegistro.length && { codigoRegistro }),
    ...(situacionRevista.length && { situacionRevista }),
    ...(literalPuesto.length && { literalPuesto }),
    ...(especialidad.length && { especialidad }),
    ...(idSialRol && { idSialRol }),
    ...(cuil && { cuil }),
    ...(apellidoNombre && { apellidoNombre }),
  }

  const { data, isLoading, isFetching, isError } = useDimDotacion(filters)
  const { data: kpis } = useDimDotacionKpis()
  const { data: detalle, isLoading: loadingDetalle } = useDimActividadDetalle(detalleRol)
  const { data: efectoresCat } = useDimEfectores()
  const { data: carrerasCat } = useDimCarreras()
  // Puestos acotados al primer efector/carrera seleccionados (o todos si no hay filtro)
  const { data: puestosCat } = useDimPuestos(efector[0], codigoRegistro[0])

  function setPage(p: number) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (p === 1) next.delete(prefix + 'page'); else next.set(prefix + 'page', String(p))
      return next
    }, { replace: true })
  }

  function handleSort(sortKey?: string) {
    if (!sortKey) return
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      const cur = prev.get(prefix + 'sortBy')
      const curDir = prev.get(prefix + 'sortDir') ?? 'asc'
      next.set(prefix + 'sortBy', sortKey)
      next.set(prefix + 'sortDir', cur === sortKey && curDir === 'asc' ? 'desc' : 'asc')
      next.delete(prefix + 'page')
      return next
    })
  }

  function renderDimCell(row: DimDotacionRow, col: (typeof DIM_COLUMNS)[number]) {
    const raw = row[col.key]
    if (raw === null || raw === undefined || raw === '') return '—'
    if (col.key === 'fechaDesde') return fechaCorta(String(raw))
    if (col.key === 'apellidoNombre') return nombrePersona(String(raw))
    return col.cap ? capitalizar(String(raw)) : raw
  }

  const hasFilters = efector.length || codigoRegistro.length || situacionRevista.length ||
    literalPuesto.length || especialidad.length ||
    apellidoNombreRaw || cuilRaw || idSialRolRaw

  // Opciones de filtro desde catálogos completos (dim_efectores / dim_carreras)
  const efectorOpts = (efectoresCat ?? []).map((e) => e.sigla)
  const efectorLabel = (sigla: string) => {
    const e = efectoresCat?.find((x) => x.sigla === sigla)
    return e?.nombre ? `${sigla} — ${e.nombre}` : sigla
  }
  const carreraOpts = (carrerasCat ?? []).map((c) => c.codigoRegistro)
  const carreraLabel = (cr: string) => {
    const c = carrerasCat?.find((x) => x.codigoRegistro === cr)
    return c?.litCodReg ? `${cr} — ${c.litCodReg}` : cr
  }
  const sitRevOpts = ['activo', 'retencion de cargo', 'comisionado']
  const puestoOpts = [...new Set((puestosCat ?? []).map((p) => p.literalPuesto).filter(Boolean))] as string[]
  const especialidadOpts = [...new Set((puestosCat ?? []).map((p) => p.especialidad).filter(Boolean))] as string[]

  return (
    <div className="flex flex-col gap-4">
      {/* KPI cards */}
      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3">
            <p className="text-xs text-gray-500">Activos totales</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpis.totalActivos.toLocaleString('es-AR')}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3">
            <p className="text-xs text-gray-500">Personas únicas</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpis.personasUnicas.toLocaleString('es-AR')}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3">
            <p className="text-xs text-gray-500">Efectores</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpis.porEfector.length}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3">
            <p className="text-xs text-gray-500">Carreras</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpis.porCarrera.length}</p>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 flex flex-wrap gap-3 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Efector</label>
          <MultiSelectDropdown
            label="Efectores"
            value={efector}
            options={efectorOpts}
            onChange={(v) => setP('efector', v.join(','))}
            formatOption={efectorLabel}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Carrera (cód. registro)</label>
          <MultiSelectDropdown
            label="Carreras"
            value={codigoRegistro}
            options={carreraOpts}
            onChange={(v) => setP('codigoRegistro', v.join(','))}
            formatOption={carreraLabel}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Situación de Revista</label>
          <MultiSelectDropdown
            label="Situación"
            value={situacionRevista}
            options={sitRevOpts}
            onChange={(v) => setP('situacionRevista', v.join(','))}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Puesto</label>
          <MultiSelectDropdown
            label="Puestos"
            value={literalPuesto}
            options={puestoOpts}
            onChange={(v) => setP('literalPuesto', v.join(','))}
            formatOption={capitalizar}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">Especialidad</label>
          <MultiSelectDropdown
            label="Especialidades"
            value={especialidad}
            options={especialidadOpts}
            onChange={(v) => setP('especialidad', v.join(','))}
            formatOption={capitalizar}
          />
        </div>
        <input
          type="text" placeholder="Apellido y Nombre"
          value={apellidoNombreRaw}
          onChange={(e) => setP('apellidoNombre', e.target.value)}
          className="h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
        />
        <input
          type="text" placeholder="CUIL"
          value={cuilRaw}
          onChange={(e) => setP('cuil', e.target.value)}
          className="h-10 px-3 border border-gray-300 rounded text-sm w-36 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
        />
        <input
          type="text" placeholder="Cód. SIAL"
          value={idSialRolRaw}
          onChange={(e) => setP('idSialRol', e.target.value)}
          className="h-10 px-3 border border-gray-300 rounded text-sm w-36 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
        />
        {hasFilters && (
          <button
            onClick={() => {
              setSearchParams((prev) => {
                const next = new URLSearchParams(prev)
                ;['efector','codigoRegistro','situacionRevista','literalPuesto','especialidad','apellidoNombre','cuil','idSialRol','page','sortBy','sortDir']
                  .forEach((k) => next.delete(prefix + k))
                return next
              })
            }}
            className="h-10 px-3 text-xs text-danger border border-danger rounded hover:bg-danger/5"
          >
            Limpiar
          </button>
        )}
      </div>

      {/* Tabla */}
      <div className="bg-white rounded-lg border border-gray-200 flex-1 flex flex-col overflow-hidden min-h-0">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando...</p>}
        {isError && <p className="p-6 text-sm text-danger">No se pudo cargar el listado MSGC.</p>}
        {!isLoading && !isError && data && (
          <>
            <div className="flex-1 overflow-auto min-h-0">
              {data.rows.length === 0 ? (
                <p className="p-6 text-sm text-gray-400 text-center">Sin registros para los filtros seleccionados.</p>
              ) : (
                <table className={`w-full text-sm border-separate border-spacing-0 ${isFetching ? 'opacity-60' : ''}`}>
                  <thead className="bg-navy text-white text-left sticky top-0 z-10">
                    <tr>
                      {DIM_COLUMNS.map((col) => (
                        <th
                          key={col.key}
                          onClick={() => handleSort(col.sortKey)}
                          className={`px-3 py-2.5 font-semibold whitespace-nowrap select-none ${col.sortKey ? 'cursor-pointer hover:bg-navy/80' : ''}`}
                        >
                          <div className="flex items-center gap-1">
                            {col.label}
                            {col.sortKey && sortBy === col.sortKey && <span>{sortDir === 'asc' ? '▲' : '▼'}</span>}
                          </div>
                        </th>
                      ))}
                      <th className="px-3 py-2.5 font-semibold">Historial</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.rows.map((row) => (
                      <tr key={row.id} className="hover:bg-gray-50">
                        {DIM_COLUMNS.map((col) => (
                          <td key={col.key} className="px-3 py-1.5 whitespace-nowrap text-gray-800">
                            {renderDimCell(row, col)}
                          </td>
                        ))}
                        <td className="px-3 py-1.5">
                          <button
                            onClick={() => setDetalleRol(detalleRol === row.idSialRol ? null : row.idSialRol)}
                            className="text-xs text-secondary hover:underline"
                          >
                            {detalleRol === row.idSialRol ? 'Cerrar' : 'Ver'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
              <span>
                Mostrando {data.rows.length} de {data.total.toLocaleString('es-AR')} — página {data.page} de {data.pages || 1}
              </span>
              <div className="flex gap-2">
                <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
                <button className="btn-outline" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Siguiente</button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Panel de historial de actividad */}
      {detalleRol && (
        <div className="bg-white rounded-lg border border-secondary/30 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-700">Historial de actividad — {detalleRol}</h3>
            <button onClick={() => setDetalleRol(null)} className="text-gray-400 hover:text-gray-700 text-lg leading-none">×</button>
          </div>
          {loadingDetalle && <p className="text-sm text-gray-400">Cargando historial...</p>}
          {detalle && detalle.length === 0 && <p className="text-sm text-gray-400">Sin historial.</p>}
          {detalle && detalle.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead className="bg-gray-100 text-gray-600">
                  <tr>
                    {['Desde','Hasta','Situación','Efector','Puesto','Especialidad','Cód. Cargo'].map((h) => (
                      <th key={h} className="px-3 py-2 text-left font-semibold whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {detalle.map((d) => (
                    <tr key={d.id} className={d.esActual ? 'bg-green-50' : ''}>
                      <td className="px-3 py-1.5 whitespace-nowrap">{fechaCorta(d.fechaDesde)}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{d.fechaHasta ? fechaCorta(d.fechaHasta) : <span className="text-green-600 font-medium">activo</span>}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{d.situacionRevista ?? '—'}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{d.efector ?? '—'}</td>
                      <td className="px-3 py-1.5">{d.literalPuesto ? capitalizar(d.literalPuesto) : '—'}</td>
                      <td className="px-3 py-1.5">{d.especialidad ? capitalizar(d.especialidad) : '—'}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{d.codigoCargo ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// S21: /dotacion combina persona + cargo. Los filtros NO son cascada forzada:
// se combinan libremente. Puesto/especialidad se buscan por NOMBRE sobre todo
// el catálogo (distinctValues del dataset filtrado). Se quitaron agrupador y
// unificadorPuesto (ya no existen en la dotación).
//
// Multi-select del CARGO (catálogo, por nombre) — distinct del propio dataset.
const CARGO_MULTI: { key: keyof DotacionFilters; distinctKey: keyof NonNullable<DotacionListResponse['distinctValues']>; label: string }[] = [
  { key: 'puestoNombre', distinctKey: 'puesto', label: 'Puesto' },
  { key: 'especialidadNombre', distinctKey: 'especialidad', label: 'Especialidad' },
  { key: 'grupoEspecialidad', distinctKey: 'grupoEspecialidad', label: 'Grupo de especialidad' },
  { key: 'regimen', distinctKey: 'regimen', label: 'Régimen' },
  { key: 'tipoOrigen', distinctKey: 'tipoOrigen', label: 'Tipo de origen' },
]

// Multi-select de la PERSONA / ocupación — distinct del propio dataset.
// "Especialidad CPH" (personas.especialidad_cph) se quitó: hoy está 100% vacío
// (se poblaría desde ref_especialidades_cuil tipo 'cph', maestro que no se
// cargó), así que el filtro no ofrecía opciones. Reponer acá si llega el dato.
const PERSONA_MULTI: { key: keyof DotacionFilters; distinctKey: keyof NonNullable<DotacionListResponse['distinctValues']>; label: string }[] = [
  { key: 'sexo', distinctKey: 'sexo', label: 'Sexo' },
  { key: 'situacionRevista', distinctKey: 'situacionRevista', label: 'Situación de Revista' },
  { key: 'reparticion', distinctKey: 'reparticion', label: 'Repartición (SIAL)' },
  { key: 'provincia', distinctKey: 'provincia', label: 'Provincia' },
  { key: 'localidad', distinctKey: 'localidad', label: 'Localidad' },
]

const SIGLAS_FILTERS: { key: keyof DotacionFilters; label: string }[] = [
  { key: 'universoTotalizador', label: 'Universo' },
  { key: 'tipoHospital', label: 'Tipo Hospital' },
  { key: 'monovalencia', label: 'Monovalencia' },
]

// Etiqueta legible de tipo de origen (R / TTR / null=normal).
function tipoOrigenLabel(v: string): string {
  if (v === 'R') return 'Reemplazante (R)'
  if (v === 'TTR') return 'Titular transitorio (TTR)'
  return v
}

// Columnas de la tabla. Puesto/especialidad muestran el nombre del catálogo
// (capitalizado). Se agregaron Cód. Registro; se quitaron Agrupador/Unificador.
const COLUMNS: { key: keyof DotacionRow; label: string; sortKey?: string; cap?: boolean }[] = [
  { key: 'codigoRol', label: 'Cód. SIAL', sortKey: 'codigoRol' },
  { key: 'cuil', label: 'CUIL', sortKey: 'cuil' },
  { key: 'nombreApellido', label: 'Apellido y Nombre', sortKey: 'nombreApellido' },
  { key: 'sigla', label: 'Repartición', sortKey: 'sigla' },
  { key: 'escalafon', label: 'Carrera', sortKey: 'escalafon' },
  { key: 'codigoRegistro', label: 'Cód. Registro' },
  { key: 'codigoCargo', label: 'Cód. Cargo', sortKey: 'codigoCargo' },
  { key: 'literalPuesto', label: 'Puesto', sortKey: 'literalPuesto', cap: true },
  { key: 'especialidad', label: 'Especialidad', sortKey: 'especialidad', cap: true },
  { key: 'regimen', label: 'Régimen' },
  { key: 'situacionRevista', label: 'Situación de Revista', sortKey: 'situacionRevista' },
  { key: 'reparticion', label: 'Repartición (SIAL)', sortKey: 'reparticion' },
  { key: 'sexo', label: 'Sexo', sortKey: 'sexo' },
  { key: 'edad', label: 'Edad', sortKey: 'edad' },
  { key: 'antiguedad', label: 'Antigüedad', sortKey: 'antiguedad' },
]

function getCsv(searchParams: URLSearchParams, key: string): string[] {
  const v = searchParams.get(key)
  return v ? v.split(',').filter(Boolean) : []
}

export function DotacionPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [kpisOpen, setKpisOpen] = useState(false)
  const [modulo, setModulo] = useState<'legacy' | 'msgc'>('legacy')
  // "Fichas" es una solapa propia, no un panel que reacciona al toque: se
  // junta todo en un borrador local y el Listado no se refresca hasta tocar
  // "Aplicar filtros".
  const [vista, setVista] = useState<'listado' | 'fichas'>('listado')
  // Hospital elegido en la ficha dedicada de arriba — dispara el panel de
  // números (Planta General / CPH / Jefaturas), equivalente al HOME viejo.
  const [hospitalPanel, setHospitalPanel] = useState<string | null>(null)
  // El resto de dimensiones (Sexo, Repartición, Puesto, etc.) quedan
  // colapsadas bajo "Más filtros" — uso ocasional, no la vía principal.
  const [masFiltrosOpen, setMasFiltrosOpen] = useState(false)
  const [groupByFichas, setGroupByFichas] = useState<Exclude<DotacionGroupByKey, 'sigla'>>('escalafon')
  const [draftFichas, setDraftFichas] = useState<Record<string, string[]> | null>(null)
  const [buscarFicha, setBuscarFicha] = useState('')
  const exportar = useExportDotacion()
  const { data: cortes } = useDotacionCortes()
  const mesCorte = searchParams.get('mesCorte') ?? ''

  const page = Number(searchParams.get('page') ?? '1')
  const sortBy = searchParams.get('sortBy') ?? undefined
  const sortDir = (searchParams.get('sortDir') as 'asc' | 'desc' | null) ?? 'asc'

  // Uniones (OR) ya fijadas — persistidas como JSON en el searchParam `grupos`.
  const grupos: GrupoDotacion[] = (() => {
    const raw = searchParams.get('grupos')
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as GrupoDotacion[]) : []
    } catch {
      return []
    }
  })()

  // Repartición ahora es multi-select (CSV, igual que el resto de filtros de
  // segmentación). El backend ya acepta `sigla` como lista (IN).
  const siglas = getCsv(searchParams, 'sigla')
  const escalafonId = getCsv(searchParams, 'escalafonId')
  const codigoRegistroId = getCsv(searchParams, 'codigoRegistroId')
  const modalidad = (searchParams.get('modalidad') ?? '') as '' | 'pof' | 'pou'
  const soloJefes = searchParams.get('soloJefes') === 'true'
  const codigoCargo = searchParams.get('codigoCargo') ?? ''
  const nombreApellido = searchParams.get('nombreApellido') ?? ''
  const cuil = searchParams.get('cuil') ?? ''
  const codigoRol = searchParams.get('codigoRol') ?? ''
  // S23-8: Área Programática / CeSAC / unidad fija. El combo de CeSAC se
  // acota a la AP elegida (cascada, igual que el boceto) — un solo id de AP
  // a la vez maneja esa cascada aunque el filtro en sí sea multi-select.
  const areaProgramaticaId = getCsv(searchParams, 'areaProgramaticaId')
  const cesacId = getCsv(searchParams, 'cesacId')
  const unidadFijaId = getCsv(searchParams, 'unidadFijaId')

  const nombreApellidoDeb = useDebounce(nombreApellido, 300)
  const cuilDeb = useDebounce(cuil, 300)
  const codigoCargoDeb = useDebounce(codigoCargo, 300)
  const codigoRolDeb = useDebounce(codigoRol, 300)

  function setParam(key: string, value: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value); else next.delete(key)
      next.delete('page')
      return next
    })
  }

  function setCsvParam(key: string, values: string[]) {
    setParam(key, values.join(','))
  }

  // Guarda la lista de grupos como JSON en la URL (o la borra si queda vacía).
  function setGrupos(next: GrupoDotacion[]) {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      if (next.length) params.set('grupos', JSON.stringify(next))
      else params.delete('grupos')
      params.delete('page')
      return params
    })
  }

  function quitarGrupo(index: number) {
    setGrupos(grupos.filter((_, i) => i !== index))
  }

  function setPage(p: number) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (p === 1) next.delete('page'); else next.set('page', String(p))
      return next
    }, { replace: true })
  }

  function handleSort(sortKey?: string) {
    if (!sortKey) return
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      const curSortBy = prev.get('sortBy')
      const curDir = prev.get('sortDir') ?? 'asc'
      const nextDir = curSortBy === sortKey && curDir === 'asc' ? 'desc' : 'asc'
      next.set('sortBy', sortKey)
      next.set('sortDir', nextDir)
      next.delete('page')
      return next
    })
  }

  const filters: DotacionFilters = {
    page, limit: LIMIT, sortBy, sortDir,
    ...(grupos.length && { grupos }),
    ...(siglas.length && { sigla: siglas }),
    ...(getCsv(searchParams, 'universoTotalizador').length && { universoTotalizador: getCsv(searchParams, 'universoTotalizador') }),
    ...(getCsv(searchParams, 'tipoHospital').length && { tipoHospital: getCsv(searchParams, 'tipoHospital') }),
    ...(getCsv(searchParams, 'monovalencia').length && { monovalencia: getCsv(searchParams, 'monovalencia') }),
    // Catálogo del cargo (multi-select combinable, por nombre / FK).
    ...(escalafonId.length && { escalafonId }),
    ...(modalidad && { modalidad }),
    ...(getCsv(searchParams, 'puestoNombre').length && { puestoNombre: getCsv(searchParams, 'puestoNombre') }),
    ...(getCsv(searchParams, 'especialidadNombre').length && { especialidadNombre: getCsv(searchParams, 'especialidadNombre') }),
    ...(getCsv(searchParams, 'grupoEspecialidad').length && { grupoEspecialidad: getCsv(searchParams, 'grupoEspecialidad') }),
    ...(codigoRegistroId.length && { codigoRegistroId }),
    ...(getCsv(searchParams, 'regimen').length && { regimen: getCsv(searchParams, 'regimen') }),
    ...(getCsv(searchParams, 'tipoOrigen').length && { tipoOrigen: getCsv(searchParams, 'tipoOrigen') }),
    ...(soloJefes && { soloJefes: true }),
    // Persona / ocupación.
    ...(getCsv(searchParams, 'sexo').length && { sexo: getCsv(searchParams, 'sexo') }),
    ...(getCsv(searchParams, 'situacionRevista').length && { situacionRevista: getCsv(searchParams, 'situacionRevista') }),
    ...(getCsv(searchParams, 'reparticion').length && { reparticion: getCsv(searchParams, 'reparticion') }),
    ...(getCsv(searchParams, 'especialidadCph').length && { especialidadCph: getCsv(searchParams, 'especialidadCph') }),
    ...(getCsv(searchParams, 'provincia').length && { provincia: getCsv(searchParams, 'provincia') }),
    ...(getCsv(searchParams, 'localidad').length && { localidad: getCsv(searchParams, 'localidad') }),
    ...(areaProgramaticaId.length && { areaProgramaticaId }),
    ...(cesacId.length && { cesacId }),
    ...(unidadFijaId.length && { unidadFijaId }),
    ...(codigoCargoDeb && { codigoCargo: codigoCargoDeb }),
    ...(nombreApellidoDeb && { nombreApellido: nombreApellidoDeb }),
    ...(cuilDeb && { cuil: cuilDeb }),
    ...(codigoRolDeb && { codigoRol: codigoRolDeb }),
    ...(searchParams.get('edadMin') && { edadMin: Number(searchParams.get('edadMin')) }),
    ...(searchParams.get('edadMax') && { edadMax: Number(searchParams.get('edadMax')) }),
    ...(searchParams.get('antiguedadMin') && { antiguedadMin: Number(searchParams.get('antiguedadMin')) }),
    ...(searchParams.get('antiguedadMax') && { antiguedadMax: Number(searchParams.get('antiguedadMax')) }),
    ...(searchParams.get('estado') && { estado: searchParams.get('estado') as string }),
    ...(mesCorte && { mesCorte }),
  }

  const { data, isLoading, isFetching, isError } = useDotacion(filters)
  const { data: hospitales } = useHospitales()
  const { data: escalafones } = useEscalafones(true)
  // S23-8: catálogo de Área Programática / CeSAC / unidad fija (S23-5).
  const { data: areasProgramaticas } = useAreasProgramaticas()
  const { data: unidadesFijas } = useUnidadesFijas()
  // Cascada: el combo de CeSAC muestra solo los de la 1ª AP elegida.
  const { data: apSeleccionada } = useAreaProgramatica(areaProgramaticaId[0])
  const apNombreToId = (nombre: string) => areasProgramaticas?.find((a) => a.nombre === nombre)?.id ?? ''
  const apIdToNombre = (id: string) => areasProgramaticas?.find((a) => a.id === id)?.nombre ?? id
  const cesacLabel = (c: { numero: number; barrio: string | null }) => `Nº ${c.numero}${c.barrio ? ` — ${c.barrio}` : ''}`
  const cesacOptions = apSeleccionada?.cesacs.map(cesacLabel) ?? []
  const cesacLabelToId = (label: string) => apSeleccionada?.cesacs.find((c) => cesacLabel(c) === label)?.id ?? ''
  const cesacIdToLabel = (id: string) => {
    const c = apSeleccionada?.cesacs.find((x) => x.id === id)
    return c ? cesacLabel(c) : id
  }
  const unidadFijaNombreToId = (nombre: string) => unidadesFijas?.find((u) => u.nombre === nombre)?.id ?? ''
  const unidadFijaIdToNombre = (id: string) => unidadesFijas?.find((u) => u.id === id)?.nombre ?? id
  const escalafonesOrdenados = [...(escalafones ?? [])].sort((a, b) =>
    escalafonLabel(a.nombre).localeCompare(escalafonLabel(b.nombre), 'es')
  )
  const codigosRegistro = data?.codigoRegistro ?? []

  const hasActiveFilters = Array.from(searchParams.keys()).some((k) => !['page', 'sortBy', 'sortDir'].includes(k))
  const estadoFilter = searchParams.get('estado') ?? ''

  // Multi-select de escalafón (por id; muestra el nombre). Independiente:
  // se puede elegir varios; el resto de filtros se combinan con AND.
  // Repartición multi-select: value = sigla, label = nombre legible del hospital.
  const reparticionOptions = (hospitales ?? []).map((h) => h.sigla)
  const reparticionLabelDeSigla = (s: string) => {
    const h = hospitales?.find((x) => x.sigla === s)
    return h ? hospitalLabel(h) : s
  }

  const escalafonOptions = escalafonesOrdenados.map((e) => escalafonLabel(e.nombre))
  const escalafonNombreToId = (nombre: string) =>
    escalafonesOrdenados.find((e) => escalafonLabel(e.nombre) === nombre)?.id ?? ''
  const escalafonIdToNombre = (id: string) => {
    const e = escalafonesOrdenados.find((x) => x.id === id)
    return e ? escalafonLabel(e.nombre) : id
  }

  // Panel "Fichas" — conteo por valor de la dimensión elegida, bajo los MISMOS
  // `filters` que ya tiene aplicado el Listado (uniones incluidas). Son los
  // filtros ya confirmados, no el borrador que se está armando en esta solapa.
  const { data: fichas, isFetching: isFetchingFichas } = useDotacionDesglose(groupByFichas, filters, { enabled: vista === 'fichas' })
  // Ficha dedicada de Hospital (siempre visible arriba de "Más filtros") —
  // consulta propia, independiente de groupByFichas.
  const { data: fichasHospital, isFetching: isFetchingFichasHospital } = useDotacionDesglose('sigla', filters, { enabled: vista === 'fichas' })

  useEffect(() => { setBuscarFicha('') }, [groupByFichas])

  // Todos los campos de DotacionFilters que puede tocar el panel de Fichas —
  // se usa para sacar la foto inicial del borrador y para aplicarlo entero.
  const CAMPOS_FICHAS = [...new Set(Object.values(FICHA_DIM_TO_FILTRO)), 'escalafonId'] as string[]

  function snapshotFiltrosFichas(): Record<string, string[]> {
    const snap: Record<string, string[]> = {}
    CAMPOS_FICHAS.forEach((campo) => { snap[campo] = getCsv(searchParams, campo) })
    return snap
  }

  // Entra a la solapa con un borrador inicializado desde lo ya aplicado — solo
  // al entrar desde afuera, no en cada click (si no, se perdería lo que se
  // viene marcando).
  function abrirFichas() {
    if (vista !== 'fichas') setDraftFichas(snapshotFiltrosFichas())
    setVista('fichas')
  }

  // Descarta el borrador sin tocar los filtros reales.
  function cancelarFichas() {
    setDraftFichas(null)
    setVista('listado')
  }

  // Vuelca el borrador a la URL en una sola actualización — recién ahí el
  // Listado (y el resto de la pantalla) ve los nuevos filtros.
  function aplicarFichas() {
    if (draftFichas) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        for (const campo of CAMPOS_FICHAS) {
          const valores = draftFichas[campo] ?? []
          if (valores.length) next.set(campo, valores.join(',')); else next.delete(campo)
        }
        next.delete('page')
        return next
      })
    }
    setDraftFichas(null)
    setVista('listado')
  }

  // ¿Este valor está marcado en el borrador (pendiente de aplicar)? — al
  // entrar a la solapa el borrador arranca igual a lo ya aplicado, así que
  // también sirve para mostrar lo que ya estaba filtrado.
  function fichaMarcada(dim: DotacionGroupByKey, value: string): boolean {
    if (!draftFichas) return false
    const valorFiltro = valorParaFiltro(value)
    if (dim === 'escalafon') return (draftFichas.escalafonId ?? []).includes(escalafonNombreToId(valorFiltro))
    const campo = FICHA_DIM_TO_FILTRO[dim]
    if (!campo) return false
    return (draftFichas[campo as string] ?? []).includes(valorFiltro)
  }

  function tocarFicha(value: string) {
    if (!draftFichas) return
    const valorFiltro = valorParaFiltro(value)
    const dim = groupByFichas
    const campo = dim === 'escalafon' ? 'escalafonId' : (FICHA_DIM_TO_FILTRO[dim] as string | undefined)
    if (!campo) return
    const valorReal = dim === 'escalafon' ? escalafonNombreToId(valorFiltro) : valorFiltro
    if (!valorReal) return
    setDraftFichas((prev) => {
      if (!prev) return prev
      const actuales = prev[campo] ?? []
      const siguiente = actuales.includes(valorReal) ? actuales.filter((v) => v !== valorReal) : [...actuales, valorReal]
      return { ...prev, [campo]: siguiente }
    })
  }

  // La ficha de Hospital hace dos cosas con el mismo click: (a) la marca en
  // el borrador, igual que cualquier otra dimensión (para que "Aplicar
  // filtros" también la sume si se quiere), y (b) siempre fija cuál es el
  // hospital que se está mirando en el panel de números de abajo.
  function tocarHospitalFicha(value: string) {
    setHospitalPanel(value)
    if (!draftFichas) return
    setDraftFichas((prev) => {
      if (!prev) return prev
      const actuales = prev.sigla ?? []
      const siguiente = actuales.includes(value) ? actuales.filter((v) => v !== value) : [...actuales, value]
      return { ...prev, sigla: siguiente }
    })
  }

  // Click en un número de cualquier nivel del árbol del panel por hospital:
  // va directo al Listado con el camino completo acumulado hasta ese nivel
  // (hospital + carrera + modalidad + ... lo que se haya abierto), ignorando
  // cualquier borrador de Fichas pendiente (mismo criterio de drill-down que
  // el HOME viejo).
  function irADrillHospital(filtrosArbol: DotacionFilters) {
    const crudo = toDotacionParams({ ...filtrosArbol, page: 1, limit: LIMIT })
    const params: Record<string, string> = {}
    for (const [k, v] of Object.entries(crudo)) {
      if (k === 'page' || k === 'limit' || k === 'sortBy' || k === 'sortDir' || k === 'skipDistinct') continue
      params[k] = String(v)
    }
    setSearchParams(params)
    setDraftFichas(null)
    setVista('listado')
  }

  // ¿El borrador difiere de lo ya aplicado? — habilita "Aplicar filtros".
  const hayCambiosFichas = draftFichas
    ? CAMPOS_FICHAS.some((campo) => {
        const actuales = getCsv(searchParams, campo)
        const nuevos = draftFichas[campo] ?? []
        return actuales.length !== nuevos.length || actuales.some((v) => !nuevos.includes(v))
      })
    : false

  // Etiqueta "codigo — literal" (ej. "24 — Residencias"): el código desambigua
  // literales repetidos (22 y 37 comparten "Nueva Carrera Prof. Hosp").
  const codigoRegistroLabel = (c: { codigo: string; nombre: string }) => `${c.codigo} — ${c.nombre}`
  const codigoRegistroOptions = codigosRegistro.map(codigoRegistroLabel)
  const codigoRegistroNombreToId = (label: string) => codigosRegistro.find((c) => codigoRegistroLabel(c) === label)?.id ?? ''
  const codigoRegistroIdToNombre = (id: string) => {
    const c = codigosRegistro.find((x) => x.id === id)
    return c ? codigoRegistroLabel(c) : id
  }

  // ¿Hay dimensiones de unión seteadas en el "grupo en edición" (filtros sueltos)?
  const hayDimensionEnEdicion = DIMENSIONES_UNION.some((k) => {
    if (k === 'modalidad') return Boolean(modalidad)
    if (k === 'sigla') return siglas.length > 0
    return getCsv(searchParams, k).length > 0
  })

  // Toma las dimensiones actuales (grupo en edición), las congela como una nueva
  // unión con etiquetas legibles para los chips, y limpia esos filtros sueltos
  // para armar el próximo grupo. Las búsquedas rápidas / rangos / solo jefes NO
  // se tocan (son filtros globales AND).
  function agregarUnion() {
    if (!hayDimensionEnEdicion) return
    const g: GrupoDotacion = {}
    const labels: string[] = []

    const addArr = (key: Exclude<keyof GrupoDotacion, 'labels' | 'modalidad'>, valores: string[], chip: (v: string) => string = (v) => v) => {
      if (valores.length) {
        g[key] = valores
        labels.push(valores.map(chip).join(' / '))
      }
    }

    addArr('sigla', siglas)
    addArr('universoTotalizador', getCsv(searchParams, 'universoTotalizador'), capitalizarEtiqueta)
    addArr('tipoHospital', getCsv(searchParams, 'tipoHospital'), capitalizarEtiqueta)
    addArr('monovalencia', getCsv(searchParams, 'monovalencia'), capitalizarEtiqueta)
    addArr('escalafonId', getCsv(searchParams, 'escalafonId'), escalafonIdToNombre)
    if (modalidad) { g.modalidad = modalidad; labels.push(modalidad === 'pof' ? 'POF' : 'POU') }
    addArr('puestoNombre', getCsv(searchParams, 'puestoNombre'), capitalizar)
    addArr('especialidadNombre', getCsv(searchParams, 'especialidadNombre'), capitalizar)
    addArr('grupoEspecialidad', getCsv(searchParams, 'grupoEspecialidad'))
    addArr('codigoRegistroId', getCsv(searchParams, 'codigoRegistroId'), codigoRegistroIdToNombre)
    addArr('regimen', getCsv(searchParams, 'regimen'))
    addArr('tipoOrigen', getCsv(searchParams, 'tipoOrigen'), tipoOrigenLabel)
    addArr('sexo', getCsv(searchParams, 'sexo'))
    addArr('situacionRevista', getCsv(searchParams, 'situacionRevista'))
    addArr('reparticion', getCsv(searchParams, 'reparticion'))
    addArr('especialidadCph', getCsv(searchParams, 'especialidadCph'))
    addArr('provincia', getCsv(searchParams, 'provincia'))
    addArr('localidad', getCsv(searchParams, 'localidad'))
    addArr('areaProgramaticaId', areaProgramaticaId, apIdToNombre)
    addArr('cesacId', cesacId, cesacIdToLabel)
    addArr('unidadFijaId', unidadFijaId, unidadFijaIdToNombre)
    g.labels = labels

    // Agrega el grupo y limpia las dimensiones sueltas en una sola actualización.
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      params.set('grupos', JSON.stringify([...grupos, g]))
      for (const k of DIMENSIONES_UNION) params.delete(k)
      params.delete('page')
      return params
    })
  }

  // Chips de "Filtros activos" para cada dimensión multi-valor — antes solo
  // mostraba sigla/grupos/estado/solo jefes, así que algo aplicado desde
  // Fichas (o desde el propio drawer) en cualquier otra dimensión quedaba sin
  // ninguna confirmación visual acá. labelFn solo cambia el texto mostrado; al
  // quitar se filtra sobre los valores CRUDOS (ids donde corresponda).
  function chipsPara(key: string, valores: string[], labelFn: (v: string) => string = (v) => v) {
    return valores.map((v) => ({
      key: `${key}:${v}`,
      label: v === DOTACION_SIN_DATO ? valorParaMostrar(v) : labelFn(v),
      onQuitar: () => setCsvParam(key, valores.filter((x) => x !== v)),
    }))
  }

  const chipsFiltrosMultiValor = [
    ...chipsPara('universoTotalizador', getCsv(searchParams, 'universoTotalizador'), capitalizarEtiqueta),
    ...chipsPara('tipoHospital', getCsv(searchParams, 'tipoHospital'), capitalizarEtiqueta),
    ...chipsPara('monovalencia', getCsv(searchParams, 'monovalencia'), capitalizarEtiqueta),
    ...chipsPara('escalafonId', escalafonId, escalafonIdToNombre),
    ...chipsPara('codigoRegistroId', codigoRegistroId, codigoRegistroIdToNombre),
    ...chipsPara('puestoNombre', getCsv(searchParams, 'puestoNombre'), capitalizar),
    ...chipsPara('especialidadNombre', getCsv(searchParams, 'especialidadNombre'), capitalizar),
    ...chipsPara('regimen', getCsv(searchParams, 'regimen')),
    ...chipsPara('tipoOrigen', getCsv(searchParams, 'tipoOrigen'), tipoOrigenLabel),
    ...chipsPara('sexo', getCsv(searchParams, 'sexo')),
    ...chipsPara('situacionRevista', getCsv(searchParams, 'situacionRevista')),
    ...chipsPara('reparticion', getCsv(searchParams, 'reparticion')),
    ...chipsPara('especialidadCph', getCsv(searchParams, 'especialidadCph')),
    ...chipsPara('provincia', getCsv(searchParams, 'provincia')),
    ...chipsPara('localidad', getCsv(searchParams, 'localidad')),
    ...chipsPara('areaProgramaticaId', areaProgramaticaId, apIdToNombre),
    ...chipsPara('cesacId', cesacId, cesacIdToLabel),
    ...chipsPara('unidadFijaId', unidadFijaId, unidadFijaIdToNombre),
  ]

  // Filtros escalares (un solo valor, no CSV) — modalidad + búsqueda rápida +
  // rangos de edad/antigüedad.
  const chipsFiltrosEscalares = [
    ...(modalidad ? [{ key: 'modalidad', label: modalidad === 'pof' ? 'Planta (POF)' : 'Guardia (POU)', onQuitar: () => setParam('modalidad', '') }] : []),
    ...(codigoCargo ? [{ key: 'codigoCargo', label: `Cód. Cargo: ${codigoCargo}`, onQuitar: () => setParam('codigoCargo', '') }] : []),
    ...(nombreApellido ? [{ key: 'nombreApellido', label: nombreApellido, onQuitar: () => setParam('nombreApellido', '') }] : []),
    ...(cuil ? [{ key: 'cuil', label: `CUIL: ${cuil}`, onQuitar: () => setParam('cuil', '') }] : []),
    ...(codigoRol ? [{ key: 'codigoRol', label: `Cód. SIAL: ${codigoRol}`, onQuitar: () => setParam('codigoRol', '') }] : []),
    ...(searchParams.get('edadMin') ? [{ key: 'edadMin', label: `Edad ≥ ${searchParams.get('edadMin')}`, onQuitar: () => setParam('edadMin', '') }] : []),
    ...(searchParams.get('edadMax') ? [{ key: 'edadMax', label: `Edad ≤ ${searchParams.get('edadMax')}`, onQuitar: () => setParam('edadMax', '') }] : []),
    ...(searchParams.get('antiguedadMin') ? [{ key: 'antiguedadMin', label: `Antigüedad ≥ ${searchParams.get('antiguedadMin')}`, onQuitar: () => setParam('antiguedadMin', '') }] : []),
    ...(searchParams.get('antiguedadMax') ? [{ key: 'antiguedadMax', label: `Antigüedad ≤ ${searchParams.get('antiguedadMax')}`, onQuitar: () => setParam('antiguedadMax', '') }] : []),
  ]

  function renderCell(row: DotacionRow, col: (typeof COLUMNS)[number]) {
    const raw = row[col.key]
    if (raw === null || raw === undefined || raw === '') return '—'
    return col.cap ? capitalizar(String(raw)) : raw
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Solapas: Listado (la tabla) vs Fichas (armar filtros por conteo, sin
          que la tabla reaccione hasta tocar "Aplicar filtros") — arriba de
          todo, mismo patrón que el resto de las pantallas con solapas
          (ver ConcursosCphPage). */}
      <div className="flex gap-1 border-b border-gray-200">
        {/* Módulo selector */}
        <button
          onClick={() => setModulo('legacy')}
          className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
            modulo === 'legacy' ? 'border-secondary text-secondary' : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Sistema
        </button>
        <button
          onClick={() => setModulo('msgc')}
          className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
            modulo === 'msgc' ? 'border-secondary text-secondary' : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          MSGC
          <span className="ml-1.5 text-[10px] bg-secondary/20 text-secondary px-1.5 py-0.5 rounded-full font-bold">NUEVO</span>
        </button>
        {modulo === 'legacy' && (
          <>
            <div className="w-px h-6 self-center bg-gray-200 mx-1" />
            <button
              onClick={cancelarFichas}
              className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
                vista === 'listado' ? 'border-navy text-navy' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Listado
            </button>
            <button
              onClick={abrirFichas}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
                vista === 'fichas' ? 'border-navy text-navy' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Squares2X2Icon className="w-4 h-4" />
              Fichas
            </button>
          </>
        )}
      </div>

      {/* Panel MSGC — completamente independiente del flujo legacy */}
      {modulo === 'msgc' && <PanelMsgc />}

      {modulo === 'legacy' && (<>
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-primary text-xl font-bold text-gray-900">Dotación</h1>
          <div className="flex items-center gap-2 mt-1">
            <label className="text-xs text-gray-500">Fecha de corte:</label>
            <select
              value={mesCorte}
              onChange={(e) => setParam('mesCorte', e.target.value)}
              className="h-7 px-2 border border-gray-300 rounded text-xs focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
            >
              <option value="">Actual (hoy)</option>
              {cortes?.map((c) => (
                <option key={c.mes} value={c.mes}>{formatMesLargo(c.mes)}</option>
              ))}
            </select>
            {mesCorte && (
              <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 text-xs px-2 py-0.5 rounded-full font-medium">
                📸 Foto al cierre de {formatMesLargo(mesCorte)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {vista === 'listado' && (
            <>
              <button
                onClick={() => setKpisOpen(true)}
                className="inline-flex items-center gap-1.5 bg-secondary text-white text-sm font-semibold px-3 py-2 rounded hover:bg-secondary-dark transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zm6-4a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zm6-3a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" />
                </svg>
                KPIs
              </button>
              <button
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 bg-navy text-white text-sm font-semibold px-3 py-2 rounded hover:bg-navy/80 transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L13 10.414V17a1 1 0 01-.553.894l-4 2A1 1 0 017 19v-8.586L3.293 6.707A1 1 0 013 6V3z" clipRule="evenodd" />
                </svg>
                Búsqueda avanzada
                {hasActiveFilters && (
                  <span className="bg-white/30 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                    {Array.from(searchParams.keys()).filter((k) => !['page','sortBy','sortDir'].includes(k)).length}
                  </span>
                )}
              </button>

              <div className="w-px h-6 bg-gray-200" />
            </>
          )}

          <button
            onClick={() => exportar.mutate(filters)}
            disabled={exportar.isPending}
            className="inline-flex items-center gap-1.5 btn-outline text-sm py-2 disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v3.586l-1.293-1.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V8z" clipRule="evenodd" />
            </svg>
            {exportar.isPending ? 'Exportando...' : 'Exportar'}
          </button>
        </div>
      </div>

      {/* Solapa "Fichas" — elegís un hospital y aparece su panel de números
          (equivalente al HOME viejo). El resto de dimensiones (Sexo, Puesto,
          etc.) quedan colapsadas bajo "Más filtros", con el borrador+Aplicar
          de siempre: tocar no reacciona en el Listado hasta confirmar. */}
      {vista === 'fichas' && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex-1 flex flex-col overflow-y-auto min-h-0 space-y-4">
          <section>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Elegí un hospital</p>
            {(fichasHospital?.rows ?? []).length === 0 ? (
              <p className="text-sm text-gray-400">Sin datos para los filtros ya aplicados.</p>
            ) : (
              <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 ${isFetchingFichasHospital ? 'opacity-60' : ''}`}>
                {(fichasHospital?.rows ?? []).map((row) => {
                  const marcada = fichaMarcada('sigla', row.value)
                  const esElegido = hospitalPanel === row.value
                  return (
                    <button
                      key={row.value}
                      onClick={() => tocarHospitalFicha(row.value)}
                      title={marcada ? 'Marcada para aplicar — tocá de nuevo para quitarla' : undefined}
                      className={`text-left rounded-lg px-4 py-3 border transition-colors ${
                        esElegido
                          ? 'bg-secondary/10 border-secondary ring-1 ring-secondary'
                          : marcada
                            ? 'bg-secondary/5 border-secondary/50'
                            : 'bg-gray-50 border-gray-200 hover:border-secondary hover:bg-secondary/5'
                      }`}
                    >
                      <p className="text-xs font-medium text-gray-500 truncate flex items-center gap-1.5">
                        {marcada && <span className="text-secondary">✓</span>}
                        {row.value}
                      </p>
                      <p className="text-xl font-bold text-gray-900 tabular-nums">{row.total.toLocaleString('es-AR')}</p>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {hospitalPanel && (
            <section className="border-t border-gray-100 pt-4">
              <DotacionHospitalPanel
                sigla={hospitalPanel}
                filters={{ ...filters, sigla: [hospitalPanel] }}
                escalafonNombreToId={escalafonNombreToId}
                onDrill={irADrillHospital}
              />
            </section>
          )}

          <section className="border-t border-gray-100 pt-3">
            <button
              onClick={() => setMasFiltrosOpen((v) => !v)}
              className="text-xs font-semibold text-gray-500 hover:text-gray-700 flex items-center gap-1"
            >
              {masFiltrosOpen ? '▾' : '▸'} Más filtros (Sexo, Repartición, Puesto, etc.)
            </button>

            {masFiltrosOpen && (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {DOTACION_GROUP_BY_OPTIONS.filter((o) => o.key !== 'sigla').map((o) => (
                    <button
                      key={o.key}
                      onClick={() => setGroupByFichas(o.key)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        groupByFichas === o.key
                          ? 'bg-secondary border-secondary text-white'
                          : 'bg-white border-gray-300 text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    Fichas — {DOTACION_GROUP_BY_OPTIONS.find((o) => o.key === groupByFichas)?.label}
                  </p>
                  <input
                    type="text"
                    value={buscarFicha}
                    onChange={(e) => setBuscarFicha(e.target.value)}
                    placeholder="Buscar..."
                    className="h-8 px-2.5 w-36 border border-gray-300 rounded text-xs focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                  />
                </div>

                {(() => {
                  const q = buscarFicha.trim().toLowerCase()
                  const rows = (fichas?.rows ?? []).filter((row) => !q || row.value.toLowerCase().includes(q))
                  if (rows.length === 0) {
                    return (
                      <p className="text-sm text-gray-400">
                        {q ? 'Ninguna ficha coincide con la búsqueda.' : 'Sin datos para los filtros ya aplicados.'}
                      </p>
                    )
                  }
                  return (
                    <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-64 overflow-y-auto pr-1 ${isFetchingFichas ? 'opacity-60' : ''}`}>
                      {rows.map((row) => {
                        // "Sin dato" es una etiqueta que le pone el backend a los
                        // NULL de esta dimensión (ver getDotacionDesgloseService) —
                        // no es un valor real de la base, así que no hay forma de
                        // filtrar por él directo (buildConditions ya lo traduce a
                        // IS NULL, ver DOTACION_SIN_DATO) — se ve igual que el resto.
                        const marcada = fichaMarcada(groupByFichas, row.value)
                        return (
                          <button
                            key={row.value}
                            onClick={() => tocarFicha(row.value)}
                            title={marcada ? 'Marcada para aplicar — tocá de nuevo para quitarla' : undefined}
                            className={`text-left rounded-lg px-4 py-3 border transition-colors ${
                              marcada
                                ? 'bg-secondary/10 border-secondary ring-1 ring-secondary'
                                : 'bg-gray-50 border-gray-200 hover:border-secondary hover:bg-secondary/5'
                            }`}
                          >
                            <p className="text-xs font-medium text-gray-500 truncate flex items-center gap-1.5">
                              {marcada && <span className="text-secondary">✓</span>}
                              {row.value}
                            </p>
                            <p className="text-xl font-bold text-gray-900 tabular-nums">{row.total.toLocaleString('es-AR')}</p>
                          </button>
                        )
                      })}
                    </div>
                  )
                })()}
              </div>
            )}
          </section>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
            <button onClick={cancelarFichas} className="btn-outline text-sm">
              Cancelar
            </button>
            <button
              onClick={aplicarFichas}
              disabled={!hayCambiosFichas}
              className="inline-flex items-center gap-1.5 bg-secondary text-white text-sm font-semibold px-4 py-2 rounded hover:bg-secondary-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Aplicar filtros
            </button>
          </div>
        </div>
      )}

      {/* Indicador de filtros activos — todas las dimensiones (incluidas las
          que se aplican desde el panel "Fichas"), no solo sigla/uniones. */}
      {vista === 'listado' && hasActiveFilters && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 px-4 py-2 flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-500 shrink-0">Filtros activos</span>
          {grupos.length > 0 && (
            <span className="inline-flex items-center gap-1 bg-secondary/10 text-secondary text-xs px-2 py-0.5 rounded-full">
              {grupos.length} {grupos.length === 1 ? 'unión' : 'uniones'} (O)
              <button onClick={() => setGrupos([])} className="hover:text-danger">×</button>
            </span>
          )}
          {estadoFilter && (
            <span className="inline-flex items-center gap-1 bg-secondary/10 text-secondary text-xs px-2 py-0.5 rounded-full">
              {estadoFilter}
              <button onClick={() => setParam('estado', '')} className="hover:text-danger">×</button>
            </span>
          )}
          {siglas.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 bg-secondary/10 text-secondary text-xs px-2 py-0.5 rounded-full">
              {s}
              <button onClick={() => setCsvParam('sigla', siglas.filter((x) => x !== s))} className="hover:text-danger">×</button>
            </span>
          ))}
          {soloJefes && (
            <span className="inline-flex items-center gap-1 bg-secondary/10 text-secondary text-xs px-2 py-0.5 rounded-full">
              Solo jefes
              <button onClick={() => setParam('soloJefes', '')} className="hover:text-danger">×</button>
            </span>
          )}
          {[...chipsFiltrosMultiValor, ...chipsFiltrosEscalares].map((chip) => (
            <span key={chip.key} className="inline-flex items-center gap-1 bg-secondary/10 text-secondary text-xs px-2 py-0.5 rounded-full">
              {chip.label}
              <button onClick={chip.onQuitar} className="hover:text-danger">×</button>
            </span>
          ))}
          <button onClick={() => setSearchParams({})} className="ml-auto text-xs text-danger hover:underline">
            Limpiar todo
          </button>
        </div>
      )}

      {vista === 'listado' && (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex-1 flex flex-col overflow-hidden min-h-0">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando dotación...</p>}
        {isError && <p className="p-6 text-sm text-danger">No se pudo cargar el listado de dotación.</p>}

        {!isLoading && !isError && data && (
          <>
            <div className="flex-1 overflow-auto min-h-0">
              {data.rows.length === 0 ? (
                <p className="p-6 text-sm text-gray-400 text-center">Sin registros para los filtros seleccionados.</p>
              ) : (
                <table className={`w-full text-sm border-separate border-spacing-0 ${isFetching ? 'opacity-60' : ''}`}>
                  <thead className="bg-navy text-white text-left sticky top-0 z-10">
                    <tr>
                      {COLUMNS.map((col) => (
                        <th
                          key={col.key}
                          onClick={() => handleSort(col.sortKey)}
                          className={`px-3 py-2.5 font-semibold whitespace-nowrap select-none ${col.sortKey ? 'cursor-pointer hover:bg-navy/80' : ''}`}
                        >
                          <div className="flex items-center gap-1">
                            {col.label}
                            {col.sortKey && sortBy === col.sortKey && <span>{sortDir === 'asc' ? '▲' : '▼'}</span>}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.rows.map((row, idx) => (
                      <tr key={`${row.cuil}-${row.codigoRol}-${idx}`} className="hover:bg-gray-50">
                        {COLUMNS.map((col) => (
                          <td key={col.key} className="px-3 py-1.5 whitespace-nowrap text-gray-800">
                            {renderCell(row, col)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
              <span>
                Mostrando {data.rows.length} de {data.total.toLocaleString('es-AR')} — página {data.page} de {data.pages || 1}
              </span>
              <div className="flex gap-2">
                <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
                <button className="btn-outline" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Siguiente</button>
              </div>
            </div>
          </>
        )}
      </div>
      )}

      {/* Modal KPIs */}
      {kpisOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4" onClick={() => setKpisOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 sticky top-0 bg-white z-10">
              <h2 className="font-primary text-base font-bold text-gray-900">KPIs de Dotación</h2>
              <button onClick={() => setKpisOpen(false)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>
            <div className="p-5">
              <DotacionKpisPanel
                sigla={siglas[0] ?? ''}
                onFilterSigla={(s) => { setCsvParam('sigla', s ? [s] : []); setKpisOpen(false) }}
                estado={estadoFilter}
                onFilterEstado={(e) => { setParam('estado', e); setKpisOpen(false) }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Drawer búsqueda avanzada */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawerOpen(false)} />
          <div className="relative bg-white w-full max-w-sm h-full shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <h2 className="font-primary text-base font-bold text-gray-900">Búsqueda avanzada</h2>
              <button onClick={() => setDrawerOpen(false)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-5">

              {/* Uniones (OR): grupos ya fijados + acción para fijar el actual */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Uniones (O)</p>
                  <button
                    type="button"
                    onClick={agregarUnion}
                    disabled={!hayDimensionEnEdicion}
                    title="Fijar los filtros de abajo como una unión (OR) y empezar otra combinación"
                    className="h-8 px-3 rounded border border-secondary text-secondary text-xs font-semibold hover:bg-secondary/5 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    + Unión
                  </button>
                </div>
                {grupos.length === 0 ? (
                  <p className="text-xs text-gray-400">
                    Combiná filtros abajo y tocá <span className="font-semibold">+ Unión</span> para
                    sumar un conjunto. Los conjuntos se unen con O (ej. “psicólogos del Hospital A” O “enfermeros del Hospital B”).
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {grupos.map((g, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-full bg-secondary/15 px-2.5 py-1 text-xs font-medium text-secondary"
                      >
                        {(g.labels && g.labels.length ? g.labels.join(' · ') : 'Filtro')}
                        <button
                          type="button"
                          onClick={() => quitarGrupo(i)}
                          className="ml-0.5 hover:text-secondary/60"
                          aria-label="Quitar unión"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Repartición</p>
                <MultiSelectDropdown
                  label="Reparticiones"
                  value={siglas}
                  options={reparticionOptions}
                  onChange={(v) => setCsvParam('sigla', v)}
                  formatOption={reparticionLabelDeSigla}
                />
                <div className="space-y-2 mt-2">
                  {SIGLAS_FILTERS.map(({ key, label }) => (
                    <MultiSelectDropdown
                      key={key}
                      label={label}
                      value={getCsv(searchParams, key)}
                      options={data?.siglasDistinctValues?.[key as 'universoTotalizador' | 'tipoHospital' | 'monovalencia'] ?? []}
                      onChange={(v) => setCsvParam(key, v)}
                      formatOption={capitalizarEtiqueta}
                    />
                  ))}
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Cargo</p>
                <div className="space-y-2">
                  {/* Carrera (multi, por id mostrando nombre) */}
                  <MultiSelectDropdown
                    label="Carrera"
                    value={escalafonId.map(escalafonIdToNombre)}
                    options={escalafonOptions}
                    onChange={(nombres) => setCsvParam('escalafonId', nombres.map(escalafonNombreToId).filter(Boolean))}
                  />
                  {/* Modalidad (única) */}
                  <select
                    value={modalidad}
                    onChange={(e) => setParam('modalidad', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                  >
                    <option value="">Todas las modalidades</option>
                    <option value="pof">Planta (POF)</option>
                    <option value="pou">Guardia (POU)</option>
                  </select>
                  {/* Código de registro (multi, por id mostrando nombre) */}
                  <MultiSelectDropdown
                    label="Código de registro"
                    value={codigoRegistroId.map(codigoRegistroIdToNombre)}
                    options={codigoRegistroOptions}
                    onChange={(nombres) => setCsvParam('codigoRegistroId', nombres.map(codigoRegistroNombreToId).filter(Boolean))}
                  />
                  {/* Puesto / especialidad por NOMBRE (buscables sobre todo el
                      catálogo — se acotan solos según lo ya elegido vía distinct) */}
                  {CARGO_MULTI.map(({ key, distinctKey, label }) => (
                    <MultiSelectDropdown
                      key={key}
                      label={label}
                      value={getCsv(searchParams, key)}
                      options={data?.distinctValues?.[distinctKey] ?? []}
                      onChange={(v) => setCsvParam(key, v)}
                      formatOption={distinctKey === 'tipoOrigen' ? tipoOrigenLabel : distinctKey === 'puesto' || distinctKey === 'especialidad' ? capitalizar : undefined}
                    />
                  ))}
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Personal</p>
                <div className="space-y-2">
                  {/* Solo jefes (toggle) */}
                  <button
                    type="button"
                    onClick={() => setParam('soloJefes', soloJefes ? '' : 'true')}
                    className={`w-full h-10 px-3 rounded border text-sm font-semibold transition-colors ${
                      soloJefes
                        ? 'bg-yellow-100 border-yellow-300 text-yellow-800'
                        : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    👔 Solo jefes
                  </button>
                  {PERSONA_MULTI.map(({ key, distinctKey, label }) => (
                    <MultiSelectDropdown
                      key={key}
                      label={label}
                      value={getCsv(searchParams, key)}
                      options={data?.distinctValues?.[distinctKey] ?? []}
                      onChange={(v) => setCsvParam(key, v)}
                    />
                  ))}
                </div>
              </section>

              {/* S23-8: Área Programática / CeSAC / estructura fija (S23-5/S23-6) */}
              <section className="border border-secondary/30 rounded-lg p-3 bg-secondary/5">
                <p className="text-xs font-semibold text-secondary uppercase tracking-wide mb-2">Área Programática / CeSAC</p>
                <div className="space-y-2">
                  <MultiSelectDropdown
                    label="Área Programática"
                    value={areaProgramaticaId.map(apIdToNombre)}
                    options={(areasProgramaticas ?? []).map((a) => a.nombre)}
                    onChange={(nombres) => setCsvParam('areaProgramaticaId', nombres.map(apNombreToId).filter(Boolean))}
                    formatOption={capitalizarEtiqueta}
                  />
                  <MultiSelectDropdown
                    label="CeSAC"
                    value={cesacId.map(cesacIdToLabel)}
                    options={cesacOptions}
                    onChange={(labels) => setCsvParam('cesacId', labels.map(cesacLabelToId).filter(Boolean))}
                    formatOption={capitalizarEtiqueta}
                  />
                  <p className="text-[11px] text-gray-400">CeSAC se acota a la primera Área Programática elegida.</p>
                  <MultiSelectDropdown
                    label="Unidad fija (CEMAR / COI / Red Odonto)"
                    value={unidadFijaId.map(unidadFijaIdToNombre)}
                    options={(unidadesFijas ?? []).map((u) => u.nombre)}
                    onChange={(nombres) => setCsvParam('unidadFijaId', nombres.map(unidadFijaNombreToId).filter(Boolean))}
                    formatOption={capitalizarEtiqueta}
                  />
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Búsqueda rápida</p>
                <div className="space-y-2">
                  <input type="text" value={codigoCargo} placeholder="Cód. Cargo"
                    onChange={(e) => setParam('codigoCargo', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                  <input type="text" value={nombreApellido} placeholder="Nombre / Apellido"
                    onChange={(e) => setParam('nombreApellido', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                  <input type="text" value={cuil} placeholder="CUIL"
                    onChange={(e) => setParam('cuil', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                  <input type="text" value={codigoRol} placeholder="Cód. SIAL"
                    onChange={(e) => setParam('codigoRol', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Edad</p>
                <div className="flex gap-2">
                  <input type="number" placeholder="Mín" min={0} max={120}
                    value={searchParams.get('edadMin') ?? ''}
                    onChange={(e) => setParam('edadMin', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                  <input type="number" placeholder="Máx" min={0} max={120}
                    value={searchParams.get('edadMax') ?? ''}
                    onChange={(e) => setParam('edadMax', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Antigüedad (años)</p>
                <div className="flex gap-2">
                  <input type="number" placeholder="Mín" min={0}
                    value={searchParams.get('antiguedadMin') ?? ''}
                    onChange={(e) => setParam('antiguedadMin', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                  <input type="number" placeholder="Máx" min={0}
                    value={searchParams.get('antiguedadMax') ?? ''}
                    onChange={(e) => setParam('antiguedadMax', e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary" />
                </div>
              </section>
            </div>

            <div className="px-4 py-3 border-t border-gray-200 flex gap-2">
              {hasActiveFilters && (
                <button onClick={() => setSearchParams({})} className="flex-1 btn-outline text-danger border-danger hover:bg-danger/5">
                  Limpiar filtros
                </button>
              )}
              <button onClick={() => setDrawerOpen(false)} className="flex-1 btn-primary">
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}
      </>)}
    </div>
  )
}
