import { useState } from 'react'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { capitalizar, capitalizarEtiqueta, getApiErrorMessage, nombrePersona } from '@/shared/lib/utils'
import { useDimCarreras } from '../../dotacion/hooks/useDimDotacion'
import { useBajasSinConcurso, useBajasANoVigente, usePreviewCargoBaja, useCrearCargoBaja, type FilaBajaSinConcurso, type FiltrosAnalisis, type SubtipoBajas } from '../hooks/useDimIncidencias'

const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'

function fecha(d: string | null | undefined) {
  if (!d) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(d).toLocaleDateString('es-AR')
}

/**
 * Bajas de 2026 en adelante sin concurso. "Con cargo": el cargo quedó vacante, sin concurso; la única acción es
 * pasarlo a No vigente. "Sin cargo": bajas a las que no se les pudo identificar el cargo (solo se informan).
 */
export function TabBajasSinConcurso({ filtros, onPage }: { filtros: FiltrosAnalisis; onPage: (p: number) => void }) {
  const user = useAuth((s) => s.user)
  const puedeGestionar = can(user, 'dim_incidencias', 'gestionar')
  const [subtipo, setSubtipo] = useState<SubtipoBajas>('con_cargo')
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const [confirmar, setConfirmar] = useState<string[] | null>(null)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useBajasSinConcurso({ ...filtros, subtipo, buscar: buscar || undefined })
  const pasar = useBajasANoVigente()
  const [creando, setCreando] = useState<FilaBajaSinConcurso | null>(null)
  const conCargo = subtipo === 'con_cargo'
  const rows = q.data?.rows ?? []
  const todasElegidas = rows.length > 0 && rows.every((r) => elegidas.has(r.id))

  function cambiarSubtipo(s: SubtipoBajas) { setSubtipo(s); setElegidas(new Set()); setMensaje(null); onPage(1) }
  function alternar(id: string) {
    setElegidas((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  function alternarTodas() {
    setElegidas((prev) => {
      const n = new Set(prev)
      if (todasElegidas) rows.forEach((r) => n.delete(r.id)); else rows.forEach((r) => n.add(r.id))
      return n
    })
  }
  function aplicar(ids: string[]) {
    pasar.mutate(ids, {
      onSuccess: (r) => {
        setConfirmar(null); setElegidas(new Set())
        setMensaje({ ok: true, texto: `${r.aplicadas} ${r.aplicadas === 1 ? 'cargo pasó' : 'cargos pasaron'} a No vigente${r.omitidas.length ? ` (${r.omitidas.length} ya no correspondían)` : ''}.` })
      },
      onError: (e) => { setConfirmar(null); setMensaje({ ok: false, texto: getApiErrorMessage(e) }) },
    })
  }

  const SUBTABS: { key: SubtipoBajas; label: string; n?: number }[] = [
    { key: 'con_cargo', label: 'Con cargo', n: q.data?.conteos.conCargo },
    { key: 'sin_cargo', label: 'Sin cargo', n: q.data?.conteos.sinCargo },
  ]

  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-gray-50">
      <div className="px-6 pt-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 shadow-sm">
          {SUBTABS.map((t) => (
            <button key={t.key} onClick={() => cambiarSubtipo(t.key)}
              className={`px-4 py-1.5 text-sm font-semibold rounded-md transition-colors ${subtipo === t.key ? 'bg-navy text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
              {t.label}{t.n !== undefined && <span className={`ml-1.5 text-xs ${subtipo === t.key ? 'text-white/70' : 'text-gray-400'}`}>({t.n.toLocaleString('es-AR')})</span>}
            </button>
          ))}
        </div>
        <div className="relative w-full max-w-sm">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
          <input type="search" value={texto} onChange={(e) => { setTexto(e.target.value); onPage(1) }}
            placeholder="Buscar por nombre, CUIL, id SIAL rol o cargo"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30" />
        </div>
        {conCargo && puedeGestionar && elegidas.size > 0 && (
          <button onClick={() => setConfirmar([...elegidas])} className="ml-auto px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700">
            Pasar {elegidas.size} a No vigente
          </button>
        )}
      </div>
      <p className="px-6 pt-2 pb-3 text-sm text-gray-600">
        {conCargo
          ? 'Bajas de 2026 en adelante cuyo cargo quedó vacante y sin concurso. Si el cargo no se va a concursar, pasalo a No vigente.'
          : 'Bajas de 2026 en adelante a las que no se les pudo identificar el cargo. Si la baja tenía un cargo real, crealo: queda En validación y se puede usar en un alta por baja.'}
      </p>
      {mensaje && (
        <p className={`mx-6 mb-3 rounded-lg border px-4 py-2 text-sm ${mensaje.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{mensaje.texto}</p>
      )}
      <div className="flex-1 overflow-auto px-6 pb-4">
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          {q.isLoading && <p className="p-4 text-sm text-gray-400">Cargando...</p>}
          {q.isError && <p className="p-4 text-sm text-red-600">No se pudo cargar el listado. Probá de nuevo en unos minutos.</p>}
          {q.data && !rows.length && (
            <p className="p-4 text-sm text-gray-400">{buscar ? 'No hay bajas que coincidan con la búsqueda.' : conCargo ? 'No hay bajas con cargo pendientes.' : 'No hay bajas sin cargo.'}</p>
          )}
          {!!rows.length && (
            <table className="min-w-full text-sm">
              <thead className="bg-navy sticky top-0 z-10">
                <tr>
                  {conCargo && puedeGestionar && (
                    <th className={TH}><input type="checkbox" checked={todasElegidas} onChange={alternarTodas} aria-label="Elegir todas" /></th>
                  )}
                  {['Fecha de baja', 'Persona', 'Puesto', 'Efector', ...(conCargo ? ['Cargo'] : []), 'Documento de baja', ...(puedeGestionar ? [''] : [])].map((h, i) => (
                    <th key={`${h}-${i}`} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-b border-gray-200 last:border-b-0 transition-colors ${elegidas.has(r.id) ? 'bg-red-50' : 'odd:bg-white even:bg-gray-50 hover:bg-primary/10'}`}>
                    {conCargo && puedeGestionar && (
                      <td className="px-4 py-3 align-top"><input type="checkbox" checked={elegidas.has(r.id)} onChange={() => alternar(r.id)} aria-label="Elegir" /></td>
                    )}
                    <td className="px-4 py-3 align-top whitespace-nowrap font-semibold text-gray-900">{fecha(r.fechaBaja)}</td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                      <p className="font-mono text-[11px] text-gray-400">{r.idSialRol ?? '—'}{r.cuil ? ` · CUIL ${r.cuil}` : ''}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-gray-900">{capitalizar(r.literalPuesto) || '—'}</p>
                      {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      <span className="mt-1 inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary-dark">CR {r.codigoRegistro}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-gray-800">{r.efector}</p>
                      {r.efectorNombre && r.efectorNombre !== r.efector && <p className="text-xs text-gray-500">{capitalizarEtiqueta(r.efectorNombre)}</p>}
                    </td>
                    {conCargo && (
                      <td className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-semibold text-gray-900">{r.codigoCargo}</p>
                        <span className="mt-1 inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          {r.estadoCargo ?? '—'}{r.subEstadoCargo ? ` / ${r.subEstadoCargo}` : ''}
                        </span>
                      </td>
                    )}
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs text-gray-700">{r.docRespBaja ?? '—'}</p>
                      {r.motivoBaja && <p className="text-xs text-gray-500">{capitalizar(r.motivoBaja)}</p>}
                    </td>
                    {!conCargo && puedeGestionar && (
                      <td className="px-4 py-3 align-top text-right">
                        <button onClick={() => setCreando(r)}
                          className="whitespace-nowrap px-3 py-1.5 text-xs font-semibold rounded-lg border border-secondary text-secondary-dark hover:bg-secondary/10">
                          Crear cargo
                        </button>
                      </td>
                    )}
                    {conCargo && puedeGestionar && (
                      <td className="px-4 py-3 align-top text-right">
                        <button onClick={() => setConfirmar([r.id])} disabled={pasar.isPending}
                          className="whitespace-nowrap px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50">
                          Pasar a No vigente
                        </button>
                      </td>
                    )}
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
      {creando && (
        <ModalCrearCargo baja={creando} onCerrar={() => setCreando(null)}
          onCreado={(codigo) => { setCreando(null); setMensaje({ ok: true, texto: `Se creó el cargo ${codigo} (En validación). Ya se puede usar en un alta por baja.` }) }} />
      )}
      {confirmar && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md space-y-4">
            <h2 className="text-base font-semibold">Pasar a No vigente</h2>
            <p className="text-sm text-gray-600">
              {confirmar.length === 1 ? 'El cargo de esta baja' : `Los cargos de estas ${confirmar.length} bajas`} pasa{confirmar.length === 1 ? '' : 'n'} a
              <strong> No vigente</strong> y la incidencia queda resuelta. Hacelo solo si el cargo no se va a concursar.
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmar(null)} className="px-4 py-2 text-sm border rounded-lg hover:bg-gray-50">Cancelar</button>
              <button onClick={() => aplicar(confirmar)} disabled={pasar.isPending} className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
                {pasar.isPending ? 'Aplicando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ModalCrearCargo({ baja, onCerrar, onCreado }: { baja: FilaBajaSinConcurso; onCerrar: () => void; onCreado: (codigo: string) => void }) {
  const preview = usePreviewCargoBaja(baja.id)
  const crear = useCrearCargoBaja()
  const { data: carreras = [] } = useDimCarreras()
  const p = preview.data
  const [espElegida, setEspElegida] = useState<number | ''>('')
  const espFinal = espElegida !== '' ? espElegida : p?.especialidadId ?? null
  const falta = !!p?.requiereEspecialidad && !espFinal
  const carrera = carreras.find((c) => c.codigoRegistro === p?.codigoRegistro)?.litCodReg
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md space-y-4">
        <h2 className="text-base font-semibold">Crear cargo para la baja</h2>
        <p className="text-sm text-gray-600">
          {nombrePersona(baja.apellidoNombre) || baja.idSialRol} · {fecha(baja.fechaBaja)}
        </p>
        {preview.isLoading && <p className="text-sm text-gray-400">Cargando…</p>}
        {preview.isError && <p className="text-sm text-red-600">{getApiErrorMessage(preview.error)}</p>}
        {p && (
          <dl className="grid grid-cols-3 gap-y-1.5 text-sm">
            <dt className="text-gray-500">Código</dt><dd className="col-span-2 font-mono font-semibold">{p.prefijo ? `${p.prefijo}-#####` : 'Sin regla de código'}</dd>
            <dt className="text-gray-500">Puesto</dt><dd className="col-span-2">{capitalizar(p.literalPuesto) || '—'}</dd>
            <dt className="text-gray-500">Especialidad</dt>
            <dd className="col-span-2">
              {p.opcionesEspecialidad.length > 0 ? (
                <select value={espFinal ?? ''} onChange={(e) => setEspElegida(e.target.value ? Number(e.target.value) : '')}
                  className={`w-full border rounded-lg px-2 py-1.5 text-sm ${falta ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}>
                  <option value="">{p.requiereEspecialidad ? 'Elegí la especialidad (obligatoria)' : 'Sin especialidad'}</option>
                  {p.opcionesEspecialidad.map((o) => <option key={o.id} value={o.id}>{capitalizar(o.nombre)}</option>)}
                </select>
              ) : (capitalizar(p.especialidad) || '—')}
              {falta && <span className="block text-xs text-red-600 mt-1">Los cargos CPH no pueden quedar sin especialidad.</span>}
            </dd>
            <dt className="text-gray-500">Carrera</dt><dd className="col-span-2">CR {p.codigoRegistro}{carrera ? ` · ${capitalizarEtiqueta(carrera)}` : ''}</dd>
            <dt className="text-gray-500">Efector</dt><dd className="col-span-2 font-mono">{p.efector ?? '—'}</dd>
            <dt className="text-gray-500">Estado</dt><dd className="col-span-2">En validación / Vacante</dd>
          </dl>
        )}
        {crear.isError && <p className="text-sm text-red-600">{getApiErrorMessage(crear.error)}</p>}
        <div className="flex justify-end gap-3">
          <button onClick={onCerrar} className="px-4 py-2 text-sm border rounded-lg hover:bg-gray-50">Cancelar</button>
          <button disabled={!p?.prefijo || crear.isPending || falta}
            onClick={() => crear.mutate({ id: baja.id, especialidadId: espFinal }, { onSuccess: (r) => onCreado(r.codigoCargo) })}
            className="px-4 py-2 text-sm bg-secondary text-white rounded-lg hover:opacity-90 disabled:opacity-50">
            {crear.isPending ? 'Creando…' : 'Crear cargo'}
          </button>
        </div>
      </div>
    </div>
  )
}
