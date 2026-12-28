import { useState } from 'react'
import { ChevronDownIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { getApiErrorMessage } from '@/shared/lib/utils'
import {
  obtenerVersionNormaPou, useAnularVersionPou, useCargarResolucionPou, useVersionesNormaPou,
  type ResultadoResolucion, type VersionNormaListado,
} from '../hooks/usePouNorma'
import { exportarAnexoExcel, exportarAnexoPdf } from '../lib/exportarAnexoPou'

const ESTADO: Record<string, { label: string; cls: string }> = {
  en_autorizacion: { label: 'En proceso de autorización', cls: 'bg-amber-100 text-amber-800' },
  vigente: { label: 'Vigente', cls: 'bg-green-100 text-green-800' },
  reemplazada: { label: 'Reemplazada', cls: 'bg-gray-100 text-gray-600' },
  anulada: { label: 'Anulada', cls: 'bg-red-50 text-red-700' },
}
const fechaAr = (s: string | null) => (s ? new Date(s).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : '—')
const TIPO_ACCION: Record<string, string> = { alta: 'Alta', baja: 'Baja (No vigente)', transferencia: 'Transferencia', pasaje_pof: 'Pasaje a POF' }

function ModalCargarResolucion({ version, onClose }: { version: VersionNormaListado; onClose: () => void }) {
  const [resolucion, setResolucion] = useState('')
  const [resolucionGedo, setResolucionGedo] = useState('')
  const [anexoIf, setAnexoIf] = useState('')
  const [fecha, setFecha] = useState('')
  const [vigenteDesde, setVigenteDesde] = useState('')
  const [resultado, setResultado] = useState<ResultadoResolucion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cargar = useCargarResolucionPou()
  const valido = resolucion.trim().length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(fecha)

  async function confirmar() {
    setError(null)
    try {
      setResultado(await cargar.mutateAsync({
        id: version.id,
        body: {
          resolucion: resolucion.trim(), fechaResolucion: fecha,
          ...(resolucionGedo.trim() ? { resolucionGedo: resolucionGedo.trim() } : {}),
          ...(anexoIf.trim() ? { anexoIf: anexoIf.trim() } : {}),
          ...(vigenteDesde ? { vigenteDesde } : {}),
        },
      }))
    } catch (e) { setError(getApiErrorMessage(e)) }
  }

  const input = 'h-9 input w-full'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <span className="font-bold text-gray-900">
            {resultado ? `Versión ${version.numero} vigente` : `Cargar la resolución de la versión ${version.numero}`}
          </span>
          <button type="button" onClick={onClose} disabled={cargar.isPending} className="text-gray-400 hover:text-gray-600"><XMarkIcon className="w-5 h-5" /></button>
        </div>
        {!resultado ? (
          <div className="p-4 space-y-3 overflow-auto">
            <p className="text-xs text-gray-600">
              Expediente <strong>{version.expediente ?? '—'}</strong> · {version.acciones} acciones sobre cargos.
              Al confirmar se aplican: se crean los cargos, los dados de baja pasan a No vigente, se hacen las transferencias
              y los pasajes a POF quedan como solicitudes pendientes en Cargos Históricos. La norma anterior queda reemplazada.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">Número de resolución <span className="text-danger">*</span></label>
                <input value={resolucion} onChange={(e) => setResolucion(e.target.value)} placeholder="RESOL-2027-XXXX-GCABA-MSGC" className={input} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Número GEDO de la resolución</label>
                <input value={resolucionGedo} onChange={(e) => setResolucionGedo(e.target.value)} placeholder="RS-2027-XXXXXXXX-GCABA-MSGC" className={input} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Número del Anexo I (IF)</label>
                <input value={anexoIf} onChange={(e) => setAnexoIf(e.target.value)} placeholder="IF-2027-XXXXXXXX-GCABA-DGAYDRH" className={input} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Fecha de la resolución <span className="text-danger">*</span></label>
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={input} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Vigente desde</label>
                <input type="date" value={vigenteDesde} onChange={(e) => setVigenteDesde(e.target.value)} className={input} />
                <p className="text-[11px] text-gray-400 mt-0.5">Si queda vacío, la fecha de la resolución.</p>
              </div>
            </div>
            {error && <p className="text-sm text-danger">{error}</p>}
          </div>
        ) : (
          <div className="p-4 space-y-3 overflow-auto text-sm">
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2"><p className="text-xl font-bold">{resultado.cargosCreados.length}</p><p className="text-[11px] uppercase">Cargos creados</p></div>
              <div className="rounded-lg border border-red-200 bg-red-50 p-2"><p className="text-xl font-bold">{resultado.cargosNoVigentes.length}</p><p className="text-[11px] uppercase">A No vigente</p></div>
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-2"><p className="text-xl font-bold">{resultado.transferidos.length}</p><p className="text-[11px] uppercase">Transferidos</p></div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2"><p className="text-xl font-bold">{resultado.solicitudesPof}</p><p className="text-[11px] uppercase">Solicitudes a POF</p></div>
            </div>
            {resultado.cargosCreados.length > 0 && <p className="text-xs"><strong>Creados:</strong> <span className="font-mono">{resultado.cargosCreados.join(', ')}</span></p>}
            {resultado.cargosNoVigentes.length > 0 && <p className="text-xs"><strong>No vigentes:</strong> <span className="font-mono">{resultado.cargosNoVigentes.join(', ')}</span></p>}
            {resultado.transferidos.length > 0 && (
              <p className="text-xs"><strong>Transferidos:</strong> {resultado.transferidos.map((t) => (
                <span key={t.codigo} className="font-mono ml-1">{t.conservaCodigo ? t.codigo : `${t.codigo} → ${t.codigoFinal}`}</span>
              ))}</p>
            )}
            {resultado.solicitudesPof > 0 && <p className="text-xs text-indigo-800">Los pasajes a POF quedaron pendientes en Cargos Históricos para seguir su circuito de autorización.</p>}
            {resultado.avisos.map((a) => <p key={a} className="text-xs text-amber-700">{a}</p>)}
          </div>
        )}
        <div className="px-4 py-3 border-t border-gray-100 flex justify-end gap-2">
          {resultado ? (
            <button type="button" onClick={onClose} className="btn-secondary">Cerrar</button>
          ) : (
            <>
              <button type="button" onClick={onClose} disabled={cargar.isPending} className="btn-outline">Cancelar</button>
              <button type="button" onClick={confirmar} disabled={!valido || cargar.isPending} className="btn-primary disabled:opacity-40">
                {cargar.isPending ? 'Aplicando...' : 'Cargar resolución y aplicar'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function FilaVersion({ v, onCargar }: { v: VersionNormaListado; onCargar: () => void }) {
  const [abierta, setAbierta] = useState(false)
  const [detalle, setDetalle] = useState<Awaited<ReturnType<typeof obtenerVersionNormaPou>> | null>(null)
  const [bajando, setBajando] = useState(false)
  const anular = useAnularVersionPou()
  const est = ESTADO[v.estado] ?? { label: v.estado, cls: 'bg-gray-100 text-gray-600' }

  async function cargarDetalle() {
    const d = detalle ?? await obtenerVersionNormaPou(v.id)
    setDetalle(d)
    return d
  }
  async function bajar(tipo: 'xlsx' | 'pdf') {
    setBajando(true)
    try { const d = await cargarDetalle(); (tipo === 'xlsx' ? exportarAnexoExcel : exportarAnexoPdf)(v, d.filas) } finally { setBajando(false) }
  }

  return (
    <>
      <tr className="border-b border-gray-100 text-sm">
        <td className="px-3 py-2">
          <button type="button" onClick={async () => { if (!abierta) await cargarDetalle(); setAbierta((x) => !x) }} className="flex items-center gap-1 font-semibold text-gray-800">
            {abierta ? <ChevronDownIcon className="w-4 h-4" /> : <ChevronRightIcon className="w-4 h-4" />} {v.numero}
          </button>
        </td>
        <td className="px-3 py-2"><span className={`text-xs px-2 py-0.5 rounded font-semibold ${est.cls}`}>{est.label}</span></td>
        <td className="px-3 py-2 text-xs font-mono text-gray-700">{v.expediente ?? '—'}</td>
        <td className="px-3 py-2 text-xs">
          {v.resolucion ? <><span className="font-mono">{v.resolucion}</span>{v.resolucionGedo && <span className="block text-gray-400 font-mono">{v.resolucionGedo}</span>}</> : <span className="text-gray-400">—</span>}
        </td>
        <td className="px-3 py-2 text-xs text-gray-600">{fechaAr(v.vigenteDesde)}</td>
        <td className="px-3 py-2 text-xs text-gray-600 text-center">{v.acciones}</td>
        <td className="px-3 py-2">
          <div className="flex items-center justify-end gap-1.5">
            <button type="button" disabled={bajando} onClick={() => bajar('xlsx')} className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40">Anexo Excel</button>
            <button type="button" disabled={bajando} onClick={() => bajar('pdf')} className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40">Anexo PDF</button>
            {v.estado === 'en_autorizacion' && (
              <>
                <button type="button" onClick={onCargar} className="text-xs px-2.5 py-1 rounded bg-primary text-black font-semibold hover:opacity-90">Cargar resolución</button>
                <button type="button" disabled={anular.isPending}
                  onClick={() => { if (confirm(`¿Anular la versión ${v.numero}? No se aplicó ningún cambio de cargos.`)) anular.mutate(v.id) }}
                  className="text-xs px-2 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50">Anular</button>
              </>
            )}
          </div>
        </td>
      </tr>
      {abierta && detalle && (
        <tr className="border-b border-gray-100 bg-gray-50/60">
          <td colSpan={7} className="px-6 py-3 text-xs text-gray-700">
            {detalle.observaciones && <p className="mb-2">{detalle.observaciones}</p>}
            {detalle.acciones.length === 0 ? <p className="text-gray-400">Sin acciones sobre cargos.</p> : (
              <table className="text-xs">
                <tbody>
                  {detalle.acciones.map((a) => (
                    <tr key={a.id}>
                      <td className="pr-3 py-0.5 font-semibold">{TIPO_ACCION[a.tipo] ?? a.tipo}</td>
                      <td className="pr-3 py-0.5 font-mono">{a.codigoCargo ?? `${a.cantidad} cargo${a.cantidad !== 1 ? 's' : ''}`}</td>
                      <td className="pr-3 py-0.5">{a.siglaOrigen ?? ''}{a.siglaOrigen && a.siglaDestino ? ' → ' : ''}{a.siglaDestino ?? ''}</td>
                      <td className="pr-3 py-0.5 text-gray-500">{a.aplicadoAt ? `Aplicada ${fechaAr(a.aplicadoAt)}` : 'Pendiente'}</td>
                      <td className="py-0.5 font-mono text-gray-500">{a.codigosCreados?.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  )
}

/** Versiones de la norma POU en Cargos Históricos: anexo, carga de la resolución y anulación. */
export function VersionesNormaPou() {
  const { data = [], isLoading } = useVersionesNormaPou()
  const [abierto, setAbierto] = useState(true)
  const [cargando, setCargando] = useState<VersionNormaListado | null>(null)
  const enProceso = data.filter((v) => v.estado === 'en_autorizacion').length
  const th = 'px-3 py-2 text-left text-xs font-semibold text-gray-600'

  return (
    <div className="mx-6 mt-4 rounded-xl border border-gray-200 bg-white">
      <button type="button" onClick={() => setAbierto((x) => !x)} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        {abierto ? <ChevronDownIcon className="w-4 h-4 text-gray-500" /> : <ChevronRightIcon className="w-4 h-4 text-gray-500" />}
        <span className="text-sm font-bold text-gray-900">Norma POU · versiones</span>
        {enProceso > 0 && <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">{enProceso} en proceso de autorización</span>}
      </button>
      {abierto && (
        isLoading ? <p className="px-4 pb-4 text-sm text-gray-400">Cargando...</p> : (
          <table className="w-full">
            <thead className="bg-gray-50 border-y border-gray-100">
              <tr>
                <th className={th}>Versión</th><th className={th}>Estado</th><th className={th}>Expediente</th>
                <th className={th}>Resolución</th><th className={th}>Vigente desde</th><th className={`${th} text-center`}>Acciones</th><th className={th} />
              </tr>
            </thead>
            <tbody>
              {data.map((v) => <FilaVersion key={v.id} v={v} onCargar={() => setCargando(v)} />)}
            </tbody>
          </table>
        )
      )}
      {cargando && <ModalCargarResolucion version={cargando} onClose={() => setCargando(null)} />}
    </div>
  )
}
