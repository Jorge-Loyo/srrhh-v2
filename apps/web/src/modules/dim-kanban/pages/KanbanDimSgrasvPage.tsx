// Kanban de concursos de SGRASV: a la izquierda los concursos en curso no asignados y, al lado, una columna por cada
// usuario de Supervisión de Concursos con los concursos que lleva. Se asigna arrastrando la tarjeta a la columna del
// usuario (o de vuelta a "No asignados"). Cada usuario muestra además los efectores que tiene a cargo.
import { rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  useKanbanDimSgrasv,
  useAsignarDimConcurso,
  useCrearTareaDim,
  useAsignarEfectorDim,
  useQuitarEfectorDim,
  LABEL_COL,
  LABEL_FASE,
  FASES,
  type ColEstado,
  type FaseConcurso,
  type KanbanTarjeta,
  type KanbanSupervisor,
} from '../hooks/useDimKanban'
import { EtiquetaChip } from '@/shared/components/EtiquetaChip'
import { useDimEfectores, type DimEfector } from '@/modules/dotacion/hooks/useDimDotacion'
import { capitalizar } from '@/shared/lib/utils'

const ESTILO_DIAS: Record<KanbanTarjeta['colorBadge'], string> = {
  verde:   'bg-emerald-50 text-emerald-700 ring-emerald-200',
  naranja: 'bg-orange-50 text-orange-700 ring-orange-200',
  rojo:    'bg-red-50 text-red-700 ring-red-200',
}
const ESTILO_TIPO: Record<string, string> = {
  cph:    'bg-violet-100 text-violet-700',
  ceetps: 'bg-teal-100 text-teal-700',
}
// El estado del concurso va como etiqueta en la tarjeta (las columnas son los responsables).
const ESTILO_ESTADO: Record<string, string> = {
  no_iniciado: 'bg-slate-100 text-slate-600',
  autorizado:  'bg-amber-100 text-amber-800',
  activo:      'bg-sky-100 text-sky-800',
}
// Color de cada supervisor (avatar y borde superior de su columna), estable por posición.
const COLORES = [
  { avatar: 'bg-indigo-500', borde: 'border-t-indigo-500', bordeIzq: 'border-l-indigo-500' },
  { avatar: 'bg-rose-500', borde: 'border-t-rose-500', bordeIzq: 'border-l-rose-500' },
  { avatar: 'bg-emerald-600', borde: 'border-t-emerald-600', bordeIzq: 'border-l-emerald-600' },
  { avatar: 'bg-amber-500', borde: 'border-t-amber-500', bordeIzq: 'border-l-amber-500' },
  { avatar: 'bg-cyan-600', borde: 'border-t-cyan-600', bordeIzq: 'border-l-cyan-600' },
  { avatar: 'bg-fuchsia-500', borde: 'border-t-fuchsia-500', bordeIzq: 'border-l-fuchsia-500' },
  { avatar: 'bg-lime-600', borde: 'border-t-lime-600', bordeIzq: 'border-l-lime-600' },
  { avatar: 'bg-orange-500', borde: 'border-t-orange-500', bordeIzq: 'border-l-orange-500' },
]
const POR_PAGINA = 40
const NO_ASIGNADOS = '__no_asignados__'
const MIME = 'application/x-concurso-dim'

const nombreSup = (s: KanbanSupervisor) => `${s.apellido ?? ''} ${s.nombre ?? ''}`.trim() || s.username
const iniciales = (s: KanbanSupervisor) =>
  (nombreSup(s).split(/\s+/).map((p) => p[0]).join('').slice(0, 2) || '?').toUpperCase()

function coincide(t: KanbanTarjeta, q: string): boolean {
  if (!q) return true
  const texto = [t.efector, t.efectorNombre, t.literalPuesto, t.especialidad, t.codigoCargo, t.eeBaja, t.expediente, t.subEstado].join(' ').toLowerCase()
  return q.split(/\s+/).every((p) => texto.includes(p))
}

// ─── Tarjeta ─────────────────────────────────────────────────────────────────

function Tarjeta({
  tarjeta,
  supervisores,
  asignadoId,
  onAsignar,
  moviendo,
}: {
  tarjeta:      KanbanTarjeta
  supervisores: KanbanSupervisor[]
  asignadoId:   string | null
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  moviendo:     boolean
}) {
  const [expandido, setExpandido]       = useState(false)
  const [arrastrando, setArrastrando]   = useState(false)
  const [mostrarTarea, setMostrarTarea] = useState(false)
  const [mensajeTarea, setMensajeTarea] = useState('')
  const [destinatarioId, setDestinatarioId] = useState('')
  const crearTarea = useCrearTareaDim()

  function handleCrearTarea() {
    if (!mensajeTarea.trim() || !destinatarioId) return
    crearTarea.mutate(
      { dimConcursoId: tarjeta.id, usuarioDestinatarioId: destinatarioId, mensaje: mensajeTarea },
      { onSuccess: () => { setMostrarTarea(false); setMensajeTarea(''); setDestinatarioId('') } },
    )
  }

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(MIME, tarjeta.id)
        e.dataTransfer.effectAllowed = 'move'
        setArrastrando(true)
      }}
      onDragEnd={() => setArrastrando(false)}
      className={[
        'group cursor-grab rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition active:cursor-grabbing',
        'hover:border-gray-300 hover:shadow-md',
        arrastrando ? 'opacity-40 ring-2 ring-secondary' : '',
        moviendo ? 'animate-pulse opacity-60' : '',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="select-none text-gray-300 group-hover:text-gray-400" aria-hidden>⠿</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESTILO_TIPO[tarjeta.tipo] ?? 'bg-gray-100 text-gray-600'}`}>
            {tarjeta.tipo}
          </span>
          <span className="truncate font-mono text-xs font-semibold text-gray-800">{tarjeta.efector}</span>
        </div>
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${ESTILO_DIAS[tarjeta.colorBadge]}`} title="Días sin movimiento">
          {tarjeta.diasSinMovimiento} d
        </span>
      </div>

      <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug text-gray-800" title={tarjeta.literalPuesto}>
        {capitalizar(tarjeta.especialidad ?? tarjeta.literalPuesto) || 'Sin puesto'}
      </p>
      {tarjeta.especialidad && tarjeta.literalPuesto && (
        <p className="line-clamp-1 text-xs text-gray-500">{capitalizar(tarjeta.literalPuesto)}</p>
      )}

      {tarjeta.fase === 'designado' && (
        <p className="mt-1 truncate text-xs font-medium text-emerald-700" title={tarjeta.designadoCuil ?? undefined}>
          Designado: {tarjeta.designadoNombre ? capitalizar(tarjeta.designadoNombre.toLowerCase()) : tarjeta.designadoCuil ?? 'cargado'}
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-1">
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${ESTILO_ESTADO[tarjeta.estado] ?? 'bg-gray-100 text-gray-600'}`}>
          {LABEL_COL[tarjeta.estado as ColEstado] ?? tarjeta.estado}
        </span>
        {tarjeta.etiquetas.slice(0, 2).map((e) => <EtiquetaChip key={e.id} etiqueta={e} />)}
        {tarjeta.etiquetas.length > 2 && <span className="text-[10px] text-gray-400">+{tarjeta.etiquetas.length - 2}</span>}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
        <span className="truncate font-mono text-[11px] text-gray-500">{tarjeta.codigoCargo ?? 'Sin cargo'}</span>
        <div className="flex items-center gap-1">
          <Link to={rutaWizardGestion(tarjeta.tipo, tarjeta.id)} className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-secondary hover:bg-secondary/10">
            Abrir
          </Link>
          <button onClick={() => setExpandido((v) => !v)} aria-expanded={expandido} className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-gray-500 hover:bg-gray-100">
            {expandido ? 'Menos' : 'Más'}
          </button>
        </div>
      </div>

      {expandido && (
        <div className="mt-2 space-y-2 rounded-md bg-gray-50 p-2 text-xs text-gray-600">
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <dt className="font-medium text-gray-500">Carrera</dt><dd>{tarjeta.codigoRegistro}</dd>
            {tarjeta.subEstado  && <><dt className="font-medium text-gray-500">Sub-estado</dt><dd>{tarjeta.subEstado}</dd></>}
            {tarjeta.eeBaja     && <><dt className="font-medium text-gray-500">EE baja</dt><dd className="break-all">{tarjeta.eeBaja}</dd></>}
            {tarjeta.expediente && <><dt className="font-medium text-gray-500">Expediente</dt><dd className="break-all">{tarjeta.expediente}</dd></>}
          </dl>
          {/* Alternativa al arrastre (teclado). */}
          <label className="block">
            <span className="mb-1 block font-medium text-gray-500">Asignado a</span>
            <select value={asignadoId ?? ''} onChange={(e) => onAsignar(tarjeta.id, e.target.value || null)} className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs">
              <option value="">No asignado</option>
              {supervisores.map((s) => <option key={s.id} value={s.id}>{nombreSup(s)}</option>)}
            </select>
          </label>
          {!mostrarTarea ? (
            <button onClick={() => setMostrarTarea(true)} className="w-full rounded border border-dashed border-gray-300 px-2 py-1 text-xs text-gray-500 hover:border-secondary hover:text-secondary">
              + Crear tarea
            </button>
          ) : (
            <div className="space-y-1.5 rounded border border-gray-200 bg-white p-2">
              <select value={destinatarioId} onChange={(e) => setDestinatarioId(e.target.value)} className="w-full rounded border px-2 py-1 text-xs">
                <option value="">Destinatario</option>
                {supervisores.map((s) => <option key={s.id} value={s.id}>{nombreSup(s)}</option>)}
              </select>
              <textarea value={mensajeTarea} onChange={(e) => setMensajeTarea(e.target.value)} placeholder="Mensaje de la tarea…" rows={2} className="w-full resize-none rounded border px-2 py-1 text-xs" />
              <div className="flex gap-1">
                <button onClick={handleCrearTarea} disabled={crearTarea.isPending || !mensajeTarea.trim() || !destinatarioId} className="flex-1 rounded bg-secondary px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40">
                  Enviar
                </button>
                <button onClick={() => { setMostrarTarea(false); setMensajeTarea(''); setDestinatarioId('') }} className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-100">
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Columna (destino del arrastre) ──────────────────────────────────────────

function Columna({
  destino, titulo, subtitulo, cabecera, estilo, tarjetas, supervisores, asignaciones, onAsignar, moviendo,
}: {
  destino:      string
  titulo:       ReactNode
  subtitulo?:   ReactNode
  cabecera?:    ReactNode
  estilo:       { contenedor: string; encabezado: string; contador: string }
  tarjetas:     KanbanTarjeta[]
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string | null>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  moviendo:     Set<string>
}) {
  const [limite, setLimite] = useState(POR_PAGINA)
  const [encima, setEncima] = useState(false)
  const visibles = tarjetas.slice(0, limite)

  function soltar(e: DragEvent) {
    e.preventDefault()
    setEncima(false)
    const id = e.dataTransfer.getData(MIME)
    if (!id) return
    const nuevo = destino === NO_ASIGNADOS ? null : destino
    if ((asignaciones.get(id) ?? null) !== nuevo) onAsignar(id, nuevo)
  }

  return (
    <div
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setEncima(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false) }}
      onDrop={soltar}
      className={[
        'flex w-72 shrink-0 flex-col overflow-hidden rounded-xl border transition',
        estilo.contenedor,
        encima ? 'ring-2 ring-secondary ring-offset-2' : '',
      ].join(' ')}
    >
      <div className={`space-y-2 border-b px-3 py-2.5 ${estilo.encabezado}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">{titulo}{subtitulo}</div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${estilo.contador}`}>{tarjetas.length.toLocaleString('es-AR')}</span>
        </div>
        {cabecera}
      </div>
      <div className={`min-h-[10rem] max-h-[calc(100vh-22rem)] flex-1 space-y-2 overflow-y-auto p-2 ${encima ? 'bg-secondary/5' : ''}`}>
        {tarjetas.length === 0 ? (
          <p className="rounded-lg border-2 border-dashed border-gray-200 py-8 text-center text-xs text-gray-400">
            {destino === NO_ASIGNADOS ? 'No quedan concursos sin asignar' : 'Arrastrá un concurso acá'}
          </p>
        ) : (
          <>
            {visibles.map((t) => (
              <Tarjeta key={t.id} tarjeta={t} supervisores={supervisores} asignadoId={asignaciones.get(t.id) ?? null} onAsignar={onAsignar} moviendo={moviendo.has(t.id)} />
            ))}
            {tarjetas.length > limite && (
              <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="w-full rounded-lg border border-dashed border-gray-300 bg-white/70 py-1.5 text-xs font-semibold text-gray-600 hover:bg-white">
                Mostrar {Math.min(POR_PAGINA, tarjetas.length - limite)} más ({(tarjetas.length - limite).toLocaleString('es-AR')} restantes)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ─── Efectores a cargo (franja editable en el kanban del usuario) ────────────

function EfectoresFranja({ sup, efectores, responsables }: {
  sup:          KanbanSupervisor
  efectores:    DimEfector[]
  responsables: Map<string, KanbanSupervisor>
}) {
  const [nuevo, setNuevo] = useState('')
  const [error, setError] = useState('')
  const asignar = useAsignarEfectorDim()
  const quitar  = useQuitarEfectorDim()
  const nombre = (sigla: string) => efectores.find((e) => e.sigla === sigla)?.nombre ?? sigla
  const disponibles = efectores.filter((e) => !sup.efectores.includes(e.sigla))
  const otro = nuevo ? responsables.get(nuevo) : undefined

  function agregar() {
    if (!nuevo) return
    setError('')
    asignar.mutate(
      { usuarioId: sup.id, efector: nuevo },
      { onSuccess: () => setNuevo(''), onError: () => setError('No se pudo asignar el efector.') },
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white px-3 py-2 ring-1 ring-gray-200">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Efectores a cargo</span>
      {sup.efectores.length === 0 && <span className="text-xs italic text-gray-400">Ninguno asignado</span>}
      {sup.efectores.map((sigla) => (
        <span key={sigla} title={nombre(sigla)} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
          {sigla}
          <button type="button" aria-label={`Quitar ${sigla}`} disabled={quitar.isPending} onClick={() => quitar.mutate({ usuarioId: sup.id, efector: sigla })} className="flex h-4 w-4 items-center justify-center rounded-full text-indigo-400 hover:bg-red-100 hover:text-red-600">
            ×
          </button>
        </span>
      ))}
      <div className="ml-auto flex items-center gap-1.5">
        <select value={nuevo} onChange={(e) => setNuevo(e.target.value)} className="max-w-[18rem] rounded-md border border-gray-300 px-2 py-1 text-xs" aria-label={`Agregar efector a ${nombreSup(sup)}`}>
          <option value="">Agregar efector…</option>
          {disponibles.map((e) => {
            const resp = responsables.get(e.sigla)
            return <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}{resp ? ` (a cargo de ${nombreSup(resp)})` : ''}</option>
          })}
        </select>
        <button type="button" onClick={agregar} disabled={!nuevo || asignar.isPending} className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-gray-900 hover:bg-primary-dark disabled:opacity-40">
          Asignar
        </button>
      </div>
      {otro && <p className="w-full text-[11px] text-amber-700">{nuevo} hoy está a cargo de {nombreSup(otro)}: pasa a {nombreSup(sup)}.</p>}
      {error && <p className="w-full text-[11px] text-red-700">{error}</p>}
    </div>
  )
}

// ─── Kanban de cada usuario: No iniciado / Caratulado / Designado ────────────

const ESTILO_FASE: Record<FaseConcurso, { cabecera: string; punto: string; fondo: string; chip: string; ayuda: string }> = {
  no_iniciado: { cabecera: 'bg-slate-100 text-slate-700 border-slate-200',       punto: 'bg-slate-400',   fondo: 'bg-slate-50/70',   chip: 'bg-slate-200 text-slate-700',     ayuda: 'Todavía sin caratular' },
  caratulado:  { cabecera: 'bg-sky-100 text-sky-800 border-sky-200',             punto: 'bg-sky-500',     fondo: 'bg-sky-50/50',     chip: 'bg-sky-200 text-sky-800',         ayuda: 'En curso, sin designado' },
  designado:   { cabecera: 'bg-emerald-100 text-emerald-800 border-emerald-200', punto: 'bg-emerald-500', fondo: 'bg-emerald-50/50', chip: 'bg-emerald-200 text-emerald-800', ayuda: 'Con el CUIL de quien lo va a ocupar' },
}

function ColumnaFase({ fase, tarjetas, supervisores, asignaciones, onAsignar, moviendo }: {
  fase:         FaseConcurso
  tarjetas:     KanbanTarjeta[]
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string | null>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  moviendo:     Set<string>
}) {
  const [limite, setLimite] = useState(POR_PAGINA)
  const e = ESTILO_FASE[fase]
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border ${e.cabecera.split(' ').pop()} ${e.fondo}`}>
      <div className={`flex items-center justify-between border-b px-3 py-2 ${e.cabecera}`}>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2 w-2 rounded-full ${e.punto}`} />{LABEL_FASE[fase]}</span>
          <span className="block text-[10px] opacity-70">{e.ayuda}</span>
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${e.chip}`}>{tarjetas.length.toLocaleString('es-AR')}</span>
      </div>
      <div className="max-h-[28rem] flex-1 space-y-2 overflow-y-auto p-2">
        {tarjetas.length === 0 ? (
          <p className="py-6 text-center text-xs text-gray-400">Sin concursos</p>
        ) : (
          <>
            {tarjetas.slice(0, limite).map((t) => (
              <Tarjeta key={t.id} tarjeta={t} supervisores={supervisores} asignadoId={asignaciones.get(t.id) ?? null} onAsignar={onAsignar} moviendo={moviendo.has(t.id)} />
            ))}
            {tarjetas.length > limite && (
              <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="w-full rounded-lg border border-dashed border-gray-300 bg-white/70 py-1.5 text-xs font-semibold text-gray-600 hover:bg-white">
                Mostrar {Math.min(POR_PAGINA, tarjetas.length - limite)} más ({(tarjetas.length - limite).toLocaleString('es-AR')} restantes)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function KanbanUsuario({ sup, indice, tarjetas, supervisores, asignaciones, onAsignar, moviendo, efectores, responsables, abierto, onToggle }: {
  sup:          KanbanSupervisor
  indice:       number
  tarjetas:     KanbanTarjeta[]
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string | null>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  moviendo:     Set<string>
  efectores:    DimEfector[]
  responsables: Map<string, KanbanSupervisor>
  abierto:      boolean
  onToggle:     () => void
}) {
  const color = COLORES[indice % COLORES.length]
  const porFase = (f: FaseConcurso) => tarjetas.filter((t) => t.fase === f)
  return (
    <section className={`overflow-hidden rounded-2xl border border-gray-200 border-l-4 ${color.bordeIzq} bg-white shadow-sm`}>
      <button onClick={onToggle} aria-expanded={abierto} className="flex w-full items-center gap-3 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white px-4 py-3 text-left hover:from-gray-100">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${color.avatar}`}>{iniciales(sup)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-gray-900">{capitalizar(nombreSup(sup))}</span>
          <span className="block text-xs text-gray-500">
            {tarjetas.length.toLocaleString('es-AR')} concursos · {sup.efectores.length} {sup.efectores.length === 1 ? 'efector' : 'efectores'}
          </span>
        </span>
        <span className="hidden items-center gap-1.5 sm:flex">
          {FASES.map((f) => (
            <span key={f} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTILO_FASE[f].chip}`}>{LABEL_FASE[f]} {porFase(f).length}</span>
          ))}
        </span>
        <span className={`text-gray-400 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden>▾</span>
      </button>
      <div className="space-y-3 p-4">
        <EfectoresFranja sup={sup} efectores={efectores} responsables={responsables} />
        {abierto && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {FASES.map((f) => (
              <ColumnaFase key={f} fase={f} tarjetas={porFase(f)} supervisores={supervisores} asignaciones={asignaciones} onAsignar={onAsignar} moviendo={moviendo} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// ─── Página principal ─────────────────────────────────────────────────────────

function Stat({ etiqueta, valor, tono }: { etiqueta: string; valor: number; tono: string }) {
  return (
    <div className={`rounded-xl px-4 py-3 ring-1 ring-inset ${tono}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{etiqueta}</p>
      <p className="text-2xl font-bold leading-tight">{valor.toLocaleString('es-AR')}</p>
    </div>
  )
}

export function KanbanDimSgrasvPage() {
  const { data, isLoading } = useKanbanDimSgrasv()
  const { data: efectores = [] } = useDimEfectores()
  const asignar = useAsignarDimConcurso()
  const [busqueda, setBusqueda] = useState('')
  // Movimientos hechos en pantalla mientras se confirma en el servidor (concursoId -> usuarioId | null).
  const [movidos, setMovidos] = useState<Map<string, string | null>>(new Map())
  const [error, setError] = useState('')
  const [cerrados, setCerrados] = useState<Set<string>>(new Set())
  const q = busqueda.trim().toLowerCase()

  // Todas las tarjetas con su responsable actual (servidor + movimientos pendientes). El servidor las agrupa por
  // estado; acá se juntan porque las columnas son los responsables, no el estado.
  const { tarjetas, asignaciones } = useMemo(() => {
    const lista: KanbanTarjeta[] = []
    const asig = new Map<string, string | null>()
    if (data) {
      for (const col of data.columnas) for (const t of data.sinAsignar[col] ?? []) { lista.push(t); asig.set(t.id, null) }
      for (const s of data.supervisores) for (const col of data.columnas) for (const t of s.tarjetas[col] ?? []) { lista.push(t); asig.set(t.id, s.id) }
    }
    for (const [id, u] of movidos) if (asig.has(id)) asig.set(id, u)
    return { tarjetas: lista, asignaciones: asig }
  }, [data, movidos])
  // Cuando llegan los datos del servidor, se descartan los movimientos que ya quedaron confirmados.
  useEffect(() => {
    if (!data) return
    const enServidor = new Map<string, string | null>()
    for (const col of data.columnas) for (const t of data.sinAsignar[col] ?? []) enServidor.set(t.id, null)
    for (const s of data.supervisores) for (const col of data.columnas) for (const t of s.tarjetas[col] ?? []) enServidor.set(t.id, s.id)
    setMovidos((m) => {
      const n = new Map([...m].filter(([id, u]) => enServidor.get(id) !== u))
      return n.size === m.size ? m : n
    })
  }, [data])
  const responsables = useMemo(() => {
    const m = new Map<string, KanbanSupervisor>()
    for (const s of data?.supervisores ?? []) for (const e of s.efectores) m.set(e, s)
    return m
  }, [data])

  if (isLoading) return <div className="p-6 text-sm text-gray-500">Cargando kanban…</div>
  if (!data)     return <div className="p-6 text-sm text-red-500">Error al cargar el kanban.</div>

  const de = (usuarioId: string | null) => tarjetas.filter((t) => (asignaciones.get(t.id) ?? null) === usuarioId && coincide(t, q))
  const totalNoAsignados = tarjetas.filter((t) => asignaciones.get(t.id) == null).length
  const moviendo = new Set(movidos.keys())

  function handleAsignar(concursoId: string, usuarioId: string | null) {
    setError('')
    setMovidos((m) => new Map(m).set(concursoId, usuarioId))
    asignar.mutate(
      { dimConcursoId: concursoId, usuarioId },
      {
        // Si falla, la tarjeta vuelve a su lugar; si sale bien, queda movida hasta que llegan los datos nuevos.
        onError: () => {
          setError('No se pudo asignar el concurso. Se volvió a su lugar.')
          setMovidos((m) => { const n = new Map(m); n.delete(concursoId); return n })
        },
      },
    )
  }

  return (
    <div className="-m-6 min-h-full space-y-5 bg-gradient-to-b from-slate-100 to-slate-50 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-primary text-2xl font-bold text-gray-900">Kanban de concursos</h1>
          <p className="text-sm text-gray-500">Arrastrá cada concurso no asignado a la columna del usuario de Supervisión de Concursos que lo va a llevar.</p>
        </div>
        <div className="relative">
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar efector, puesto, cargo o expediente…"
            className="w-80 rounded-lg border border-gray-300 bg-white py-2 pl-8 pr-3 text-sm shadow-sm focus:border-secondary focus:outline-none"
          />
          <span className="pointer-events-none absolute left-2.5 top-2 text-gray-400" aria-hidden>⌕</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat etiqueta="En curso" valor={tarjetas.length} tono="bg-white text-gray-900 ring-gray-200" />
        <Stat etiqueta="No asignados" valor={totalNoAsignados} tono="bg-orange-50 text-orange-800 ring-orange-200" />
        <Stat etiqueta="Asignados" valor={tarjetas.length - totalNoAsignados} tono="bg-emerald-50 text-emerald-800 ring-emerald-200" />
        <Stat etiqueta="Supervisores" valor={data.supervisores.length} tono="bg-indigo-50 text-indigo-800 ring-indigo-200" />
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex gap-4 overflow-x-auto pb-4">
        <Columna
          destino={NO_ASIGNADOS}
          titulo={<span className="flex items-center gap-2 text-sm font-bold text-orange-900"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-500 text-xs text-white">!</span>No asignados</span>}
          subtitulo={<span className="mt-0.5 block text-[11px] text-orange-700">Concursos en curso sin responsable</span>}
          estilo={{ contenedor: 'border-2 border-orange-300 bg-orange-50/60', encabezado: 'border-orange-200 bg-orange-100/70', contador: 'bg-orange-200 text-orange-900' }}
          tarjetas={de(null)}
          supervisores={data.supervisores}
          asignaciones={asignaciones}
          onAsignar={handleAsignar}
          moviendo={moviendo}
        />

        <div className="w-px shrink-0 self-stretch bg-gray-300" aria-hidden />

        {data.supervisores.map((sup, i) => {
          const color = COLORES[i % COLORES.length]
          return (
            <Columna
              key={sup.id}
              destino={sup.id}
              titulo={
                <span className="flex items-center gap-2">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${color.avatar}`}>{iniciales(sup)}</span>
                  <span className="truncate text-sm font-semibold text-gray-900">{capitalizar(nombreSup(sup))}</span>
                </span>
              }
              cabecera={
                <div className="flex flex-wrap gap-1">
                  {sup.efectores.length === 0
                    ? <span className="text-[11px] italic text-gray-400">Sin efectores a cargo</span>
                    : sup.efectores.map((e) => <span key={e} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">{e}</span>)}
                </div>
              }
              estilo={{ contenedor: `border-gray-200 border-t-4 ${color.borde} bg-white`, encabezado: 'border-gray-100 bg-gray-50/80', contador: 'bg-gray-200 text-gray-700' }}
              tarjetas={de(sup.id)}
              supervisores={data.supervisores}
              asignaciones={asignaciones}
              onAsignar={handleAsignar}
              moviendo={moviendo}
            />
          )
        })}
      </div>

      {/* Kanban de cada usuario */}
      <div className="flex items-center gap-3 pt-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">Kanban por usuario</h2>
        <span className="h-px flex-1 bg-gray-300" />
        <button
          onClick={() => setCerrados(data.supervisores.every((s) => cerrados.has(s.id)) ? new Set() : new Set(data.supervisores.map((s) => s.id)))}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm hover:bg-gray-50"
        >
          {data.supervisores.every((s) => cerrados.has(s.id)) ? 'Expandir todos' : 'Contraer todos'}
        </button>
      </div>
      <div className="space-y-4">
        {data.supervisores.map((sup, i) => (
          <KanbanUsuario
            key={sup.id}
            sup={sup}
            indice={i}
            tarjetas={de(sup.id)}
            supervisores={data.supervisores}
            asignaciones={asignaciones}
            onAsignar={handleAsignar}
            moviendo={moviendo}
            efectores={efectores}
            responsables={responsables}
            abierto={!cerrados.has(sup.id)}
            onToggle={() => setCerrados((c) => { const n = new Set(c); if (n.has(sup.id)) n.delete(sup.id); else n.add(sup.id); return n })}
          />
        ))}
      </div>
    </div>
  )
}
