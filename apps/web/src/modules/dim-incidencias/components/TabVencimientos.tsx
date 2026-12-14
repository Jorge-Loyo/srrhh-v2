import { useState } from 'react'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { capitalizar, capitalizarEtiqueta, getApiErrorMessage, nombrePersona } from '@/shared/lib/utils'
import { useDimEfectores } from '../../dotacion/hooks/useDimDotacion'
import {
  useVencimientos, useAlertasVencimiento, useGuardarAlertaVencimiento, useEliminarAlertaVencimiento,
  type FiltrosAnalisis, type RangoVencimiento, type TipoVencimiento,
} from '../hooks/useDimIncidencias'

const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'
const LABEL_TIPO: Record<TipoVencimiento, string> = { conduccion: 'Conducción', estructura: 'Estructura' }

function fecha(d: string | null | undefined) {
  if (!d) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(d).toLocaleDateString('es-AR')
}
/** Semáforo: vencido o ≤30 días rojo, ≤90 ámbar, el resto gris. */
function claseDias(d: number) {
  if (d <= 30) return 'border-red-200 bg-red-50 text-red-700'
  if (d <= 90) return 'border-amber-200 bg-amber-50 text-amber-800'
  return 'border-gray-200 bg-gray-50 text-gray-700'
}
function textoDias(d: number) {
  if (d === 0) return 'Vence hoy'
  const n = Math.abs(d)
  const dias = n === 1 ? 'día' : 'días'
  if (d < 0) return `Venció hace ${n} ${dias}`
  return `${n === 1 ? 'Falta' : 'Faltan'} ${n} ${dias}`
}

/** Alertas por rol: cada una avisa al rol (notificación) cuando a un puesto le faltan esos días o menos. */
function ModalAlertas({ onCerrar, puedeGestionar }: { onCerrar: () => void; puedeGestionar: boolean }) {
  const q = useAlertasVencimiento()
  const guardar = useGuardarAlertaVencimiento()
  const eliminar = useEliminarAlertaVencimiento()
  const { data: efectores } = useDimEfectores()
  const [rolSlug, setRolSlug] = useState('')
  const [dias, setDias] = useState('60')
  const [tipo, setTipo] = useState<'' | TipoVencimiento>('')
  const [efector, setEfector] = useState('')
  const [error, setError] = useState('')
  const roles = q.data?.roles ?? []
  function agregar() {
    setError('')
    const n = Number(dias)
    if (!rolSlug) { setError('Elegí el rol que recibe el aviso'); return }
    if (!Number.isInteger(n) || n < 0 || n > 730) { setError('Los días tienen que ser un número entre 0 y 730'); return }
    guardar.mutate({ rolSlug, dias: n, tipo: tipo || null, efector: efector || null }, {
      onSuccess: () => { setDias('60'); setTipo(''); setEfector('') },
      onError: (e) => setError(getApiErrorMessage(e)),
    })
  }
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-2xl space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-base font-semibold">Alertas de vencimiento</h2>
            <p className="text-sm text-gray-600">Cada alerta le avisa a un rol, con una notificación, cuando a un puesto le faltan esos días o menos para vencer.</p>
          </div>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600 text-xl leading-none" aria-label="Cerrar">×</button>
        </div>
        {q.isLoading && <p className="text-sm text-gray-400">Cargando…</p>}
        {!!q.data && (
          <div className="rounded-lg border border-gray-200 overflow-hidden">
            {!q.data.alertas.length && <p className="p-3 text-sm text-gray-400">Todavía no hay alertas configuradas.</p>}
            {q.data.alertas.map((a) => (
              <div key={a.id} className="flex items-center gap-3 px-3 py-2 border-b last:border-b-0 text-sm">
                <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${a.activa ? 'border-navy bg-navy text-white' : 'border-gray-300 bg-gray-100 text-gray-500'}`}>{a.dias} días</span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900">{capitalizarEtiqueta(a.rol.nombre)}</p>
                  <p className="text-xs text-gray-500">{a.tipo ? LABEL_TIPO[a.tipo] : 'Conducción y estructura'} · {a.efector ?? 'Todos los efectores'}</p>
                </div>
                {puedeGestionar && (
                  <>
                    <button onClick={() => guardar.mutate({ id: a.id, activa: !a.activa })} className="text-xs text-gray-600 hover:underline">{a.activa ? 'Pausar' : 'Activar'}</button>
                    <button onClick={() => eliminar.mutate(a.id)} className="text-xs text-red-600 hover:underline">Eliminar</button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {puedeGestionar && (
          <div className="rounded-lg bg-gray-50 p-3 space-y-3">
            <p className="text-sm font-semibold text-gray-800">Nueva alerta</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-gray-600">Rol que recibe el aviso
                <select value={rolSlug} onChange={(e) => setRolSlug(e.target.value)} className="mt-1 w-full h-9 border rounded px-2 text-sm bg-white">
                  <option value="">Elegí un rol</option>
                  {roles.map((r) => <option key={r.slug} value={r.slug}>{capitalizarEtiqueta(r.nombre)}</option>)}
                </select>
              </label>
              <label className="text-xs text-gray-600">Avisar cuando falten (días)
                <input type="number" min={0} max={730} value={dias} onChange={(e) => setDias(e.target.value)} className="mt-1 w-full h-9 border rounded px-2 text-sm" />
              </label>
              <label className="text-xs text-gray-600">Tipo de puesto
                <select value={tipo} onChange={(e) => setTipo(e.target.value as '' | TipoVencimiento)} className="mt-1 w-full h-9 border rounded px-2 text-sm bg-white">
                  <option value="">Conducción y estructura</option>
                  <option value="conduccion">Conducción</option>
                  <option value="estructura">Estructura</option>
                </select>
              </label>
              <label className="text-xs text-gray-600">Efector
                <select value={efector} onChange={(e) => setEfector(e.target.value)} className="mt-1 w-full h-9 border rounded px-2 text-sm bg-white">
                  <option value="">Todos</option>
                  {(efectores ?? []).map((e) => <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}</option>)}
                </select>
              </label>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end">
              <button onClick={agregar} disabled={guardar.isPending} className="px-4 py-2 text-sm bg-navy text-white rounded-lg hover:opacity-90 disabled:opacity-50">
                {guardar.isPending ? 'Guardando…' : 'Agregar alerta'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function TabVencimientos({ filtros, onPage }: { filtros: FiltrosAnalisis; onPage: (p: number) => void }) {
  const user = useAuth((s) => s.user)
  const puedeGestionar = can(user, 'dim_incidencias', 'gestionar')
  const [rango, setRango] = useState<RangoVencimiento>('90')
  const [tipo, setTipo] = useState<TipoVencimiento | undefined>()
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const [alertas, setAlertas] = useState(false)
  const q = useVencimientos({ ...filtros, rango, tipo, buscar: buscar || undefined })
  const c = q.data?.conteos
  const RANGOS: { key: RangoVencimiento; label: string; n?: number }[] = [
    { key: 'vencidos', label: 'Vencidos', n: c?.vencidos },
    { key: '30', label: 'En 30 días', n: c?.d30 },
    { key: '90', label: 'En 90 días', n: c?.d90 },
    { key: '365', label: 'En un año', n: c?.d365 },
    { key: 'todos', label: 'Todos', n: c?.todos },
  ]
  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-gray-50">
      <div className="px-6 pt-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
          <input type="search" value={texto} onChange={(e) => { setTexto(e.target.value); onPage(1) }}
            placeholder="Buscar por nombre, CUIL, id SIAL rol o cargo"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30" />
        </div>
        <div className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 shadow-sm">
          {([undefined, 'conduccion', 'estructura'] as const).map((t) => (
            <button key={t ?? 'ambos'} onClick={() => { setTipo(t); onPage(1) }}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md ${tipo === t ? 'bg-navy text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
              {t ? LABEL_TIPO[t] : 'Conducción y estructura'}
            </button>
          ))}
        </div>
        <button onClick={() => setAlertas(true)} className="ml-auto px-4 py-2 text-sm font-semibold rounded-lg border border-navy text-navy hover:bg-navy/5">
          🔔 Alertas por rol
        </button>
      </div>
      <div className="px-6 pt-3 pb-3 flex flex-wrap gap-2">
        {RANGOS.map((r) => (
          <button key={r.key} onClick={() => { setRango(r.key); onPage(1) }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${rango === r.key ? 'border-navy bg-navy text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}>
            {r.label}{r.n !== undefined && ` (${r.n.toLocaleString('es-AR')})`}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto px-6 pb-4">
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          {q.isLoading && <p className="p-4 text-sm text-gray-400">Cargando...</p>}
          {q.isError && <p className="p-4 text-sm text-red-600">No se pudo cargar el listado. Probá de nuevo en unos minutos.</p>}
          {q.data && !q.data.rows.length && <p className="p-4 text-sm text-gray-400">No hay puestos que venzan en este rango.</p>}
          {!!q.data?.rows.length && (
            <table className="min-w-full text-sm">
              <thead className="bg-navy sticky top-0 z-10">
                <tr>{['Vence', 'Persona', 'Puesto', 'Efector', 'Cargo', 'Tipo'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => (
                  <tr key={r.idSialRol} className="border-b border-gray-200 last:border-b-0 odd:bg-white even:bg-gray-50">
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <p className="font-semibold text-gray-900">{fecha(r.puestoHasta)}</p>
                      <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${claseDias(r.dias)}`}>{textoDias(r.dias)}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                      <p className="font-mono text-[11px] text-gray-400">{r.idSialRol}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-gray-900">{capitalizar(r.literalPuesto) || '—'}</p>
                      {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      {r.descRep && <p className="text-xs text-gray-500">{capitalizarEtiqueta(r.descRep)}</p>}
                      <p className="text-[11px] text-gray-400">Desde {fecha(r.puestoDesde)}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-gray-800">{r.efector ?? '—'}</p>
                      {r.efectorNombre && r.efectorNombre !== r.efector && <p className="text-xs text-gray-500">{capitalizarEtiqueta(r.efectorNombre)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-gray-800">{r.codigoCargo ?? '—'}</td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${r.tipo === 'estructura' ? 'border-sky-200 bg-sky-50 text-sky-800' : 'border-violet-200 bg-violet-50 text-violet-800'}`}>{LABEL_TIPO[r.tipo]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {q.data && (
            <div className="flex items-center justify-between px-4 py-2 border-t bg-gray-50 text-xs text-gray-500">
              <span>{q.data.total.toLocaleString('es-AR')} resultados</span>
              {q.data.pages > 1 && (
                <div className="flex items-center gap-3">
                  <button disabled={q.data.page === 1} onClick={() => onPage(q.data!.page - 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">←</button>
                  <span>{q.data.page} / {q.data.pages}</span>
                  <button disabled={q.data.page >= q.data.pages} onClick={() => onPage(q.data!.page + 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">→</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {alertas && <ModalAlertas onCerrar={() => setAlertas(false)} puedeGestionar={puedeGestionar} />}
    </div>
  )
}
