// Kanban de concursos de SGRASV: concursos en curso sin asignar y los de cada usuario de Supervisión de Concursos,
// con los efectores que cada uno tiene a cargo. Ocupa todo el ancho: tres columnas (No iniciado, Autorizado, Activo).
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  useKanbanDimSgrasv,
  useAsignarDimConcurso,
  useCrearTareaDim,
  useAsignarEfectorDim,
  useQuitarEfectorDim,
  LABEL_COL,
  type KanbanTarjeta,
  type KanbanSupervisor,
  type ColEstado,
} from '../hooks/useDimKanban'
import { EtiquetaChip } from '@/shared/components/EtiquetaChip'
import { useDimEfectores, type DimEfector } from '@/modules/dotacion/hooks/useDimDotacion'
import { capitalizar } from '@/shared/lib/utils'

// ─── Estilos por columna y por días sin movimiento ──────────────────────────────

const ESTILO_COL: Record<ColEstado, { cabecera: string; punto: string; fondo: string; chip: string }> = {
  no_iniciado: { cabecera: 'bg-slate-100 text-slate-700 border-slate-200', punto: 'bg-slate-400', fondo: 'bg-slate-50/70', chip: 'bg-slate-200 text-slate-700' },
  autorizado:  { cabecera: 'bg-amber-100 text-amber-800 border-amber-200', punto: 'bg-amber-500', fondo: 'bg-amber-50/50', chip: 'bg-amber-200 text-amber-800' },
  activo:      { cabecera: 'bg-sky-100 text-sky-800 border-sky-200',       punto: 'bg-sky-500',   fondo: 'bg-sky-50/50',   chip: 'bg-sky-200 text-sky-800' },
}
const ESTILO_DIAS: Record<KanbanTarjeta['colorBadge'], string> = {
  verde:   'bg-emerald-50 text-emerald-700 ring-emerald-200',
  naranja: 'bg-orange-50 text-orange-700 ring-orange-200',
  rojo:    'bg-red-50 text-red-700 ring-red-200',
}
const ESTILO_TIPO: Record<string, string> = {
  cph:    'bg-violet-100 text-violet-700',
  ceetps: 'bg-teal-100 text-teal-700',
}
// Color del avatar de cada supervisor (estable por posición).
const AVATARES = ['bg-indigo-500', 'bg-rose-500', 'bg-emerald-600', 'bg-amber-500', 'bg-cyan-600', 'bg-fuchsia-500', 'bg-lime-600', 'bg-orange-500']
const POR_PAGINA = 40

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
}: {
  tarjeta:      KanbanTarjeta
  supervisores: KanbanSupervisor[]
  asignadoId:   string | null
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
}) {
  const [expandido, setExpandido]       = useState(false)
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
    <div className="group rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition hover:-translate-y-px hover:border-gray-300 hover:shadow-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESTILO_TIPO[tarjeta.tipo] ?? 'bg-gray-100 text-gray-600'}`}>
            {tarjeta.tipo}
          </span>
          <span className="font-mono text-xs font-semibold text-gray-800">{tarjeta.efector}</span>
        </div>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${ESTILO_DIAS[tarjeta.colorBadge]}`}
          title="Días sin movimiento"
        >
          {tarjeta.diasSinMovimiento} d
        </span>
      </div>

      <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug text-gray-800" title={tarjeta.literalPuesto}>
        {capitalizar(tarjeta.especialidad ?? tarjeta.literalPuesto) || 'Sin puesto'}
      </p>
      {tarjeta.especialidad && tarjeta.literalPuesto && (
        <p className="line-clamp-1 text-xs text-gray-500">{capitalizar(tarjeta.literalPuesto)}</p>
      )}

      {tarjeta.etiquetas.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {tarjeta.etiquetas.slice(0, 3).map((e) => <EtiquetaChip key={e.id} etiqueta={e} />)}
          {tarjeta.etiquetas.length > 3 && <span className="text-[10px] text-gray-400">+{tarjeta.etiquetas.length - 3}</span>}
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
        <span className="truncate font-mono text-[11px] text-gray-500">{tarjeta.codigoCargo ?? 'Sin cargo'}</span>
        <div className="flex items-center gap-1">
          <Link
            to={`/concursos/${tarjeta.tipo}/${tarjeta.id}/wizard`}
            className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-secondary hover:bg-secondary/10"
          >
            Abrir
          </Link>
          <button
            onClick={() => setExpandido((v) => !v)}
            aria-expanded={expandido}
            className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-gray-500 hover:bg-gray-100"
          >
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

          <label className="block">
            <span className="mb-1 block font-medium text-gray-500">Asignado a</span>
            <select
              value={asignadoId ?? ''}
              onChange={(e) => onAsignar(tarjeta.id, e.target.value || null)}
              className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs"
            >
              <option value="">Sin asignar</option>
              {supervisores.map((s) => <option key={s.id} value={s.id}>{nombreSup(s)}</option>)}
            </select>
          </label>

          {!mostrarTarea ? (
            <button
              onClick={() => setMostrarTarea(true)}
              className="w-full rounded border border-dashed border-gray-300 px-2 py-1 text-xs text-gray-500 hover:border-secondary hover:text-secondary"
            >
              + Crear tarea
            </button>
          ) : (
            <div className="space-y-1.5 rounded border border-gray-200 bg-white p-2">
              <select value={destinatarioId} onChange={(e) => setDestinatarioId(e.target.value)} className="w-full rounded border px-2 py-1 text-xs">
                <option value="">Destinatario</option>
                {supervisores.map((s) => <option key={s.id} value={s.id}>{nombreSup(s)}</option>)}
              </select>
              <textarea
                value={mensajeTarea}
                onChange={(e) => setMensajeTarea(e.target.value)}
                placeholder="Mensaje de la tarea…"
                rows={2}
                className="w-full resize-none rounded border px-2 py-1 text-xs"
              />
              <div className="flex gap-1">
                <button
                  onClick={handleCrearTarea}
                  disabled={crearTarea.isPending || !mensajeTarea.trim() || !destinatarioId}
                  className="flex-1 rounded bg-secondary px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                >
                  Enviar
                </button>
                <button
                  onClick={() => { setMostrarTarea(false); setMensajeTarea(''); setDestinatarioId('') }}
                  className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-500 hover:bg-gray-100"
                >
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

// ─── Columna ─────────────────────────────────────────────────────────────────

function Columna({
  estado,
  tarjetas,
  supervisores,
  asignaciones,
  onAsignar,
  alto = 'max-h-[34rem]',
}: {
  estado:       ColEstado
  tarjetas:     KanbanTarjeta[]
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  alto?:        string
}) {
  const [limite, setLimite] = useState(POR_PAGINA)
  const e = ESTILO_COL[estado]
  const visibles = tarjetas.slice(0, limite)
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border ${e.cabecera.split(' ').pop()} ${e.fondo}`}>
      <div className={`flex items-center justify-between border-b px-3 py-2 ${e.cabecera}`}>
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className={`h-2 w-2 rounded-full ${e.punto}`} />
          {LABEL_COL[estado]}
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${e.chip}`}>{tarjetas.length.toLocaleString('es-AR')}</span>
      </div>
      <div className={`flex-1 space-y-2 overflow-y-auto p-2 ${alto}`}>
        {tarjetas.length === 0 ? (
          <p className="py-6 text-center text-xs text-gray-400">Sin concursos</p>
        ) : (
          <>
            {visibles.map((t) => (
              <Tarjeta key={t.id} tarjeta={t} supervisores={supervisores} asignadoId={asignaciones.get(t.id) ?? null} onAsignar={onAsignar} />
            ))}
            {tarjetas.length > limite && (
              <button
                onClick={() => setLimite((l) => l + POR_PAGINA)}
                className="w-full rounded-lg border border-dashed border-gray-300 bg-white/70 py-1.5 text-xs font-semibold text-gray-600 hover:bg-white"
              >
                Mostrar {Math.min(POR_PAGINA, tarjetas.length - limite)} más ({(tarjetas.length - limite).toLocaleString('es-AR')} restantes)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Tablero(props: {
  columnas:     ColEstado[]
  tarjetas:     Record<ColEstado, KanbanTarjeta[]>
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  alto?:        string
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {props.columnas.map((col) => (
        <Columna
          key={col}
          estado={col}
          tarjetas={props.tarjetas[col]}
          supervisores={props.supervisores}
          asignaciones={props.asignaciones}
          onAsignar={props.onAsignar}
          alto={props.alto}
        />
      ))}
    </div>
  )
}

// ─── Efectores a cargo del supervisor ────────────────────────────────────────
// Cada usuario es responsable de los efectores que se le asignan: los concursos de esos efectores le quedan a él
// (y más adelante le llegan sus notificaciones). Un efector tiene un solo responsable: asignarlo lo saca del anterior.

function EfectoresSupervisor({ sup, efectores, responsables }: {
  sup:          KanbanSupervisor
  efectores:    DimEfector[]
  responsables: Map<string, KanbanSupervisor>
}) {
  const [nuevo, setNuevo] = useState('')
  const [error, setError] = useState('')
  const asignar = useAsignarEfectorDim()
  const quitar  = useQuitarEfectorDim()
  const nombre = (sigla: string) => efectores.find((e) => e.sigla === sigla)?.nombre ?? null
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
        <span key={sigla} title={nombre(sigla) ?? sigla} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
          {sigla}
          <button
            type="button"
            aria-label={`Quitar ${sigla}`}
            disabled={quitar.isPending}
            onClick={() => quitar.mutate({ usuarioId: sup.id, efector: sigla })}
            className="flex h-4 w-4 items-center justify-center rounded-full text-indigo-400 hover:bg-red-100 hover:text-red-600"
          >
            ×
          </button>
        </span>
      ))}
      <div className="ml-auto flex items-center gap-1.5">
        <select value={nuevo} onChange={(e) => setNuevo(e.target.value)} className="max-w-[18rem] rounded-md border border-gray-300 px-2 py-1 text-xs" aria-label={`Agregar efector a ${nombreSup(sup)}`}>
          <option value="">Agregar efector…</option>
          {disponibles.map((e) => {
            const resp = responsables.get(e.sigla)
            return (
              <option key={e.sigla} value={e.sigla}>
                {e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}{resp ? ` (a cargo de ${nombreSup(resp)})` : ''}
              </option>
            )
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

// ─── Sección de un supervisor ─────────────────────────────────────────────────

function PanelSupervisor({
  sup, indice, supervisores, asignaciones, onAsignar, columnas, tarjetas, efectores, responsables, abierto, onToggle,
}: {
  sup:          KanbanSupervisor
  indice:       number
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  columnas:     ColEstado[]
  tarjetas:     Record<ColEstado, KanbanTarjeta[]>
  efectores:    DimEfector[]
  responsables: Map<string, KanbanSupervisor>
  abierto:      boolean
  onToggle:     () => void
}) {
  const total = columnas.reduce((acc, col) => acc + tarjetas[col].length, 0)
  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <button onClick={onToggle} aria-expanded={abierto} className="flex w-full items-center gap-3 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white px-4 py-3 text-left hover:from-gray-100">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${AVATARES[indice % AVATARES.length]}`}>
          {iniciales(sup)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-gray-900">{capitalizar(nombreSup(sup))}</span>
          <span className="block text-xs text-gray-500">
            {total.toLocaleString('es-AR')} concursos en curso · {sup.efectores.length} {sup.efectores.length === 1 ? 'efector' : 'efectores'}
          </span>
        </span>
        <span className="hidden items-center gap-1.5 sm:flex">
          {columnas.map((c) => (
            <span key={c} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTILO_COL[c].chip}`} title={LABEL_COL[c]}>
              {LABEL_COL[c]} {tarjetas[c].length}
            </span>
          ))}
        </span>
        <span className={`text-gray-400 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden>▾</span>
      </button>
      <div className="space-y-3 p-4">
        <EfectoresSupervisor sup={sup} efectores={efectores} responsables={responsables} />
        {abierto && (
          total === 0
            ? <p className="rounded-lg border border-dashed border-gray-200 py-6 text-center text-sm text-gray-400">Sin concursos en curso. Asignale efectores o concursos.</p>
            : <Tablero columnas={columnas} tarjetas={tarjetas} supervisores={supervisores} asignaciones={asignaciones} onAsignar={onAsignar} alto="max-h-[28rem]" />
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
  const [sinAsignarAbierto, setSinAsignarAbierto] = useState(true)
  const [cerrados, setCerrados] = useState<Set<string>>(new Set())
  const q = busqueda.trim().toLowerCase()

  const asignaciones = useMemo(() => {
    const m = new Map<string, string>()
    for (const sup of data?.supervisores ?? []) for (const col of data!.columnas) for (const t of sup.tarjetas[col]) m.set(t.id, sup.id)
    return m
  }, [data])
  // Efector -> supervisor responsable.
  const responsables = useMemo(() => {
    const m = new Map<string, KanbanSupervisor>()
    for (const s of data?.supervisores ?? []) for (const e of s.efectores) m.set(e, s)
    return m
  }, [data])
  const filtrar = (t: Record<ColEstado, KanbanTarjeta[]>) =>
    Object.fromEntries((data?.columnas ?? []).map((c) => [c, t[c].filter((x) => coincide(x, q))])) as Record<ColEstado, KanbanTarjeta[]>

  if (isLoading) return <div className="p-6 text-sm text-gray-500">Cargando kanban…</div>
  if (!data)     return <div className="p-6 text-sm text-red-500">Error al cargar el kanban.</div>

  const suma = (t: Record<ColEstado, KanbanTarjeta[]>) => data.columnas.reduce((a, c) => a + t[c].length, 0)
  const totalSinAsignar = suma(data.sinAsignar)
  const totalAsignados = data.supervisores.reduce((a, s) => a + suma(s.tarjetas), 0)
  const sinAsignarFiltrado = filtrar(data.sinAsignar)
  const todosCerrados = data.supervisores.every((s) => cerrados.has(s.id))

  function handleAsignar(concursoId: string, usuarioId: string | null) {
    asignar.mutate({ dimConcursoId: concursoId, usuarioId })
  }
  function toggle(id: string) {
    setCerrados((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  return (
    <div className="-m-6 min-h-full space-y-5 bg-gradient-to-b from-slate-100 to-slate-50 p-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-primary text-2xl font-bold text-gray-900">Kanban de concursos</h1>
          <p className="text-sm text-gray-500">Concursos en curso sin asignar y los de cada usuario de Supervisión de Concursos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar efector, puesto, cargo o expediente…"
              className="w-80 rounded-lg border border-gray-300 bg-white py-2 pl-8 pr-3 text-sm shadow-sm focus:border-secondary focus:outline-none"
            />
            <span className="pointer-events-none absolute left-2.5 top-2 text-gray-400" aria-hidden>⌕</span>
          </div>
          <button
            onClick={() => setCerrados(todosCerrados ? new Set() : new Set(data.supervisores.map((s) => s.id)))}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            {todosCerrados ? 'Expandir todos' : 'Contraer todos'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat etiqueta="En curso" valor={totalSinAsignar + totalAsignados} tono="bg-white text-gray-900 ring-gray-200" />
        <Stat etiqueta="Sin asignar" valor={totalSinAsignar} tono="bg-orange-50 text-orange-800 ring-orange-200" />
        <Stat etiqueta="Asignados" valor={totalAsignados} tono="bg-emerald-50 text-emerald-800 ring-emerald-200" />
        <Stat etiqueta="Supervisores" valor={data.supervisores.length} tono="bg-indigo-50 text-indigo-800 ring-indigo-200" />
      </div>

      {/* Sin asignar */}
      <section className="overflow-hidden rounded-2xl border-2 border-orange-200 bg-white shadow-sm">
        <button
          onClick={() => setSinAsignarAbierto((v) => !v)}
          aria-expanded={sinAsignarAbierto}
          className="flex w-full items-center gap-3 bg-gradient-to-r from-orange-50 to-white px-4 py-3 text-left"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-base font-bold text-white">!</span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-orange-900">Sin asignar</span>
            <span className="block text-xs text-orange-700">
              {totalSinAsignar.toLocaleString('es-AR')} concursos sin responsable. Asignalos desde la tarjeta o asigná su efector a un supervisor.
            </span>
          </span>
          <span className={`text-orange-400 transition-transform ${sinAsignarAbierto ? 'rotate-180' : ''}`} aria-hidden>▾</span>
        </button>
        {sinAsignarAbierto && (
          <div className="border-t border-orange-100 p-4">
            <Tablero columnas={data.columnas} tarjetas={sinAsignarFiltrado} supervisores={data.supervisores} asignaciones={asignaciones} onAsignar={handleAsignar} />
          </div>
        )}
      </section>

      {/* Supervisores */}
      <div className="flex items-center gap-3 pt-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">Supervisión de Concursos</h2>
        <span className="h-px flex-1 bg-gray-300" />
      </div>
      <div className="space-y-4">
        {data.supervisores.map((sup, i) => (
          <PanelSupervisor
            key={sup.id}
            sup={sup}
            indice={i}
            supervisores={data.supervisores}
            asignaciones={asignaciones}
            onAsignar={handleAsignar}
            columnas={data.columnas}
            tarjetas={filtrar(sup.tarjetas)}
            efectores={efectores}
            responsables={responsables}
            abierto={!cerrados.has(sup.id)}
            onToggle={() => toggle(sup.id)}
          />
        ))}
      </div>
    </div>
  )
}
