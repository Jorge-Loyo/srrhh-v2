import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '@/shared/lib/utils'
import {
  useSesionCargos,
  useItemsCargos,
  descargarCsvCargos,
  ITEMS_POR_PAGINA_CARGOS,
  LABEL_CATEGORIA_CARGOS,
  CATEGORIAS_GRAVES,
  CATEGORIAS_NO_GRAVES,
  GRAVES,
  type CategoriaCargos,
  type ItemCargos,
  type ResumenLado,
} from '../hooks/useCargosVerificacion'

type Agrupacion = 'sigla' | 'acronimo' | 'carrera'

const nf = new Intl.NumberFormat('es-AR')
const fmtN = (n: number | undefined) => nf.format(n ?? 0)

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
}

function Diferencia({ excel, sistema }: { excel: number; sistema: number }) {
  const d = sistema - excel
  if (d === 0) return <span className="text-gray-400">0</span>
  return <span className={d > 0 ? 'text-blue-700' : 'text-orange-700'}>{d > 0 ? `+${fmtN(d)}` : fmtN(d)}</span>
}

function TarjetaResumen({ titulo, sistema, excel, nota }: { titulo: string; sistema: number; excel: number; nota?: string }) {
  return (
    <div className="bg-white rounded-lg shadow-sm p-4">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{titulo}</p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <div>
          <p className="text-[11px] text-gray-400">Sistema</p>
          <p className="font-semibold text-gray-900">{fmtN(sistema)}</p>
        </div>
        <div>
          <p className="text-[11px] text-gray-400">Excel</p>
          <p className="font-semibold text-gray-900">{fmtN(excel)}</p>
        </div>
        <div>
          <p className="text-[11px] text-gray-400">Diferencia</p>
          <p className="font-semibold"><Diferencia excel={excel} sistema={sistema} /></p>
        </div>
      </div>
      {nota && <p className="text-[11px] text-gray-400 mt-2">{nota}</p>}
    </div>
  )
}

function columnas(cat: CategoriaCargos): string[] {
  switch (cat) {
    case 'pers_solo_excel':
    case 'pers_solo_sistema':
      return ['ID SIAL Rol', 'Persona', 'Sigla', 'Puesto', 'Situación de revista', 'Código de cargo']
    case 'id_otro_cargo':
      return ['ID SIAL Rol', 'Sigla', 'Código en el sistema', 'Códigos en el Excel']
    case 'ret_sin_sistema':
      return ['ID SIAL Rol', 'Persona', 'Sigla', 'Puesto', 'Código en el Excel', 'Código en el sistema', 'Motivo']
    case 'dif_revista':
      return ['ID SIAL Rol', 'Persona', 'Sigla', 'Revista Excel', 'Revista sistema']
    case 'dif_puesto':
      return ['ID SIAL Rol', 'Sigla', 'Puesto Excel', 'Puesto sistema']
    default:
      return ['Código de cargo', 'Sigla', 'Excel', 'Sistema', 'Motivo']
  }
}

function descLado(l?: { estado?: string; situacion?: string; efector?: string; codigoRegistro?: string }): string {
  if (!l) return '—'
  const partes = [l.estado, l.situacion, l.efector, l.codigoRegistro].filter(Boolean)
  return partes.length ? partes.join(' / ') : '—'
}

function celdas(cat: CategoriaCargos, it: ItemCargos): string[] {
  const p = it.payload ?? {}
  switch (cat) {
    case 'pers_solo_excel':
    case 'pers_solo_sistema':
      return [
        fmt(p.idSialRol ?? it.clave),
        fmt(p.nombre ?? p.cuil),
        fmt(p.sigla),
        fmt(p.puesto ?? p.excel?.puesto ?? p.sistema?.puesto),
        fmt(p.revista),
        fmt(p.codigoExcel ?? p.codigoSistema),
      ]
    case 'id_otro_cargo':
      return [fmt(p.idSialRol ?? it.clave), fmt(p.sigla), fmt(p.codigoSistema), fmt(p.codigosExcel?.join(', '))]
    case 'ret_sin_sistema':
      return [
        fmt(p.idSialRol ?? it.clave),
        fmt(p.nombre ?? p.cuil),
        fmt(p.sigla),
        fmt(p.puesto),
        fmt(p.codigoExcel),
        fmt(p.codigoSistema),
        fmt(it.motivo),
      ]
    case 'dif_revista':
      return [
        fmt(p.idSialRol ?? it.clave),
        fmt(p.nombre ?? p.cuil),
        fmt(p.sigla),
        fmt(p.excel?.revista),
        fmt(p.sistema?.revista ?? p.sistema?.raw),
      ]
    case 'dif_puesto':
      return [fmt(p.idSialRol ?? it.clave), fmt(p.sigla), fmt(p.excel?.puesto), fmt(p.sistema?.puesto)]
    default:
      return [
        fmt(p.codigoExcel ?? p.codigoSistema ?? it.clave),
        fmt(p.sigla),
        descLado(p.excel),
        descLado(p.sistema),
        fmt(it.motivo) + (p.posibleRenombre ? ` (posible renombre de ${fmt(p.codigoAnterior)})` : ''),
      ]
  }
}

function TablaTotales({ desglose }: { desglose: Record<string, { excel: ResumenLado; sistema: ResumenLado }> }) {
  const filas = useMemo(
    () =>
      Object.entries(desglose)
        .map(([clave, v]) => ({ clave, ...v, dif: Math.abs(v.sistema.vigentes - v.excel.vigentes) }))
        .sort((a, b) => b.dif - a.dif || a.clave.localeCompare(b.clave)),
    [desglose],
  )
  const encabezados = [
    'Clave',
    'Vigentes sist.',
    'Vigentes Excel',
    'Dif.',
    'Ocupados sist.',
    'Ocupados Excel',
    'Dif.',
    'Vacantes sist.',
    'Vacantes Excel',
    'Dif.',
  ]
  return (
    <div className="overflow-auto max-h-96 border border-gray-100 rounded">
      <table className="w-full text-xs border-collapse">
        <thead className="sticky top-0 bg-gray-50">
          <tr className="border-b border-gray-200">
            {encabezados.map((h, i) => (
              <th key={i} className={`px-3 py-2 text-xs font-semibold text-gray-600 ${i === 0 ? 'text-left' : 'text-right'}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="border-b border-gray-100 hover:bg-gray-50">
              <td className="px-3 py-1.5 font-mono text-gray-700">{f.clave || '—'}</td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.sistema.vigentes)}</td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.excel.vigentes)}</td>
              <td className="px-3 py-1.5 text-right"><Diferencia excel={f.excel.vigentes} sistema={f.sistema.vigentes} /></td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.sistema.ocupados)}</td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.excel.ocupados)}</td>
              <td className="px-3 py-1.5 text-right"><Diferencia excel={f.excel.ocupados} sistema={f.sistema.ocupados} /></td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.sistema.vacantes)}</td>
              <td className="px-3 py-1.5 text-right">{fmtN(f.excel.vacantes)}</td>
              <td className="px-3 py-1.5 text-right"><Diferencia excel={f.excel.vacantes} sistema={f.sistema.vacantes} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function CargosReportePage() {
  const { sesionId } = useParams<{ sesionId: string }>()
  const { data: sesion, isLoading, isError, error } = useSesionCargos(sesionId)
  const [agrupacion, setAgrupacion] = useState<Agrupacion>('sigla')
  const [categoria, setCategoria] = useState<CategoriaCargos | null>(null)
  const [sigla, setSigla] = useState('')
  const [acronimo, setAcronimo] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [q, setQ] = useState('')
  const [offset, setOffset] = useState(0)
  const [exportando, setExportando] = useState(false)
  const [errorExport, setErrorExport] = useState('')

  const informe = sesion?.informe ?? null
  const completado = sesion?.estado === 'completado' && !!informe

  const categoriaActiva: CategoriaCargos | null = useMemo(() => {
    if (categoria) return categoria
    if (!informe) return null
    const todas = [...CATEGORIAS_GRAVES, ...CATEGORIAS_NO_GRAVES]
    return todas.find((c) => (informe.categorias[c]?.cantidad ?? 0) > 0) ?? todas[0]
  }, [categoria, informe])

  const { data: items, isFetching } = useItemsCargos(
    sesionId,
    { categoria: categoriaActiva ?? undefined, sigla, acronimo, q, offset },
    completado,
  )

  const siglas = useMemo(() => Object.keys(informe?.desgloses.sigla ?? {}).sort(), [informe])
  const acronimos = useMemo(() => Object.keys(informe?.desgloses.acronimo ?? {}).sort(), [informe])

  if (isLoading) return <p className="text-sm text-gray-400">Cargando...</p>
  if (isError || !sesion) {
    return (
      <div className="space-y-3">
        <Link to="/actualizadores" className="text-sm text-blue-600 hover:underline">← Volver a Actualizadores</Link>
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">
          {isError ? getApiErrorMessage(error) : 'No se encontró la sesión.'}
        </div>
      </div>
    )
  }

  const archivo = sesion.archivos[0]?.filename ?? 'Seguimiento de Cargos'
  const fecha = new Date(sesion.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })

  function elegirCategoria(c: CategoriaCargos) {
    setCategoria(c)
    setOffset(0)
  }

  async function handleExportar() {
    if (!sesionId || !categoriaActiva) return
    setErrorExport('')
    setExportando(true)
    try {
      await descargarCsvCargos(sesionId, { categoria: categoriaActiva, sigla, acronimo })
    } catch (err) {
      setErrorExport(getApiErrorMessage(err))
    } finally {
      setExportando(false)
    }
  }

  const total = items?.total ?? 0
  const cols = categoriaActiva ? columnas(categoriaActiva) : []

  return (
    <div className="space-y-6">
      <div>
        <Link to="/actualizadores" className="text-sm text-blue-600 hover:underline">← Volver a Actualizadores</Link>
        <h1 className="font-primary text-2xl font-bold text-gray-900 mt-2">Verificación de cargos</h1>
        <p className="text-sm text-gray-500 mt-1">
          <span className="font-mono">{archivo}</span> · {fecha}
        </p>
        <p className="text-xs text-gray-500 mt-1">Reporte de solo lectura: no modifica cargos, actividades ni concursos.</p>
      </div>

      {sesion.estado === 'procesando' && (
        <div className="bg-white rounded-lg shadow-sm p-6 flex items-center gap-3">
          <span className="inline-block w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin" />
          <p className="text-sm text-gray-700">Analizando el Excel, puede tardar un minuto…</p>
        </div>
      )}

      {sesion.estado === 'error' && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">
          No se pudo analizar el Excel{sesion.errorMsg ? `: ${sesion.errorMsg}` : '.'}
        </div>
      )}

      {completado && informe && (
        <>
          {informe.avisos.length > 0 && (
            <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-xs px-3 py-2 rounded space-y-0.5">
              {informe.avisos.map((a, i) => <p key={i}>{a}</p>)}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <TarjetaResumen titulo="Cargos vigentes" sistema={informe.totales.sistema.vigentes} excel={informe.totales.excel.vigentes} />
            <TarjetaResumen titulo="Ocupados" sistema={informe.totales.sistema.ocupados} excel={informe.totales.excel.ocupados} />
            <TarjetaResumen
              titulo="Vacantes"
              sistema={informe.totales.sistema.vacantes}
              excel={informe.totales.excel.vacantes}
              nota={`En el Excel, ${fmtN(informe.excel.filasSinIdSialRol)} filas no tienen ID SIAL Rol y cuentan como vacantes.`}
            />
            <TarjetaResumen
              titulo="Vacantes sin concurso"
              sistema={informe.vacantes.sistemaSinConcurso}
              excel={informe.vacantes.excelSinConcurso}
              nota="Excel: vacantes con bloque distinto de Concurso. Sistema: vacantes sin concurso activo."
            />
            <TarjetaResumen titulo="En validación" sistema={informe.totales.sistema.enValidacion} excel={informe.totales.excel.enValidacion} />
            <div className="bg-white rounded-lg shadow-sm p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Personas (activo, retención, comisión)</p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <p className="text-[11px] text-gray-400">En ambos</p>
                  <p className="font-semibold text-gray-900">{fmtN(informe.personas.enAmbos)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-400">Solo Excel</p>
                  <p className={`font-semibold ${informe.personas.soloExcel > 0 ? 'text-red-600' : 'text-gray-900'}`}>{fmtN(informe.personas.soloExcel)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-400">Solo sistema</p>
                  <p className={`font-semibold ${informe.personas.soloSistema > 0 ? 'text-red-600' : 'text-gray-900'}`}>{fmtN(informe.personas.soloSistema)}</p>
                </div>
              </div>
            </div>
          </div>

          {informe.soloCodigo && (
            <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-4 py-3">
              No se listan por ser solo de código: {fmtN(informe.soloCodigo.otroCodigoMismaNomenclatura)} personas con otro número del mismo acrónimo,
              {' '}{fmtN(informe.soloCodigo.ocupadoEnOtroCodigo)} ocupado/vacante porque la persona está en otro código,
              {' '}{fmtN(informe.soloCodigo.reemplazosVacantes)} cargos de reemplazo (R-/TTR) vacantes y
              {' '}{fmtN(informe.soloCodigo.vacantesEnConcurso)} vacantes en concurso que el Excel no lista.
              {informe.concursos ? ` Concursos abiertos cruzados con la Traza: ${fmtN(informe.concursos.enTraza)} de ${fmtN(informe.concursos.abiertos)}.` : ''}
            </p>
          )}
          <div className="bg-white rounded-lg shadow-sm p-6 space-y-3">
            <h2 className="text-sm font-semibold text-gray-800">
              Diferencias graves <span className="text-gray-400 font-normal">({fmtN(informe.graves)})</span>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {CATEGORIAS_GRAVES.map((c) => {
                const n = informe.categorias[c]?.cantidad ?? 0
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => elegirCategoria(c)}
                    className={`text-left rounded-lg border p-3 hover:shadow-sm transition-shadow ${
                      categoriaActiva === c ? 'border-secondary border-2' : 'border-gray-200'
                    }`}
                  >
                    <p className={`text-2xl font-bold ${n > 0 ? 'text-red-600' : 'text-gray-400'}`}>{fmtN(n)}</p>
                    <p className="text-xs text-gray-600 mt-0.5">{LABEL_CATEGORIA_CARGOS[c]}</p>
                  </button>
                )
              })}
            </div>
            <h2 className="text-sm font-semibold text-gray-800 pt-2">Otras diferencias</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {CATEGORIAS_NO_GRAVES.map((c) => {
                const n = informe.categorias[c]?.cantidad ?? 0
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => elegirCategoria(c)}
                    className={`text-left rounded-lg border p-3 hover:shadow-sm transition-shadow ${
                      categoriaActiva === c ? 'border-secondary border-2' : 'border-gray-200'
                    }`}
                  >
                    <p className={`text-xl font-bold ${n > 0 ? 'text-gray-800' : 'text-gray-400'}`}>{fmtN(n)}</p>
                    <p className="text-xs text-gray-600 mt-0.5">{LABEL_CATEGORIA_CARGOS[c]}</p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-sm font-semibold text-gray-800">Totales sistema vs Excel</h2>
              <select
                value={agrupacion}
                onChange={(e) => setAgrupacion(e.target.value as Agrupacion)}
                className="border border-gray-300 rounded px-2 py-1 text-sm"
                aria-label="Agrupar por"
              >
                <option value="sigla">Por sigla</option>
                <option value="acronimo">Por acrónimo</option>
                <option value="carrera">Por carrera</option>
              </select>
            </div>
            <p className="text-xs text-gray-500">Ordenado por la mayor diferencia de cargos vigentes.</p>
            <TablaTotales desglose={informe.desgloses[agrupacion]} />
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
            <div className="flex flex-wrap gap-1 border-b border-gray-200">
              {[...CATEGORIAS_GRAVES, ...CATEGORIAS_NO_GRAVES].map((c) => {
                const n = informe.categorias[c]?.cantidad ?? 0
                const activa = categoriaActiva === c
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => elegirCategoria(c)}
                    className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
                      activa ? 'border-secondary text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    <span className={GRAVES.has(c) && n > 0 ? 'text-red-600' : ''}>{LABEL_CATEGORIA_CARGOS[c]}</span>{' '}
                    <span className="text-gray-400">({fmtN(n)})</span>
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sigla}
                onChange={(e) => { setSigla(e.target.value); setOffset(0) }}
                className="border border-gray-300 rounded px-2 py-1 text-sm"
                aria-label="Filtrar por sigla"
              >
                <option value="">Todas las siglas</option>
                {siglas.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select
                value={acronimo}
                onChange={(e) => { setAcronimo(e.target.value); setOffset(0) }}
                className="border border-gray-300 rounded px-2 py-1 text-sm"
                aria-label="Filtrar por acrónimo"
              >
                <option value="">Todos los acrónimos</option>
                {acronimos.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <form
                className="flex gap-1"
                onSubmit={(e) => { e.preventDefault(); setQ(busqueda.trim()); setOffset(0) }}
              >
                <input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar código, ID SIAL Rol o persona"
                  className="border border-gray-300 rounded px-2 py-1 text-sm w-64"
                />
                <button type="submit" className="px-2 py-1 rounded bg-gray-100 text-sm hover:bg-gray-200">Buscar</button>
              </form>
              <button
                type="button"
                onClick={handleExportar}
                disabled={exportando || !categoriaActiva}
                className="btn-primary ml-auto disabled:opacity-40"
              >
                {exportando ? '⏳ Exportando...' : 'Exportar CSV'}
              </button>
            </div>
            {errorExport && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{errorExport}</div>
            )}

            {categoriaActiva && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200">
                      {cols.map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-gray-600">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(items?.items ?? []).map((it) => (
                      <tr key={it.id} className="border-b border-gray-100 hover:bg-gray-50 align-top">
                        {celdas(categoriaActiva, it).map((c, i) => (
                          <td key={i} className="px-3 py-1.5 text-gray-700 break-words max-w-[320px]">{c}</td>
                        ))}
                      </tr>
                    ))}
                    {items && items.items.length === 0 && (
                      <tr>
                        <td colSpan={cols.length} className="px-3 py-6 text-center text-gray-400">Sin diferencias de este tipo.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>
                {total === 0 ? '0 resultados' : `${fmtN(offset + 1)}–${fmtN(Math.min(offset + ITEMS_POR_PAGINA_CARGOS, total))} de ${fmtN(total)}`}
                {isFetching && ' · actualizando…'}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - ITEMS_POR_PAGINA_CARGOS))}
                  className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
                >Anterior</button>
                <button
                  type="button"
                  disabled={offset + ITEMS_POR_PAGINA_CARGOS >= total}
                  onClick={() => setOffset(offset + ITEMS_POR_PAGINA_CARGOS)}
                  className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
                >Siguiente</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
