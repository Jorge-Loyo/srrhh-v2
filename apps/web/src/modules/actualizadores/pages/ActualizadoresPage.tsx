import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DocumentArrowUpIcon } from '@heroicons/react/24/outline'
import { getApiErrorMessage } from '@/shared/lib/utils'
import {
  useSubirConcursos,
  useSesionesActualizador,
  useDescartarActualizador,
  COLOR_ESTADO_ACT,
} from '../hooks/useActualizadores'
import { useSubirCargos, useSesionesCargos, useDescartarCargos } from '../hooks/useCargosVerificacion'

function ZonaArchivo({
  titulo,
  sugerido,
  archivo,
  onChange,
}: {
  titulo: string
  sugerido: string
  archivo: File | null
  onChange: (f: File | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  function elegir(files: File[]) {
    const f = files.find((x) => /\.xlsx?$/i.test(x.name))
    if (f) onChange(f)
  }
  return (
    <div
      className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-blue-300 hover:bg-blue-50/20 transition-colors cursor-pointer"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); elegir(Array.from(e.dataTransfer.files)) }}
    >
      <DocumentArrowUpIcon className="w-8 h-8 mx-auto text-gray-300 mb-2" />
      <p className="text-sm font-semibold text-gray-700">{titulo}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sugerido}</p>
      {archivo ? (
        <p className="mt-2 text-xs font-mono text-gray-700 truncate" title={archivo.name}>
          {archivo.name}{' '}
          <button
            type="button"
            className="text-gray-400 hover:text-red-500 ml-1"
            onClick={(e) => { e.stopPropagation(); onChange(null) }}
          >×</button>
        </p>
      ) : (
        <p className="mt-2 text-xs text-gray-500">Arrastrá el Excel o hacé click para elegirlo</p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => { elegir(Array.from(e.target.files ?? [])); e.target.value = '' }}
      />
    </div>
  )
}

function CargosPanel() {
  const navigate = useNavigate()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [error, setError] = useState('')
  const subir = useSubirCargos()
  const descartar = useDescartarCargos()
  const { data, isLoading, isError, refetch } = useSesionesCargos({ limit: 20 })
  const sesiones = data?.sesiones ?? []

  async function handleVerificar() {
    if (!archivo) return
    setError('')
    try {
      const res = await subir.mutateAsync(archivo)
      setArchivo(null)
      navigate(`/actualizadores/cargos/${res.sesionId}`)
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  return (
    <>
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <h2 className="text-sm font-semibold text-gray-800">Verificar Cargos</h2>
        <p className="text-xs text-gray-500">Reporte de solo lectura: no modifica cargos, actividades ni concursos.</p>
        <div className="max-w-md">
          <ZonaArchivo titulo="Seguimiento de Cargos" sugerido="Seguimiento de Cargos MSGC - Corte ….xlsx" archivo={archivo} onChange={setArchivo} />
        </div>
        <button
          type="button"
          disabled={!archivo || subir.isPending}
          onClick={handleVerificar}
          className="btn-primary flex items-center gap-2 disabled:opacity-40"
        >
          {subir.isPending ? '⏳ Subiendo...' : '▶ Verificar cargos'}
        </button>
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{error}</div>
        )}
      </div>
      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">
          Verificaciones recientes
          {sesiones.some((s) => s.estado === 'procesando') && (
            <span className="ml-2 inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          )}
        </h2>
        {isLoading ? (
          <p className="text-sm text-gray-400">Cargando...</p>
        ) : isError ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded flex items-center justify-between gap-3">
            <span>No se pudo cargar el historial.</span>
            <button type="button" onClick={() => refetch()} className="underline font-medium shrink-0">Reintentar</button>
          </div>
        ) : sesiones.length === 0 ? (
          <p className="text-sm text-gray-400">Todavía no hay verificaciones.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  {['Archivo', 'Estado', 'Fecha', ''].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sesiones.map((s) => (
                  <tr key={s.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 font-mono text-xs text-gray-600 max-w-[260px]">
                      {s.archivos.map((a, i) => (
                        <div key={i} className="truncate" title={a.filename}>{a.filename}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <span className={`px-2 py-0.5 rounded-full font-medium ${COLOR_ESTADO_ACT[s.estado]}`}>
                        {s.estado === 'procesando' ? '⏳ procesando' : s.estado === 'completado' ? '✅ completado' : '❌ error'}
                      </span>
                      {s.estado === 'error' && s.errorMsg && (
                        <p className="text-red-600 mt-0.5 max-w-[320px] whitespace-normal break-words" title={s.errorMsg}>{s.errorMsg}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">
                      {new Date(s.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex gap-2 items-center justify-end">
                        <button
                          type="button"
                          className="px-2 py-1 rounded bg-blue-500 text-white font-medium hover:bg-blue-600"
                          onClick={() => navigate(`/actualizadores/cargos/${s.id}`)}
                        >
                          Ver
                        </button>
                        <button
                          type="button"
                          className="px-2 py-1 rounded bg-red-400 text-white font-medium hover:bg-red-500 disabled:opacity-40"
                          disabled={descartar.isPending}
                          onClick={() => {
                            setError('')
                            descartar.mutate(s.id, { onError: (err) => setError(getApiErrorMessage(err)) })
                          }}
                        >
                          Descartar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

export function ActualizadoresPage() {
  const navigate = useNavigate()
  const [modo, setModo] = useState<'concursos' | 'cargos'>('concursos')
  const [cph, setCph] = useState<File | null>(null)
  const [ceetps, setCeetps] = useState<File | null>(null)
  const [error, setError] = useState('')
  const subir = useSubirConcursos()
  const descartar = useDescartarActualizador()
  const { data, isLoading, isError, refetch } = useSesionesActualizador({ limit: 20 })
  const sesiones = data?.data ?? []

  async function handleAnalizar() {
    if (!cph || !ceetps) return
    setError('')
    try {
      const res = await subir.mutateAsync({ cph, ceetps })
      setCph(null)
      setCeetps(null)
      navigate(`/actualizadores/concursos/${res.sesionId}`)
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-primary text-2xl font-bold text-gray-900">Actualizadores</h1>
        <p className="text-sm text-gray-500 mt-1">
          Compará los Excel de seguimiento contra el sistema. Primero se revisan las diferencias y recién después se aplican.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
        <button
          type="button"
          onClick={() => setModo('concursos')}
          className={`text-left rounded-lg bg-white p-4 ${modo === 'concursos' ? 'border-2 border-secondary' : 'border border-gray-200 hover:border-gray-300'}`}
        >
          <p className="text-sm font-semibold text-gray-900">Concursos</p>
          <p className="text-xs text-gray-500 mt-0.5">CPH + CEETPS</p>
        </button>
        <button
          type="button"
          onClick={() => setModo('cargos')}
          className={`text-left rounded-lg bg-white p-4 ${modo === 'cargos' ? 'border-2 border-secondary' : 'border border-gray-200 hover:border-gray-300'}`}
        >
          <p className="text-sm font-semibold text-gray-900">Cargos</p>
          <p className="text-xs text-gray-500 mt-0.5">Verificación del Excel de seguimiento</p>
        </button>
      </div>
      {modo === 'cargos' ? <CargosPanel /> : (<>
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <h2 className="text-sm font-semibold text-gray-800">Actualizar Concursos</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ZonaArchivo titulo="CPH" sugerido="_Seguimiento Concursos CPH .xlsx" archivo={cph} onChange={setCph} />
          <ZonaArchivo titulo="CEETPS" sugerido="GO CONCURSOS ENF-TEC-SERV.xlsx" archivo={ceetps} onChange={setCeetps} />
        </div>
        {(!cph || !ceetps) && (
          <p className="text-xs text-gray-500">Hay que elegir los dos archivos para analizar las diferencias.</p>
        )}
        <button
          type="button"
          disabled={!cph || !ceetps || subir.isPending}
          onClick={handleAnalizar}
          className="btn-primary flex items-center gap-2 disabled:opacity-40"
        >
          {subir.isPending ? '⏳ Subiendo...' : '▶ Analizar diferencias'}
        </button>
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{error}</div>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">
          Sesiones recientes
          {sesiones.some((s) => s.estado === 'procesando') && (
            <span className="ml-2 inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          )}
        </h2>
        {isLoading ? (
          <p className="text-sm text-gray-400">Cargando...</p>
        ) : isError ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded flex items-center justify-between gap-3">
            <span>No se pudo cargar el historial.</span>
            <button type="button" onClick={() => refetch()} className="underline font-medium shrink-0">Reintentar</button>
          </div>
        ) : sesiones.length === 0 ? (
          <p className="text-sm text-gray-400">Todavía no hay sesiones.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  {['Archivos', 'Estado', 'Fecha', ''].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sesiones.map((s) => (
                  <tr key={s.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 font-mono text-xs text-gray-600 max-w-[260px]">
                      {s.archivos.map((a) => (
                        <div key={a.id} className="truncate" title={a.filename}>{a.filename}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <span className={`px-2 py-0.5 rounded-full font-medium ${COLOR_ESTADO_ACT[s.estado]}`}>
                        {s.estado === 'procesando' ? '⏳ procesando'
                          : s.estado === 'pendiente_confirmacion' ? '🔵 pendiente'
                          : s.estado === 'confirmando' ? '⏳ aplicando'
                          : s.estado === 'completado' ? '✅ completado'
                          : '❌ error'}
                      </span>
                      {s.estado === 'error' && s.errorMsg && (
                        <p className="text-red-600 mt-0.5 max-w-[320px] whitespace-normal break-words" title={s.errorMsg}>{s.errorMsg}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">
                      {new Date(s.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex gap-2 items-center justify-end">
                        <button
                          type="button"
                          className="px-2 py-1 rounded bg-blue-500 text-white font-medium hover:bg-blue-600"
                          onClick={() => navigate(`/actualizadores/concursos/${s.id}`)}
                        >
                          {s.estado === 'pendiente_confirmacion' ? 'Revisar' : 'Ver'}
                        </button>
                        {(s.estado === 'pendiente_confirmacion' || s.estado === 'error') && (
                          <button
                            type="button"
                            className="px-2 py-1 rounded bg-red-400 text-white font-medium hover:bg-red-500 disabled:opacity-40"
                            disabled={descartar.isPending}
                            onClick={() => {
                              setError('')
                              descartar.mutate(s.id, { onError: (err) => setError(getApiErrorMessage(err)) })
                            }}
                          >
                            Descartar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>)}
    </div>
  )
}
