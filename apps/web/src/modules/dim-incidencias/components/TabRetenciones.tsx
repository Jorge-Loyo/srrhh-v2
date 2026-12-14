import { useState, type ReactNode } from 'react'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { capitalizar, capitalizarEtiqueta, nombrePersona } from '@/shared/lib/utils'
import { useRetenciones, type EstadoRetencion, type FiltrosAnalisis, type FilaRetencion, type PersonaRetencion } from '../hooks/useDimIncidencias'

const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'

function fecha(d: string | null | undefined) {
  if (!d) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(d).toLocaleDateString('es-AR')
}
const esRetencion = (s: string | null) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().startsWith('retencion')
/** Destinos ordenados: primero donde está activo, después otros cargos que también retiene. */
const ordenarDestinos = (d: PersonaRetencion[]) => [...d].sort((a, b) => Number(esRetencion(a.situacionRevista)) - Number(esRetencion(b.situacionRevista)))

function Caja({ titulo, color, children }: { titulo: string; color: string; children: ReactNode }) {
  return (
    <div className={`rounded-xl border-2 p-3 ${color}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide opacity-70 mb-1.5">{titulo}</p>
      {children}
    </div>
  )
}
function Flecha({ texto }: { texto: string }) {
  return (
    <div className="flex flex-col items-center py-1 text-gray-400">
      <span className="text-[11px] font-semibold">{texto}</span>
      <span className="text-lg leading-none">↓</span>
    </div>
  )
}
function LineaCargo({ p, conNombre }: { p: PersonaRetencion; conNombre?: boolean }) {
  return (
    <div className="text-sm">
      {conNombre && <p className="font-semibold text-gray-900">{nombrePersona(p.apellidoNombre) || p.idSialRol}</p>}
      <p className="text-gray-800">{capitalizar(p.literalPuesto) || '—'}{p.especialidad && <span className="text-gray-500"> · {capitalizar(p.especialidad)}</span>}</p>
      <p className="font-mono text-[11px] text-gray-500">
        {p.codigoCargo ?? 'Sin cargo'} · {p.efector ?? '—'} · desde {fecha(p.desde)}
        {esRetencion(p.situacionRevista) && <span className="ml-1 rounded bg-violet-100 px-1 font-sans font-semibold text-violet-700">también lo retiene</span>}
      </p>
    </div>
  )
}

/** Mapa de una retención: a dónde se fue el titular, qué cargo retiene y quién lo suple. */
function MapaRetencion({ r, onClose }: { r: FilaRetencion; onClose: () => void }) {
  const destinos = ordenarDestinos(r.destinos)
  return (
    <aside className="w-[26rem] shrink-0 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-2 p-4 border-b">
        <div>
          <p className="text-sm font-semibold text-gray-900">{nombrePersona(r.apellidoNombre) || r.idSialRol}</p>
          <p className="font-mono text-[11px] text-gray-500">{r.idSialRol}{r.cuil ? ` · CUIL ${r.cuil}` : ''}</p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none" aria-label="Cerrar">×</button>
      </div>
      <div className="p-4">
        <Caja titulo="Se fue a" color="border-sky-200 bg-sky-50 text-sky-900">
          {destinos.length
            ? <div className="space-y-2">{destinos.map((d) => <LineaCargo key={d.idSialRol} p={d} />)}</div>
            : <p className="text-sm">No tiene otro cargo activo en Salud: se fue fuera del Ministerio o el destino no está en el padrón.</p>}
        </Caja>
        <Flecha texto="conserva" />
        <Caja titulo="Cargo retenido" color="border-violet-300 bg-violet-50 text-violet-900">
          <p className="font-mono text-sm font-semibold">{r.codigoCargo ?? 'Sin cargo'}</p>
          <p className="text-sm text-gray-800">{capitalizar(r.literalPuesto) || '—'}{r.especialidad && <span className="text-gray-500"> · {capitalizar(r.especialidad)}</span>}</p>
          <p className="text-xs text-gray-600">{r.efector}{r.efectorNombre && r.efectorNombre !== r.efector ? ` · ${capitalizarEtiqueta(r.efectorNombre)}` : ''}</p>
          <p className="mt-1 text-xs text-gray-600">En el padrón desde {fecha(r.desde)}{r.puestoHasta ? ` · hasta ${fecha(r.puestoHasta)}` : ''}</p>
          {r.docRetencion && <p className="text-xs text-gray-600">Documento: <span className="font-mono">{r.docRetencion}</span></p>}
        </Caja>
        <Flecha texto="lo suple" />
        <Caja titulo={`Suplente${r.suplentes.length > 1 ? 's' : ''}${r.reemplazo ? ` · ${r.reemplazo}` : ''}`} color={r.suplentes.length ? 'border-green-300 bg-green-50 text-green-900' : 'border-amber-300 bg-amber-50 text-amber-900'}>
          {r.suplentes.length
            ? <div className="space-y-2">{r.suplentes.map((s) => <LineaCargo key={s.idSialRol} p={s} conNombre />)}</div>
            : <p className="text-sm">{r.reemplazo ? `El cargo de reemplazo ${r.reemplazo} está vacante.` : 'No tiene cargo de reemplazo.'}</p>}
        </Caja>
      </div>
    </aside>
  )
}

export function TabRetenciones({ filtros, onPage }: { filtros: FiltrosAnalisis; onPage: (p: number) => void }) {
  const [estado, setEstado] = useState<EstadoRetencion>('todas')
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const q = useRetenciones({ ...filtros, estado, buscar: buscar || undefined })
  const [sel, setSel] = useState<FilaRetencion | null>(null)
  const c = q.data?.conteos
  const CHIPS: { key: EstadoRetencion; label: string; n?: number }[] = [
    { key: 'todas', label: 'Todas', n: c?.todas },
    { key: 'con_suplente', label: 'Con suplente', n: c?.conSuplente },
    { key: 'sin_suplente', label: 'Sin suplente', n: c?.sinSuplente },
    { key: 'sin_destino', label: 'Sin destino en Salud', n: c?.sinDestino },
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
        <p className="text-sm text-gray-600">Titulares con retención de cargo: a dónde se fueron y quién los suple. Tocá una fila para ver el mapa.</p>
      </div>
      <div className="px-6 pt-3 pb-3 flex flex-wrap gap-2">
        {CHIPS.map((ch) => (
          <button key={ch.key} onClick={() => { setEstado(ch.key); setSel(null); onPage(1) }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${estado === ch.key ? 'border-navy bg-navy text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}>
            {ch.label}{ch.n !== undefined && ` (${ch.n.toLocaleString('es-AR')})`}
          </button>
        ))}
      </div>
      <div className="flex flex-1 overflow-hidden px-6 pb-4 gap-4">
        <div className="flex-1 overflow-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          {q.isLoading && <p className="p-4 text-sm text-gray-400">Cargando...</p>}
          {q.isError && <p className="p-4 text-sm text-red-600">No se pudo cargar el listado. Probá de nuevo en unos minutos.</p>}
          {q.data && !q.data.rows.length && <p className="p-4 text-sm text-gray-400">No hay retenciones con estos filtros.</p>}
          {!!q.data?.rows.length && (
            <table className="min-w-full text-sm">
              <thead className="bg-navy sticky top-0 z-10">
                <tr>{['Titular', 'Cargo retenido', 'Se fue a', 'Suplente'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => {
                  const destino = ordenarDestinos(r.destinos)[0]
                  return (
                    <tr key={r.idSialRol} onClick={() => setSel((p) => (p?.idSialRol === r.idSialRol ? null : r))}
                      className={`cursor-pointer border-b border-gray-200 last:border-b-0 transition-colors ${sel?.idSialRol === r.idSialRol ? 'bg-blue-50' : 'odd:bg-white even:bg-gray-50 hover:bg-primary/10'}`}>
                      <td className="px-4 py-3 align-top">
                        <p className="text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                        <p className="font-mono text-[11px] text-gray-400">{r.idSialRol}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-semibold text-violet-800">{r.codigoCargo ?? '—'}</p>
                        <p className="text-xs text-gray-700">{capitalizar(r.literalPuesto) || '—'}</p>
                        <p className="font-mono text-[11px] text-gray-500">{r.efector ?? '—'}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {destino ? (
                          <>
                            <p className="text-xs text-gray-800">{capitalizar(destino.literalPuesto) || '—'}</p>
                            <p className="font-mono text-[11px] text-gray-500">{destino.codigoCargo ?? 'Sin cargo'} · {destino.efector ?? '—'}</p>
                            {r.destinos.length > 1 && <p className="text-[11px] text-gray-400">y {r.destinos.length - 1} más</p>}
                          </>
                        ) : <span className="inline-flex rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600">Fuera de Salud</span>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {r.suplentes.length ? (
                          <>
                            <p className="text-xs text-gray-900">{nombrePersona(r.suplentes[0]!.apellidoNombre) || r.suplentes[0]!.idSialRol}</p>
                            <p className="font-mono text-[11px] text-gray-500">{r.reemplazo}</p>
                          </>
                        ) : (
                          <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            {r.reemplazo ? `Vacante · ${r.reemplazo}` : 'Sin reemplazo'}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        {sel && <MapaRetencion r={sel} onClose={() => setSel(null)} />}
      </div>
      {q.data && (
        <div className="flex items-center justify-between px-6 py-2 border-t bg-gray-50 text-xs text-gray-500">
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
  )
}
