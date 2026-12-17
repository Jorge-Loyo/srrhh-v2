import { useState, type ReactNode } from 'react'
import { capitalizar, capitalizarEtiqueta, nombrePersona } from '@/shared/lib/utils'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { Link } from 'react-router-dom'
import { rutaWizard } from '@/modules/concursos-dim/lib/rutas'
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
  type FilaPuestoSinCargo,
  type SugerenciaConcurso,
  asignarPuestoAConcurso,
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
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos vigentes en el padrón anterior que ya no vienen en el actual y no tienen baja: no están en el archivo de Bajas de esta carga, ni en las bajas semanales, ni en Bajas SIAL.</p>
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

function CampoDetalle({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-sm text-gray-800 mt-0.5 break-words">{value || <span className="text-gray-300">—</span>}</p>
    </div>
  )
}
/** Color del motivo del bloqueo: la baja en trámite es la más común y la que más importa seguir. */
function claseMotivo(m: string | null): string {
  const k = (m ?? '').toLowerCase()
  if (k.includes('baja') || k.includes('cese') || k.includes('defunci')) return 'border-red-200 bg-red-50 text-red-700'
  if (k.includes('licencia') || k.includes('inasist')) return 'border-amber-200 bg-amber-50 text-amber-800'
  if (k.includes('retenci')) return 'border-violet-200 bg-violet-50 text-violet-700'
  return 'border-gray-200 bg-gray-50 text-gray-700'
}
function PanelBloqueado({ puesto, onClose }: { puesto: FilaBloqueado; onClose: () => void }) {
  return (
    <aside className="w-96 shrink-0 border-l bg-white overflow-y-auto">
      <div className="flex items-start justify-between gap-2 p-4 border-b">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">{nombrePersona(puesto.apellidoNombre) || 'Sin persona'}</p>
          <p className="text-xs text-gray-500">{capitalizar(puesto.literalPuesto) || '—'}</p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none" aria-label="Cerrar">×</button>
      </div>
      <div className="p-4 space-y-4">
        <div className={`rounded-lg border p-3 space-y-2 ${claseMotivo(puesto.blMotivo)}`}>
          <CampoDetalle label="Motivo del bloqueo" value={puesto.blMotivo ?? 'Sin motivo registrado'} />
          <CampoDetalle label="Bloqueado desde" value={`${fecha(puesto.bloqDesde)}${puesto.dias != null ? ` (${puesto.dias} días)` : ''}`} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <CampoDetalle label="ID SIAL rol" value={<span className="font-mono">{puesto.idSialRol}</span>} />
          <CampoDetalle label="CUIL" value={puesto.cuil && <span className="font-mono">{puesto.cuil}</span>} />
          <CampoDetalle label="Cargo" value={puesto.codigoCargo && <span className="font-mono">{puesto.codigoCargo}</span>} />
          <CampoDetalle label="Situación de revista" value={capitalizar(puesto.situacionRevista)} />
          <CampoDetalle label="Efector" value={<>{puesto.hospitalSigla}{puesto.efectorNombre && <span className="text-gray-400"> · {capitalizarEtiqueta(puesto.efectorNombre)}</span>}</>} />
          <CampoDetalle label="Carrera" value={puesto.codigoRegistro ? `CR ${puesto.codigoRegistro}${puesto.litCodReg ? ` · ${capitalizarEtiqueta(puesto.litCodReg)}` : ''}` : null} />
          <CampoDetalle label="Especialidad" value={capitalizar(puesto.especialidad)} />
          <CampoDetalle label="JCAT" value={puesto.jcat} />
          <CampoDetalle label="Puesto desde" value={fecha(puesto.puestoDesde)} />
          <CampoDetalle label="Puesto hasta" value={puesto.puestoHasta ? fecha(puesto.puestoHasta) : 'Sin fecha de fin'} />
          <CampoDetalle label="Repartición" value={puesto.descRep ? capitalizarEtiqueta(puesto.descRep) : puesto.codRep} />
          <CampoDetalle label="Doc. de alta" value={puesto.docRespaldAlta} />
        </div>
      </div>
    </aside>
  )
}
export function TabBloqueados({ filtros, onPage }: PropsTab) {
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const [motivo, setMotivo] = useState<string | undefined>()
  const q = useBloqueados({ ...filtros, buscar: buscar || undefined, motivo })
  const [seleccionado, setSeleccionado] = useState<FilaBloqueado | null>(null)
  const motivos = q.data?.motivos ?? []
  const totalMotivos = motivos.reduce((a, m) => a + m.n, 0)
  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-gray-50">
      <div className="px-6 pt-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
          <input type="search" value={texto} onChange={(e) => { setTexto(e.target.value); onPage(1) }}
            placeholder="Buscar por nombre, CUIL, id SIAL rol o cargo"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30" />
        </div>
        <p className="text-sm text-gray-600">Puestos vigentes del último padrón con un bloqueo en SIAL.</p>
      </div>
      <div className="px-6 pt-3 pb-3 flex flex-wrap gap-2">
        <button onClick={() => { setMotivo(undefined); onPage(1) }}
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${!motivo ? 'border-navy bg-navy text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}>
          Todos ({totalMotivos})
        </button>
        {motivos.map((m) => (
          <button key={m.motivo} onClick={() => { setMotivo(motivo === m.motivo ? undefined : m.motivo); onPage(1) }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${motivo === m.motivo ? 'border-navy bg-navy text-white' : `${claseMotivo(m.motivo)} hover:opacity-80`}`}>
            {m.motivo} ({m.n})
          </button>
        ))}
      </div>
      <div className="flex flex-1 overflow-hidden px-6 pb-4 gap-4">
        <div className="flex-1 overflow-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <Estado cargando={q.isLoading} error={q.isError} vacio={!!q.data && !q.data.rows.length} mensajeVacio="No hay puestos bloqueados con estos filtros." />
          {!!q.data?.rows.length && (
            <table className="min-w-full text-sm">
              <thead className="bg-navy sticky top-0 z-10">
                <tr>{['Persona', 'Puesto', 'Efector', 'Cargo', 'Bloqueado desde', 'Motivo'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => (
                  <tr key={r.idSialRol} onClick={() => setSeleccionado((p) => (p?.idSialRol === r.idSialRol ? null : r))}
                    className={`cursor-pointer border-b border-gray-200 last:border-b-0 transition-colors ${seleccionado?.idSialRol === r.idSialRol ? 'bg-blue-50' : 'odd:bg-white even:bg-gray-50 hover:bg-primary/10'}`}>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{nombrePersona(r.apellidoNombre) || '—'}</p>
                      <p className="font-mono text-[11px] text-gray-400">{r.idSialRol}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-gray-900">{capitalizar(r.literalPuesto) || '—'}</p>
                      {r.especialidad && <p className="text-xs text-gray-500">{capitalizar(r.especialidad)}</p>}
                      {r.codigoRegistro && <span className="mt-1 inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary-dark">CR {r.codigoRegistro}</span>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-gray-800">{r.hospitalSigla ?? '—'}</p>
                      {r.efectorNombre && r.efectorNombre !== r.hospitalSigla && <p className="text-xs text-gray-500">{capitalizarEtiqueta(r.efectorNombre)}</p>}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-gray-800">{r.codigoCargo ?? '—'}</td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <p className="text-gray-900">{fecha(r.bloqDesde)}</p>
                      {r.dias != null && <p className="text-xs text-gray-500">{r.dias} días</p>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${claseMotivo(r.blMotivo)}`}>{r.blMotivo ?? 'Sin motivo'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {seleccionado && <PanelBloqueado puesto={seleccionado} onClose={() => setSeleccionado(null)} />}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}
const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'
const MOTIVO_SUGERENCIA: Record<string, string> = {
  resolucion: 'Resolución de alta = designación',
  designado: 'Es la persona designada',
  perfil: 'Mismo efector, carrera y puesto',
  especialidad: 'Misma especialidad',
}
/** Concursos a los que posiblemente fue designada la persona del puesto, con la acción de asignarle ese cargo. */
function SugerenciasConcurso({ fila, onAsignado }: { fila: FilaPuestoSinCargo; onAsignado: () => void }) {
  const [enviando, setEnviando] = useState<string | null>(null)
  const [error, setError] = useState('')
  const lista = fila.sugerencias ?? []
  if (!lista.length) return <span className="text-xs text-gray-400">Sin sugerencia</span>
  async function asignar(s: SugerenciaConcurso) {
    if (!window.confirm(`¿Asignar ${fila.idSialRol} al cargo ${s.codigoCargo} y finalizar el concurso?`)) return
    setError('')
    setEnviando(s.concursoId)
    try {
      await asignarPuestoAConcurso(fila.idSialRol, s.concursoId)
      onAsignado()
    } catch (e) {
      setError((e as { response?: { data?: { error?: { message?: string }; message?: string } } }).response?.data?.error?.message ?? 'No se pudo asignar.')
    } finally {
      setEnviando(null)
    }
  }
  return (
    <ul className="space-y-1.5">
      {lista.map((s) => {
        const fuerte = s.motivos.includes('resolucion') || s.motivos.includes('designado')
        return (
          <li key={s.concursoId} className={`rounded-lg border px-2 py-1.5 ${fuerte ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-white'}`}>
            <div className="flex items-center justify-between gap-2">
              <Link to={rutaWizard(s.tipo, s.concursoId, s.etapa)} className="font-mono text-xs font-semibold text-secondary hover:underline">
                {s.codigoCargo} · {s.tipo.toUpperCase()}{s.etapa ? ` · etapa ${s.etapa}` : ''}
              </Link>
              {fila.motivo === 'sin_codigo' && (
                <button type="button" disabled={!!enviando} onClick={() => asignar(s)}
                  className="rounded bg-primary px-2 py-0.5 text-[11px] font-semibold text-gray-900 hover:bg-primary-dark disabled:opacity-50">
                  {enviando === s.concursoId ? '…' : 'Asignar'}
                </button>
              )}
            </div>
            {(s.eeConcurso || s.eeBaja) && (
              <div className="mt-1 space-y-0.5 text-[11px]">
                {s.eeConcurso && <p className="font-mono text-gray-800"><span className="font-sans text-gray-400">EE concurso </span>{s.eeConcurso}</p>}
                {s.eeBaja && <p className="font-mono text-gray-600"><span className="font-sans text-gray-400">EE baja </span>{s.eeBaja}</p>}
              </div>
            )}
            <p className="mt-0.5 text-[11px] text-gray-600">{s.motivos.map((m) => MOTIVO_SUGERENCIA[m] ?? m).join(' · ')}</p>
          </li>
        )
      })}
      {error && <li className="text-[11px] text-red-600">{error}</li>}
    </ul>
  )
}
/** Panel lateral del puesto sin cargo: sus datos y los concursos sugeridos (con su expediente) para asignarle el cargo. */
function PanelPuestoSinCargo({ fila, onClose, onAsignado }: { fila: FilaPuestoSinCargo; onClose: () => void; onAsignado: () => void }) {
  return (
    <aside className="w-[26rem] shrink-0 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm" aria-label="Sugerencias de concurso">
      <div className="flex items-start justify-between gap-2 border-b p-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">{nombrePersona(fila.apellidoNombre) || 'Sin persona'}</p>
          <p className="text-xs text-gray-500">{capitalizar(fila.literalPuesto) || '—'}{fila.especialidad ? ` · ${capitalizar(fila.especialidad)}` : ''}</p>
          <p className="mt-0.5 font-mono text-[11px] text-gray-400">{fila.idSialRol}</p>
        </div>
        <button onClick={onClose} className="text-lg leading-none text-gray-400 hover:text-gray-600" aria-label="Cerrar">×</button>
      </div>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <CampoDetalle label="Efector" value={<>{fila.efector}{fila.efectorNombre && fila.efectorNombre !== fila.efector && <span className="text-gray-400"> · {capitalizarEtiqueta(fila.efectorNombre)}</span>}</>} />
          <CampoDetalle label="Carrera" value={fila.codigoRegistro ? `CR ${fila.codigoRegistro}${fila.litCodReg ? ` · ${capitalizarEtiqueta(fila.litCodReg)}` : ''}` : null} />
          <CampoDetalle label="Situación" value={capitalizar(fila.situacionRevista)} />
          <CampoDetalle label="Puesto desde" value={fecha(fila.puestoDesde)} />
          <CampoDetalle label="Doc. de alta" value={fila.docRespaldAlta && <span className="font-mono">{fila.docRespaldAlta}</span>} />
          <CampoDetalle label="CUIL" value={fila.cuil && <span className="font-mono">{fila.cuil}</span>} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-gray-800">Concurso sugerido</h3>
          <SugerenciasConcurso fila={fila} onAsignado={onAsignado} />
        </div>
      </div>
    </aside>
  )
}
/**
 * Puestos del último padrón de Cargos Salud, de carreras que gestionamos, que el sistema todavía no
 * vinculó a un cargo de dim_cargos. Los de carreras no gestionadas reciben cargo automático en la carga.
 */
export function TabPuestosSinCargo({ filtros, onPage }: PropsTab) {
  const [texto, setTexto] = useState('')
  const buscar = useDebounce(texto.trim(), 300)
  const q = usePuestosSinCargo({ ...filtros, buscar: buscar || undefined })
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  // El panel se arma con la fila vigente de la consulta: al asignar, la fila desaparece y el panel se cierra solo.
  const filaSeleccionada = q.data?.rows.find((r) => r.idSialRol === seleccionado) ?? null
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
      <div className="flex flex-1 overflow-hidden px-6 pb-4 gap-4">
        <div className="flex-1 overflow-auto rounded-xl border border-gray-200 bg-white shadow-sm self-start max-h-full">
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
                  {['Puesto', 'Carrera', 'Efector', 'Persona', 'Situación', 'Puesto desde', 'Doc. de alta', 'Motivo'].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => (
                  <tr key={r.idSialRol} onClick={() => setSeleccionado((p) => (p === r.idSialRol ? null : r.idSialRol))}
                    className={`cursor-pointer border-b border-gray-200 last:border-b-0 transition-colors ${seleccionado === r.idSialRol ? 'bg-blue-50' : 'odd:bg-white even:bg-gray-50 hover:bg-primary/10'}`}>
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
                    <td className="px-4 py-3 align-top text-xs text-gray-700 whitespace-nowrap">{fecha(r.puestoDesde)}</td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-gray-700">{r.docRespaldAlta ?? '—'}</td>
                    <td className="px-4 py-3 align-top">
                      <span className="inline-flex whitespace-nowrap rounded-full border border-primary-dark bg-primary/30 px-2.5 py-0.5 text-[11px] font-semibold text-gray-900">
                        Puesto sin Cargo
                      </span>
                      {!!r.sugerencias?.length && (
                        <p className="mt-1 text-[11px] font-medium text-green-700">
                          {r.sugerencias.length} sugerencia{r.sugerencias.length !== 1 ? 's' : ''} de concurso
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {filaSeleccionada && (
          <PanelPuestoSinCargo fila={filaSeleccionada} onClose={() => setSeleccionado(null)} onAsignado={() => { setSeleccionado(null); void q.refetch() }} />
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}
