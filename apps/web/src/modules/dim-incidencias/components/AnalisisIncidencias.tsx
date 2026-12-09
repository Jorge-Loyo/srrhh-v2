import { useState, type ReactNode } from 'react'
import { capitalizar, capitalizarEtiqueta } from '@/shared/lib/utils'
import { useDebounce } from '@/shared/hooks/useDebounce'
import {
  useDesaparicionSinBaja,
  useCamposCambiados,
  useBloqueados,
  usePuestosSinCargo,
  LABEL_CAMPO_PADRON,
  type FiltrosAnalisis,
  type PaginaAnalisis,
  type SesionesComparadas,
  type CambioCampo,
  type FilaBloqueado,
} from '../hooks/useDimIncidencias'

function fecha(d: string | null | undefined) {
  if (!d) return '—'
  // Las fechas "YYYY-MM-DD" se interpretan en UTC y se verían un día antes: se formatean sin pasar por Date.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(d).toLocaleDateString('es-AR')
}

function esPar(s: PaginaAnalisis<unknown>['sesiones']): s is SesionesComparadas {
  return !!s && !Array.isArray(s) && 'actual' in s
}

/** Valor anterior (tachado, rojo) → valor nuevo (verde): la diferencia salta a la vista. */
export function DiffCampo({ cambio }: { cambio: CambioCampo }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-36 shrink-0 text-gray-500">{LABEL_CAMPO_PADRON[cambio.campo]}</span>
      <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 line-through">{cambio.anterior ?? '—'}</span>
      <span className="text-gray-400">→</span>
      <span className="px-1.5 py-0.5 rounded bg-green-50 text-green-700 font-medium">{cambio.nuevo ?? '—'}</span>
    </div>
  )
}

function Estado({ cargando, error, vacio, mensajeVacio }: { cargando: boolean; error: boolean; vacio: boolean; mensajeVacio: string }) {
  if (cargando) return <p className="p-4 text-sm text-gray-400">Cargando...</p>
  if (error) return <p className="p-4 text-sm text-red-600">No se pudo cargar el listado. Probá de nuevo en unos minutos.</p>
  if (vacio) return <p className="p-4 text-sm text-gray-400">{mensajeVacio}</p>
  return null
}

function Paginacion({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between px-4 py-2 border-t bg-gray-50 text-xs text-gray-500 shrink-0">
      <span>{total.toLocaleString('es-AR')} resultados</span>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <button disabled={page === 1} onClick={() => onPage(page - 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">←</button>
          <span>{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">→</button>
        </div>
      )}
    </div>
  )
}

function Comparacion({ sesiones }: { sesiones: PaginaAnalisis<unknown>['sesiones'] }) {
  if (!esPar(sesiones)) return null
  return (
    <p className="px-4 py-2 text-xs text-gray-500 bg-blue-50 border-b border-blue-100">
      Comparando la carga del <strong>{fecha(sesiones.actual.fechaArchivo ?? sesiones.actual.finalizadoAt)}</strong> contra
      la anterior del <strong>{fecha(sesiones.anterior.fechaArchivo ?? sesiones.anterior.finalizadoAt)}</strong>.
    </p>
  )
}

const MENSAJE_SIN_COMPARACION = 'Hacen falta al menos dos cargas completadas para comparar el padrón.'

function Tabla({ cabeceras, children }: { cabeceras: string[]; children: ReactNode }) {
  return (
    <table className="min-w-full text-sm divide-y divide-gray-100">
      <thead className="bg-gray-50 sticky top-0">
        <tr>{cabeceras.map((h) => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-gray-50">{children}</tbody>
    </table>
  )
}

interface PropsTab {
  filtros: FiltrosAnalisis
  onPage: (p: number) => void
}

export function TabDesaparicion({ filtros, onPage }: PropsTab) {
  const q = useDesaparicionSinBaja(filtros)
  const sinPar = !!q.data && !esPar(q.data.sesiones)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos que estaban en la carga anterior y ya no aparecen, pero no tienen baja registrada en SIAL.</p>
      <Comparacion sesiones={q.data?.sesiones} />
      <div className="flex-1 overflow-auto">
        <Estado
          cargando={q.isLoading}
          error={q.isError}
          vacio={!!q.data && !q.data.rows.length}
          mensajeVacio={sinPar ? MENSAJE_SIN_COMPARACION : 'No hay puestos que hayan desaparecido sin baja.'}
        />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Persona', 'CUIL', 'Puesto', 'Carrera', 'Efector']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.apellidoNombre ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-xs text-gray-500">{r.cuil ?? '—'}</td>
                <td className="px-3 py-2">{r.puesto?.literalPuesto ?? '—'}{r.puesto?.especialidad && <span className="text-gray-400"> · {r.puesto.especialidad}</span>}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.codigoRegistro ? `CR ${r.codigoRegistro}` : '—'}{r.litCodReg && <span className="text-gray-400"> · {r.litCodReg}</span>}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.puesto?.hospitalSigla ?? '—'}</td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}

export function TabCamposCambiados({ filtros, onPage }: PropsTab) {
  const q = useCamposCambiados(filtros)
  const sinPar = !!q.data && !esPar(q.data.sesiones)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos presentes en las dos últimas cargas donde cambió la situación de revista, la carrera o la repartición.</p>
      <Comparacion sesiones={q.data?.sesiones} />
      <div className="flex-1 overflow-auto">
        <Estado
          cargando={q.isLoading}
          error={q.isError}
          vacio={!!q.data && !q.data.rows.length}
          mensajeVacio={sinPar ? MENSAJE_SIN_COMPARACION : 'No hubo cambios de campos entre las dos últimas cargas.'}
        />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Puesto', 'Efector', 'Cambios']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} className="hover:bg-gray-50 align-top">
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.puesto?.literalPuesto ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.puesto?.hospitalSigla ?? '—'}</td>
                <td className="px-3 py-2 space-y-1">{r.cambios.map((c) => <DiffCampo key={c.campo} cambio={c} />)}</td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}

function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button
      type="button"
      className="text-xs text-blue-600 hover:underline whitespace-nowrap"
      onClick={() => {
        void navigator.clipboard?.writeText(texto).then(() => {
          setCopiado(true)
          setTimeout(() => setCopiado(false), 1500)
        })
      }}
    >
      {copiado ? 'Copiado' : 'Copiar id'}
    </button>
  )
}

function CampoDetalle({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-sm text-gray-800 mt-0.5 break-words">{value || <span className="text-gray-300">—</span>}</p>
    </div>
  )
}

function PanelBloqueado({ puesto, onClose }: { puesto: FilaBloqueado; onClose: () => void }) {
  return (
    <aside className="w-96 shrink-0 border-l bg-white overflow-y-auto">
      <div className="flex items-start justify-between gap-2 p-4 border-b">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-red-600 uppercase tracking-wide">Puesto bloqueado</p>
          <p className="text-sm font-semibold text-gray-900 truncate">{puesto.literalPuesto ?? puesto.idSialRol}</p>
          <p className="font-mono text-xs text-gray-500">{puesto.idSialRol}</p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none" aria-label="Cerrar">×</button>
      </div>
      <div className="p-4 space-y-4">
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
          <CampoDetalle label="Bloqueado desde" value={fecha(puesto.bloqDesde)} />
          <CampoDetalle label="Motivo del bloqueo" value={puesto.blMotivo ?? 'Sin motivo registrado'} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <CampoDetalle label="Efector" value={<>{puesto.hospitalSigla}{puesto.efector?.nombre && <span className="text-gray-400"> · {puesto.efector.nombre}</span>}</>} />
          <CampoDetalle label="Carrera" value={puesto.codigoRegistro ? `CR ${puesto.codigoRegistro}${puesto.carrera?.litCodReg ? ` · ${puesto.carrera.litCodReg}` : ''}` : null} />
          <CampoDetalle label="Especialidad" value={puesto.especialidad} />
          <CampoDetalle label="JCAT" value={puesto.jcat} />
          <CampoDetalle label="Situación de revista" value={puesto.situacionRevista} />
          <CampoDetalle label="Puesto desde" value={fecha(puesto.puestoDesde)} />
          <CampoDetalle label="Cod. repartición" value={puesto.codRep} />
          <CampoDetalle label="Repartición" value={puesto.descRep} />
          <CampoDetalle label="Doc. de alta" value={puesto.docRespaldAlta} />
        </div>
        <BotonCopiar texto={puesto.idSialRol} />
      </div>
    </aside>
  )
}

export function TabBloqueados({ filtros, onPage }: PropsTab) {
  const q = useBloqueados(filtros)
  const [seleccionado, setSeleccionado] = useState<FilaBloqueado | null>(null)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos activos con bloqueo vigente. Tocá una fila para ver el detalle del puesto.</p>
      <div className="flex flex-1 overflow-hidden">
      <div className="flex-1 overflow-auto">
        <Estado cargando={q.isLoading} error={q.isError} vacio={!!q.data && !q.data.rows.length} mensajeVacio="No hay puestos bloqueados con estos filtros." />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Puesto', 'Carrera', 'Efector', 'Bloqueado desde', 'Motivo', '']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} onClick={() => setSeleccionado((p) => (p?.idSialRol === r.idSialRol ? null : r))}
                className={`cursor-pointer hover:bg-gray-50 ${seleccionado?.idSialRol === r.idSialRol ? 'bg-blue-50' : ''}`}>
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.literalPuesto ?? '—'}{r.especialidad && <span className="text-gray-400"> · {r.especialidad}</span>}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.codigoRegistro ? `CR ${r.codigoRegistro}` : '—'}{r.carrera?.litCodReg && <span className="text-gray-400"> · {r.carrera.litCodReg}</span>}</td>
                <td className="px-3 py-2 text-xs"><span className="font-mono">{r.hospitalSigla ?? '—'}</span>{r.efector?.nombre && <span className="text-gray-400"> · {r.efector.nombre}</span>}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{fecha(r.bloqDesde)}</td>
                <td className="px-3 py-2 text-xs text-gray-700">{r.blMotivo ?? <span className="text-gray-400">Sin motivo registrado</span>}</td>
                <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}><BotonCopiar texto={r.idSialRol} /></td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {seleccionado && <PanelBloqueado puesto={seleccionado} onClose={() => setSeleccionado(null)} />}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}
/** Nombre de persona con mayúscula inicial en cada palabra ("PEREZ, JUAN" → "Perez, Juan"). */
function nombrePersona(n: string | null | undefined): string {
  if (!n) return ''
  return n.toLocaleLowerCase('es').replace(/(^|[\s,(-])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toLocaleUpperCase('es'))
}
const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'
/**
 * Puestos del último padrón de Cargos Salud, de carreras que gestionamos, que el sistema todavía no
 * vinculó a un cargo de dim_cargos. Los de carreras no gestionadas reciben cargo automático en la carga.
 */
export function TabPuestosSinCargo({ filtros, onPage }: PropsTab) {
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const q = usePuestosSinCargo({ ...filtros, buscar: buscar || undefined })
  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-gray-50">
      <div className="px-6 py-4 flex flex-wrap items-center gap-4">
        <div className="relative w-full max-w-md">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
          <input
            type="search"
            value={texto}
            onChange={(e) => { setTexto(e.target.value); onPage(1) }}
            placeholder="Buscar por nombre, documento de alta, id SIAL rol o CUIL"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30"
          />
        </div>
        <p className="text-sm text-gray-600">
          Puestos vigentes de las carreras que gestionamos que todavía no tienen cargo asignado.
        </p>
        {q.data && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-navy px-3 py-1 text-xs font-semibold text-white">
            {q.data.total} {q.data.total === 1 ? 'puesto' : 'puestos'}
          </span>
        )}
      </div>
      <div className="flex-1 overflow-auto px-6 pb-4">
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          <Estado
            cargando={q.isLoading}
            error={q.isError}
            vacio={!!q.data && !q.data.rows.length}
            mensajeVacio={buscar ? 'No hay puestos sin cargo que coincidan con la búsqueda.' : 'Todos los puestos vigentes tienen cargo asignado.'}
          />
          {!!q.data?.rows.length && (
            <table className="min-w-full text-sm">
              <thead className="bg-navy sticky top-0 z-10">
                <tr>
                  {['Puesto', 'Carrera', 'Efector', 'Persona', 'Situación', 'Desde', 'Doc. de alta', 'Motivo'].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => (
                  <tr key={r.idSialRol} className="border-b border-gray-200 last:border-b-0 odd:bg-white even:bg-gray-50 hover:bg-primary/10 transition-colors">
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-gray-900">{capitalizar(r.literalPuesto) || '—'}</p>
                      {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      <p className="mt-0.5 font-mono text-[11px] text-gray-400">{r.idSialRol}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {r.codigoRegistro && (
                        <span className="inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-xs font-semibold text-secondary-dark">CR {r.codigoRegistro}</span>
                      )}
                      {r.litCodReg && <p className="mt-1 text-xs text-gray-600">{capitalizarEtiqueta(r.litCodReg)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-gray-800">{r.efector ?? '—'}</p>
                      {r.efectorNombre && r.efectorNombre !== r.efector && <p className="text-xs text-gray-500">{capitalizarEtiqueta(r.efectorNombre)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                      {r.cuil && <p className="font-mono text-[11px] text-gray-400">CUIL {r.cuil}</p>}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-gray-700">{capitalizar(r.situacionRevista) || '—'}</td>
                    <td className="px-4 py-3 align-top text-xs text-gray-700 whitespace-nowrap">{fecha(r.actividadDesde ?? r.puestoDesde)}</td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-gray-700">{r.docRespaldAlta ?? '—'}</td>
                    <td className="px-4 py-3 align-top">
                      <span className="inline-flex whitespace-nowrap rounded-full border border-primary-dark bg-primary/30 px-2.5 py-0.5 text-[11px] font-semibold text-gray-900">
                        Puesto sin Cargo
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}
