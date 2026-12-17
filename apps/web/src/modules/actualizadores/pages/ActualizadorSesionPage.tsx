import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '@/shared/lib/utils'
import {
  useActualizadorSesion,
  useActualizadorItems,
  useConfirmarActualizador,
  useDescartarActualizador,
  usePropuestasActualizador,
  useResolverPropuesta,
  useAceptarTodasPropuestas,
  ITEMS_POR_PAGINA,
  LABEL_MOTIVO_PROPUESTA,
  LABEL_ARCHIVO,
  LABEL_CATEGORIA,
  COLOR_ESTADO_ACT,
  type ArchivoOrigen,
  type CategoriaItem,
  type EstadoActualizador,
  type ActualizadorItem,
  type ResultadoArchivo,
  type PropuestaCargo,
} from '../hooks/useActualizadores'

const ARCHIVOS: ArchivoOrigen[] = ['cph', 'ceetps']
const CATEGORIAS: CategoriaItem[] = ['nuevo', 'modificado', 'sin_cambios', 'ambiguo', 'no_actualizado', 'solo_sistema']

const COLOR_CATEGORIA: Record<CategoriaItem, string> = {
  nuevo: 'text-green-700',
  modificado: 'text-blue-700',
  sin_cambios: 'text-gray-600',
  ambiguo: 'text-orange-700',
  no_actualizado: 'text-red-700',
  solo_sistema: 'text-gray-500',
}

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10)
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function resumenPayload(it: ActualizadorItem): string {
  const p = it.payload ?? {}
  return [p.sigla ?? p.efector, p.eeConcurso ?? p.ee_concurso, p.tipoCargo ?? p.tipo_cargo, p.especialidad]
    .filter((x) => x !== undefined && x !== null && x !== '')
    .map(String)
    .join(' · ')
}

function ResultadoPorArchivo({ resultados, aplicadas }: { resultados: Partial<Record<ArchivoOrigen, ResultadoArchivo>>; aplicadas?: boolean }) {
  return (
    <ul className="mt-1 text-xs space-y-0.5">
      {ARCHIVOS.map((a) => {
        const r = resultados[a]
        if (!r) return null
        return (
          <li key={a}>
            <strong>{LABEL_ARCHIVO[a]}:</strong>{' '}
            {r.ok === false
              ? `error (${r.error ?? 'sin detalle'})`
              : `${r.altas ?? 0} alta(s), ${r.modificados ?? 0} modificación(es)${aplicadas ? ' aplicadas' : ''}`}
            {!!r.cargosCreados?.length && (
              <div>Cargos nuevos creados: {r.cargosCreados.map((c) => c.codigoCargo).join(', ')}</div>
            )}
            {!!r.rCreados?.length && (
              <div>Cargos de reemplazo (R-) creados por retención: {r.rCreados.join(', ')}</div>
            )}
            {!!r.omitidos?.length && (
              <div className="text-orange-700">
                No cargados ({r.omitidos.length}): {r.omitidos.map((o) => `fila ${o.filaOrigen ?? '—'}: ${o.motivo}`).join('; ')}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

const COLOR_ESTADO_PROPUESTA: Record<PropuestaCargo['estado'], string> = {
  pendiente: 'bg-yellow-100 text-yellow-800',
  aceptada: 'bg-green-100 text-green-800',
  rechazada: 'bg-red-100 text-red-800',
  creada: 'bg-blue-100 text-blue-800',
}

/** Cargos nuevos que el Actualizador propone crear: nada se crea hasta que se acepta cada uno (o todos). */
function PanelPropuestas({ sesionId, editable }: { sesionId: string; editable: boolean }) {
  const { data, isLoading, isError } = usePropuestasActualizador(sesionId, true)
  const resolver = useResolverPropuesta()
  const aceptarTodas = useAceptarTodasPropuestas()
  const [error, setError] = useState('')
  const [confirmarTodas, setConfirmarTodas] = useState(false)
  const [verRechazadas, setVerRechazadas] = useState(false)
  const todas = data?.data ?? []
  // Las rechazadas (a mano o solas, por concurso suspendido) no entran en la decisión: se ocultan salvo que se pidan.
  const rechazadas = todas.filter((x) => x.estado === 'rechazada').length
  const propuestas = verRechazadas ? todas : todas.filter((x) => x.estado !== 'rechazada')
  if (isLoading || isError || todas.length === 0) return null
  const pendientes = propuestas.filter((x) => x.estado === 'pendiente' && x.prefijo).length
  const ocupado = resolver.isPending || aceptarTodas.isPending

  async function resolverUna(p: PropuestaCargo, accion: 'aceptar' | 'rechazar') {
    setError('')
    try {
      await resolver.mutateAsync({ sesionId, propuestaId: p.id, accion })
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }
  async function handleAceptarTodas() {
    setConfirmarTodas(false)
    setError('')
    try {
      await aceptarTodas.mutateAsync(sesionId)
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  return (
    <div className="bg-white rounded-lg shadow-sm p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Cargos nuevos propuestos ({propuestas.length})</h2>
          {rechazadas > 0 && (
            <button type="button" className="text-[11px] text-gray-400 hover:text-gray-600 underline" onClick={() => setVerRechazadas((v) => !v)}>
              {verRechazadas ? 'Ocultar' : 'Mostrar'} {rechazadas} rechazada{rechazadas !== 1 ? 's' : ''} (el concurso no se carga)
            </button>
          )}
          <p className="text-xs text-gray-500 mt-0.5">
            Estos concursos no tienen un cargo existente al que vincularse. El cargo no se crea solo: si lo aceptás se crea
            al confirmar la sesión (Vigente, Vacante) y el concurso queda en él; si lo rechazás, el concurso no se carga.
          </p>
        </div>
        {editable && pendientes > 0 && (
          <button
            type="button"
            className="btn-outline text-xs disabled:opacity-40"
            disabled={ocupado}
            onClick={() => setConfirmarTodas(true)}
          >
            Aceptar todas ({pendientes})
          </button>
        )}
      </div>
      {confirmarTodas && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-xs px-3 py-2 rounded flex items-center justify-between gap-3 flex-wrap">
          <span>Se van a aceptar {pendientes} propuesta(s) pendiente(s). Los cargos se crean al confirmar la sesión.</span>
          <span className="flex gap-2">
            <button type="button" className="btn-outline text-xs" onClick={() => setConfirmarTodas(false)}>Cancelar</button>
            <button type="button" className="btn-primary text-xs" onClick={() => { void handleAceptarTodas() }}>Aceptar todas</button>
          </span>
        </div>
      )}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-gray-200">
              {['Archivo / fila', 'Efector', 'Puesto', 'Especialidad', 'Código propuesto', 'Motivo', 'Estado', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-gray-600">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {propuestas.map((p) => {
              const puedeResolver = editable && p.estado !== 'creada'
              return (
                <tr key={p.id} className="border-b border-gray-100 align-top">
                  <td className="px-3 py-1.5 whitespace-nowrap text-gray-600">
                    {LABEL_ARCHIVO[p.item.archivo.origen]} · {p.item.filaOrigen ?? '—'}
                  </td>
                  <td className="px-3 py-1.5 text-gray-700">{p.datos.efector ?? '—'}</td>
                  <td className="px-3 py-1.5 text-gray-700">{p.datos.literalPuesto ?? '—'}</td>
                  <td className="px-3 py-1.5 text-gray-700">{p.datos.especialidad ?? '—'}</td>
                  <td className="px-3 py-1.5 font-mono text-gray-700">
                    {p.estado === 'creada' && p.codigoCargoCreado ? p.codigoCargoCreado : p.prefijo ? `${p.prefijo}-#####` : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-gray-600">
                    {LABEL_MOTIVO_PROPUESTA[p.motivo]}
                    {p.detalle && p.motivo !== 'sin_baja' && <div className="text-[11px] text-gray-400">{p.detalle}</div>}
                  </td>
                  <td className="px-3 py-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${COLOR_ESTADO_PROPUESTA[p.estado]}`}>{p.estado}</span>
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {puedeResolver && (
                      <span className="flex gap-1">
                        <button
                          type="button"
                          className="px-2 py-1 rounded bg-green-600 text-white hover:bg-green-700 disabled:opacity-40"
                          disabled={ocupado || p.estado === 'aceptada' || !p.prefijo}
                          title={p.prefijo ? undefined : 'No se puede aceptar: no hay regla de código para esta carrera'}
                          onClick={() => { void resolverUna(p, 'aceptar') }}
                        >Aceptar</button>
                        <button
                          type="button"
                          className="px-2 py-1 rounded bg-red-400 text-white hover:bg-red-500 disabled:opacity-40"
                          disabled={ocupado || p.estado === 'rechazada'}
                          onClick={() => { void resolverUna(p, 'rechazar') }}
                        >Rechazar</button>
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TablaItems({
  sesionId,
  archivo,
  categoria,
  estado,
}: {
  sesionId: string
  archivo: ArchivoOrigen
  categoria: CategoriaItem
  estado: EstadoActualizador
}) {
  const [offset, setOffset] = useState(0)
  const { data, isLoading, isError } = useActualizadorItems(sesionId, { archivo, categoria, offset }, true, estado)
  const items = data?.data ?? []
  const total = data?.total ?? 0
  if (isLoading) return <p className="text-sm text-gray-400 p-3">Cargando...</p>
  if (isError) return <p className="text-sm text-red-600 p-3">No se pudieron cargar los ítems.</p>
  if (items.length === 0) return <p className="text-sm text-gray-400 p-3">Sin registros en esta categoría.</p>
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-gray-200">
              {['Fila', 'Clave', 'Detalle', categoria === 'modificado' ? 'Cambios (anterior → nuevo)' : 'Motivo'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-gray-600">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-gray-100 align-top">
                <td className="px-3 py-1.5 text-gray-500 whitespace-nowrap">{it.filaOrigen ?? '—'}</td>
                <td className="px-3 py-1.5 font-mono text-gray-700">{it.clave ?? '—'}</td>
                <td className="px-3 py-1.5 text-gray-600">{resumenPayload(it)}</td>
                <td className="px-3 py-1.5">
                  {categoria === 'modificado' ? (
                    <ul className="space-y-0.5">
                      {(it.cambios ?? []).map((c) => (
                        <li key={c.campo}>
                          <span className="font-semibold text-gray-700">{c.campo}:</span>{' '}
                          <span className="text-red-600 line-through">{fmt(c.anterior)}</span>{' → '}
                          <span className="text-green-700">{fmt(c.nuevo)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-gray-600">{it.motivo ?? ''}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total > ITEMS_POR_PAGINA && (
        <div className="flex items-center gap-3 text-xs text-gray-600">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - ITEMS_POR_PAGINA))}
            className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
          >← Anterior</button>
          <span>{offset + 1}–{Math.min(offset + ITEMS_POR_PAGINA, total)} de {total}</span>
          <button
            type="button"
            disabled={offset + ITEMS_POR_PAGINA >= total}
            onClick={() => setOffset(offset + ITEMS_POR_PAGINA)}
            className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
          >Siguiente →</button>
        </div>
      )}
    </div>
  )
}

export function ActualizadorSesionPage() {
  const { sesionId } = useParams<{ sesionId: string }>()
  const navigate = useNavigate()
  const { data: sesion, isLoading, isError } = useActualizadorSesion(sesionId)
  const confirmar = useConfirmarActualizador()
  const descartar = useDescartarActualizador()
  const [archivo, setArchivo] = useState<ArchivoOrigen>('cph')
  const [categoria, setCategoria] = useState<CategoriaItem>('nuevo')
  const [error, setError] = useState('')
  const [modal, setModal] = useState<null | 'confirmar' | 'descartar'>(null)

  if (isLoading) return <p className="text-sm text-gray-400">Cargando...</p>
  if (isError || !sesion) {
    return (
      <div className="space-y-3">
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">No se pudo cargar la sesión.</div>
        <Link to="/actualizadores" className="text-sm text-blue-600 underline">Volver a Actualizadores</Link>
      </div>
    )
  }

  const conteos = sesion.conteos ?? {}
  const n = (a: ArchivoOrigen, c: CategoriaItem) => conteos[a]?.[c] ?? 0
  const props = sesion.propuestas
  const propuestasSinAceptar = (props?.pendiente ?? 0) + (props?.rechazada ?? 0)
  // Los nuevos con propuesta sin aceptar no se cargan.
  const altas = n('cph', 'nuevo') + n('ceetps', 'nuevo') - (sesion.estado === 'pendiente_confirmacion' ? propuestasSinAceptar : 0)
  const modificaciones = n('cph', 'modificado') + n('ceetps', 'modificado')
  const listo = sesion.estado === 'pendiente_confirmacion'
  const hayItems = sesion.estado !== 'procesando' && (sesion.estado !== 'error' || !!sesion.informe?.porArchivo)
  const resultados: Partial<Record<ArchivoOrigen, ResultadoArchivo>> | undefined = sesion.informe?.aplicado

  async function handleConfirmar() {
    if (!sesionId) return
    setModal(null)
    setError('')
    try {
      await confirmar.mutateAsync(sesionId)
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  async function handleDescartar() {
    if (!sesionId) return
    setModal(null)
    setError('')
    try {
      await descartar.mutateAsync(sesionId)
      navigate('/actualizadores')
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  return (
    <div className="space-y-6">
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setModal(null)}>
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-primary text-lg font-bold text-gray-900">
              {modal === 'confirmar' ? 'Confirmar actualización' : 'Descartar sesión'}
            </h2>
            {modal === 'confirmar' ? (
              <p className="text-sm text-gray-600">
                Se van a escribir <strong>{altas}</strong> alta(s) y <strong>{modificaciones}</strong> modificación(es) en
                concursos (CPH y CEETPS), y se cargan las etiquetas de los tipificadores.
                {!!(props?.pendiente || props?.aceptada || props?.rechazada) && (
                  <>
                    {' '}Cargos nuevos propuestos: <strong>{props?.aceptada ?? 0}</strong> aceptado(s) (se crean ahora),{' '}
                    <strong>{props?.pendiente ?? 0}</strong> pendiente(s) y <strong>{props?.rechazada ?? 0}</strong> rechazado(s):
                    esos concursos no se cargan.
                  </>
                )}
              </p>
            ) : (
              <p className="text-sm text-gray-600">¿Descartar esta sesión? No se escribe nada en el sistema.</p>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn-outline" onClick={() => setModal(null)}>Cancelar</button>
              <button
                className="btn-primary"
                onClick={() => { void (modal === 'confirmar' ? handleConfirmar() : handleDescartar()) }}
              >
                {modal === 'confirmar' ? 'Confirmar' : 'Descartar'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Link to="/actualizadores" className="text-xs text-blue-600 underline">← Actualizadores</Link>
          <h1 className="font-primary text-2xl font-bold text-gray-900 mt-1">Actualizador de Concursos</h1>
          <p className="text-sm text-gray-500 mt-1">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${COLOR_ESTADO_ACT[sesion.estado]}`}>
              {sesion.estado.replace('_', ' ')}
            </span>{' '}
            {sesion.archivos.map((a) => a.filename).join(' · ')}
          </p>
        </div>
        {(listo || sesion.estado === 'error') && (
          <div className="flex gap-2">
            {(listo || sesion.estado === 'error') && (
              <button
                type="button"
                className="btn-primary disabled:opacity-40"
                disabled={confirmar.isPending || altas + modificaciones === 0}
                onClick={() => setModal('confirmar')}
                title={listo ? undefined : 'Aplica solo lo que faltó: los archivos ya aplicados no se repiten'}
              >
                {confirmar.isPending ? '⏳ Aplicando...' : listo ? 'Confirmar y aplicar' : 'Reintentar'}
              </button>
            )}
            <button
              type="button"
              className="px-3 py-2 rounded bg-red-400 text-white text-sm font-medium hover:bg-red-500 disabled:opacity-40"
              disabled={descartar.isPending || confirmar.isPending}
              onClick={() => setModal('descartar')}
            >
              Descartar
            </button>
          </div>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{error}</div>}
      {sesion.estado === 'error' && sesion.errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{sesion.errorMsg}</div>
      )}

      {sesion.estado === 'procesando' && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm px-3 py-3 rounded flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          Analizando diferencias... esta pantalla se actualiza sola.
        </div>
      )}
      {sesion.estado === 'confirmando' && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm px-3 py-3 rounded">Aplicando cambios...</div>
      )}
      {sesion.estado === 'completado' && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm px-3 py-3 rounded">
          Sesión aplicada.
          {resultados && <ResultadoPorArchivo resultados={resultados} />}
        </div>
      )}
      {sesion.estado === 'error' && resultados && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3 py-3 rounded">
          <p className="font-semibold">Resultado por archivo</p>
          <ResultadoPorArchivo resultados={resultados} aplicadas />
        </div>
      )}

      {hayItems && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ARCHIVOS.map((a) => (
              <div key={a} className="bg-white rounded-lg shadow-sm p-4">
                <h2 className="text-sm font-semibold text-gray-800 mb-2">
                  {LABEL_ARCHIVO[a]}{' '}
                  <span className="text-xs font-normal text-gray-400">
                    {sesion.archivos.find((x) => x.origen === a)?.filename}
                  </span>
                </h2>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {CATEGORIAS.map((c) => (
                    <div key={c} className="rounded bg-gray-50 py-2">
                      <p className={`text-lg font-bold ${COLOR_CATEGORIA[c]}`}>{n(a, c).toLocaleString('es-AR')}</p>
                      <p className="text-[11px] text-gray-500">{LABEL_CATEGORIA[c]}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-gray-400 mt-2">
                  "Solo en sistema" es informativo. Ambiguos y No actualizados no se escriben.
                </p>
              </div>
            ))}
          </div>

          {props && props.pendiente + props.aceptada + props.rechazada + props.creada > 0 && (
            <PanelPropuestas sesionId={sesion.id} editable={listo} />
          )}

          <div className="bg-white rounded-lg shadow-sm p-4 space-y-3">
            <div className="flex gap-1 border-b border-gray-200">
              {ARCHIVOS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setArchivo(a)}
                  className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${
                    archivo === a ? 'border-secondary text-secondary' : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {LABEL_ARCHIVO[a]}
                </button>
              ))}
            </div>
            <div className="flex gap-2 flex-wrap">
              {CATEGORIAS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategoria(c)}
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    categoria === c ? 'bg-secondary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {LABEL_CATEGORIA[c]} ({n(archivo, c)})
                </button>
              ))}
            </div>
            <TablaItems
              key={`${archivo}-${categoria}`}
              sesionId={sesion.id}
              archivo={archivo}
              categoria={categoria}
              estado={sesion.estado}
            />
          </div>
        </>
      )}
    </div>
  )
}
