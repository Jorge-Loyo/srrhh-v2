import { Fragment, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DocumentArrowUpIcon } from '@heroicons/react/24/outline'
import { getApiErrorMessage } from '@/shared/lib/utils'
import { useConfirm } from '@/shared/components/ui/useConfirm'
import {
  useSubirCargaSemanal,
  useCargaSesiones,
  useDescartarCarga,
  useConfirmarCarga,
  LABEL_TIPO,
  ICONO_TIPO,
  COLOR_ESTADO,
  detectarTipoPorFilename,
  generaPadron,
  useExportarPadronSesion,
  type TipoCarga,
  type CargaSesion,
} from '../hooks/useCargaSemanal'

// Una sesión puede traer varios archivos de distinto tipo: se muestran todos, no solo el de `s.tipo`.
function tiposDe(s: CargaSesion): TipoCarga[] {
  const tipos = new Set<TipoCarga>()
  for (const a of s.archivos) {
    const t = detectarTipoPorFilename(a.filename)
    if (t) tipos.add(t)
  }
  return tipos.size > 0 ? [...tipos] : [s.tipo]
}

function CardConciliacion({ informe }: { informe: Record<string, unknown> | null }) {
  const c = (informe?.conciliacion as any) ?? null
  if (!c) return null
  const ok = c.concilia === true
  const na = c.totalAnterior === null
  return (
    <div className={`mt-2 rounded p-3 text-xs space-y-1 ${
      na ? 'bg-gray-50 border border-gray-200 text-gray-500'
      : ok ? 'bg-green-50 border border-green-200 text-green-800'
      : 'bg-yellow-50 border border-yellow-200 text-yellow-800'
    }`}>
      <p className="font-semibold">
        {na ? '📊 Conciliación (primer corte)' : ok ? '✅ Conciliación OK' : '⚠️ Conciliación con diferencia'}
      </p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
        <span>Corte anterior:</span><span className="font-mono">{c.totalAnterior?.toLocaleString('es-AR') ?? '—'}</span>
        <span>Altas:</span>          <span className="font-mono text-green-700">+{c.altas?.toLocaleString('es-AR') ?? 0}</span>
        <span>Bajas:</span>          <span className="font-mono text-red-700">−{c.bajas?.toLocaleString('es-AR') ?? 0}</span>
        <span>Corte nuevo:</span>    <span className="font-mono font-semibold">{c.totalNuevo?.toLocaleString('es-AR') ?? '—'}</span>
        {!na && (
          <>
            <span>Delta real:</span>  <span className="font-mono">{c.delta >= 0 ? '+' : ''}{c.delta?.toLocaleString('es-AR')}</span>
            <span>Delta esperado:</span><span className="font-mono">{((c.altas ?? 0) - (c.bajas ?? 0)) >= 0 ? '+' : ''}{((c.altas ?? 0) - (c.bajas ?? 0)).toLocaleString('es-AR')}</span>
          </>
        )}
      </div>
    </div>
  )
}

export function CargaSemanalPage() {
  const navigate  = useNavigate()
  const { confirm, ConfirmUI } = useConfirm()
  const inputRef  = useRef<HTMLInputElement>(null)
  const [expandido, setExpandido] = useState<Record<string, boolean>>({})
  const [archivosSeleccionados, setArchivosSeleccionados] = useState<File[]>([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  const subir    = useSubirCargaSemanal()
  const descartar = useDescartarCarga()
  const confirmar = useConfirmarCarga()
  const exportar  = useExportarPadronSesion()
  const { data, isLoading, isError, refetch } = useCargaSesiones({ limit: 20 } as never)
  const sesiones = data?.data ?? []

  // Problemas que el backend rechazaría igual: los mostramos antes de subir.
  const problemasSeleccion = useMemo(() => {
    const sinTipo = archivosSeleccionados.filter((f) => !detectarTipoPorFilename(f.name))
    const porTipo = new Map<TipoCarga, string[]>()
    for (const f of archivosSeleccionados) {
      const t = detectarTipoPorFilename(f.name)
      if (t) porTipo.set(t, [...(porTipo.get(t) ?? []), f.name])
    }
    const repetidos = [...porTipo.entries()].filter(([, nombres]) => nombres.length > 1)
    return { sinTipo, repetidos }
  }, [archivosSeleccionados])
  const hayProblemas = problemasSeleccion.sinTipo.length > 0 || problemasSeleccion.repetidos.length > 0

  // El backend pasa la sesión a "procesando" antes de responder, así que el
  // refetchInterval de useCargaSesiones se encarga de seguir el avance.
  async function handleConfirmar(sesionId: string) {
    const ok = await confirm({
      titulo: 'Confirmar sin revisar',
      mensaje:
        'Vas a confirmar sin revisar las diferencias: los registros modificados y eliminados se resuelven con los valores por defecto.\n\n¿Querés continuar? Para elegir caso por caso, usá "Revisar".',
      confirmLabel: 'Confirmar sin revisar',
    })
    if (!ok) return
    setError('')
    try {
      await confirmar.mutateAsync({ sesionId, resoluciones: {} })
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  function handleExportar(sesionId: string) {
    setError('')
    exportar.mutate(sesionId, {
      // El hook ya convierte el Blob de error en un Error con el mensaje del backend.
      onError: (err) => setError('response' in err ? getApiErrorMessage(err) : err.message),
    })
  }

  async function handleDescartar(sesionId: string) {
    const ok = await confirm({
      titulo: 'Descartar carga',
      mensaje:
        'La sesión queda descartada y no se aplica ningún cambio. Para volver a procesarla hay que subir los archivos de nuevo.\n\n¿Querés descartarla?',
      confirmLabel: 'Descartar',
    })
    if (!ok) return
    setError('')
    descartar.mutate(sesionId, { onError: (err) => setError(getApiErrorMessage(err)) })
  }

  function handleSeleccion(files: File[]) {
    const xlsx = files.filter((f) => /\.xlsx?$/i.test(f.name))
    const ignorados = files.filter((f) => !/\.xlsx?$/i.test(f.name))
    setAviso(
      ignorados.length
        ? `Se ignoraron ${ignorados.length} archivo(s) que no son Excel: ${ignorados.map((f) => f.name).join(', ')}`
        : '',
    )
    if (!xlsx.length) return
    setArchivosSeleccionados((prev) => {
      const nombres = new Set(prev.map((f) => f.name))
      return [...prev, ...xlsx.filter((f) => !nombres.has(f.name))]
    })
    setError('')
  }

  async function handleProcesar() {
    if (!archivosSeleccionados.length || hayProblemas) return
    setError('')
    try {
      const res = await subir.mutateAsync(archivosSeleccionados)
      setArchivosSeleccionados([])
      navigate(`/carga-semanal/${res.sesionId}`)
    } catch (err) {
      setError(getApiErrorMessage(err))
    }
  }

  return (
    <div className="space-y-6">
      {ConfirmUI}
      <div>
        <h1 className="font-primary text-2xl font-bold text-gray-900">Carga semanal de archivos</h1>
        <p className="text-sm text-gray-500 mt-1">
          Seleccioná los archivos, revisá los tipos detectados y presioná Procesar.
          El orden de aplicación es: Bajas → Cargos → POU → Árbol.
        </p>
      </div>

      {/* Selector */}
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <div
          className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-300 hover:bg-blue-50/20 transition-colors cursor-pointer"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleSeleccion(Array.from(e.dataTransfer.files)) }}
        >
          <DocumentArrowUpIcon className="w-10 h-10 mx-auto text-gray-300 mb-2" />
          <p className="text-sm text-gray-600">Arrastrá los Excel acá o hacé click para elegirlos</p>
          <p className="text-xs text-gray-400 mt-1">Podés subir Cargos + Bajas + Árbol + POU juntos</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            multiple
            className="hidden"
            onChange={(e) => { handleSeleccion(Array.from(e.target.files ?? [])); e.target.value = '' }}
          />
        </div>

        {archivosSeleccionados.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Archivos seleccionados ({archivosSeleccionados.length})
            </p>
            <ul className="divide-y divide-gray-100 border rounded">
              {archivosSeleccionados.map((f) => {
                const tipo = detectarTipoPorFilename(f.name)
                return (
                  <li key={f.name} className="flex items-center justify-between px-3 py-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base shrink-0">{tipo ? ICONO_TIPO[tipo as TipoCarga] : '📄'}</span>
                      <span className="font-mono text-gray-700 truncate">{f.name}</span>
                      {tipo
                        ? <span className="text-xs text-gray-400 shrink-0">— {LABEL_TIPO[tipo as TipoCarga]}</span>
                        : <span className="text-xs text-red-500 shrink-0">— tipo no reconocido</span>
                      }
                    </div>
                    <button
                      onClick={() => setArchivosSeleccionados((p) => p.filter((x) => x.name !== f.name))}
                      className="text-gray-400 hover:text-red-500 ml-3 shrink-0 text-lg leading-none"
                    >×</button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {aviso && (
          <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm px-3 py-2 rounded">{aviso}</div>
        )}

        {problemasSeleccion.sinTipo.length > 0 && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">
            No se reconoce el tipo de: <strong>{problemasSeleccion.sinTipo.map((f) => f.name).join(', ')}</strong>.
            El nombre debe contener Cargos_salud, Bajas_salud, Arbol_Salud, Ocupacion_POU o POU_Decreto.
            Quitalos o renombralos para poder procesar.
          </div>
        )}
        {problemasSeleccion.repetidos.map(([tipo, nombres]) => (
          <div key={tipo} className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">
            Hay {nombres.length} archivos de tipo <strong>{LABEL_TIPO[tipo]}</strong> ({nombres.join(', ')}).
            Una carga admite un solo archivo por tipo: dejá el que corresponda.
          </div>
        ))}

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!archivosSeleccionados.length || hayProblemas || subir.isPending}
            onClick={handleProcesar}
            className="btn-primary flex items-center gap-2 disabled:opacity-40"
          >
            {subir.isPending ? '⏳ Procesando...' : '▶ Procesar archivos'}
          </button>
          {archivosSeleccionados.length > 0 && (
            <button
              type="button"
              onClick={() => setArchivosSeleccionados([])}
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              Limpiar selección
            </button>
          )}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">{error}</div>
        )}
      </div>

      {/* Historial */}
      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">
          Historial de cargas
          {sesiones.some((s) => s.estado === 'procesando') && (
            <span className="ml-2 inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          )}
        </h2>

        {isLoading ? (
          <p className="text-sm text-gray-400">Cargando...</p>
        ) : isError ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded flex items-center justify-between gap-3">
            <span>No se pudo cargar el historial de cargas.</span>
            <button type="button" onClick={() => refetch()} className="underline font-medium shrink-0">Reintentar</button>
          </div>
        ) : sesiones.length === 0 ? (
          <p className="text-sm text-gray-400">Todavía no hay cargas registradas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  {['Tipo','Archivo','Estado','Fecha',''].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sesiones.map((s) => {
                  const informe = s.informe as Record<string, unknown> | null
                  const tieneConciliacion = !!(informe?.conciliacion)
                  return (
                  <Fragment key={s.id}>
                  <tr className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {tiposDe(s).map((t) => (
                        <div key={t}><span className="mr-1">{ICONO_TIPO[t]}</span>{LABEL_TIPO[t]}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-gray-600 max-w-[220px]">
                      {s.archivos.length === 0 ? '—' : s.archivos.map((a) => (
                        <div key={a.id} className="truncate" title={a.filename}>{a.filename}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${COLOR_ESTADO[s.estado]}`}>
                        {s.estado === 'procesando'              ? '⏳ procesando'
                        : s.estado === 'pendiente_confirmacion' ? '🔵 pendiente'
                        : s.estado === 'completado'             ? '✅ completado'
                        :                                         '❌ error'}
                      </span>
                      {s.estado === 'error' && s.errorMsg && (
                        <p className="text-red-600 text-xs mt-0.5 max-w-[320px] whitespace-normal break-words" title={s.errorMsg}>
                          {s.errorMsg}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">
                      {new Date(s.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex gap-2 items-center justify-end">
                        {s.estado === 'completado' && tieneConciliacion && (
                          <button
                            type="button"
                            className="px-2 py-1 rounded bg-gray-100 text-gray-600 text-xs hover:bg-gray-200"
                            onClick={() => setExpandido((p) => ({ ...p, [s.id]: !p[s.id] }))}
                          >
                            {expandido[s.id] ? '▲ ocultar' : '▼ conciliación'}
                          </button>
                        )}
                        {s.estado === 'completado' && generaPadron(s) && (
                          <button
                            type="button"
                            disabled={exportar.isPending}
                            className="px-2 py-1 rounded bg-gray-100 text-gray-700 text-xs hover:bg-gray-200 disabled:opacity-40"
                            onClick={() => handleExportar(s.id)}
                            title="Descargar el padrón procesado en Excel"
                          >
                            ↓ Excel
                          </button>
                        )}
                        {s.estado === 'pendiente_confirmacion' && (
                          <button
                            type="button"
                            className="px-2 py-1 rounded bg-blue-500 text-white text-xs font-medium hover:bg-blue-600"
                            onClick={() => navigate(`/carga-semanal/${s.id}`)}
                          >
                            Revisar
                          </button>
                        )}
                        {(s.estado === 'pendiente_confirmacion' || s.estado === 'error') && (
                          <button
                            type="button"
                            className="px-2 py-1 rounded bg-red-400 text-white text-xs font-medium hover:bg-red-500"
                            disabled={descartar.isPending}
                            onClick={() => handleDescartar(s.id)}
                          >
                            Descartar
                          </button>
                        )}
                        {s.estado === 'pendiente_confirmacion' && (
                          <button
                            type="button"
                            disabled={confirmar.isPending}
                            className="px-2 py-1 rounded bg-yellow-400 text-white text-xs font-semibold hover:bg-yellow-500 disabled:opacity-40"
                            onClick={() => handleConfirmar(s.id)}
                          >
                            {confirmar.isPending ? '...' : 'Confirmar'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expandido[s.id] && tieneConciliacion && (
                    <tr key={`${s.id}-conc`} className="bg-gray-50">
                      <td colSpan={5} className="px-4 pb-3">
                        <CardConciliacion informe={informe} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
