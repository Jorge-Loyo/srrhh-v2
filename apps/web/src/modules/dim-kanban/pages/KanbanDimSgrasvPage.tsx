import { useState } from 'react'
import {
  useKanbanDimSgrasv,
  useAsignarDimConcurso,
  useCrearTareaDim,
  useAsignarEfectorDim,
  useQuitarEfectorDim,
  LABEL_COL,
  COLOR_COL,
  COLOR_BADGE,
  type KanbanTarjeta,
  type KanbanSupervisor,
  type ColEstado,
} from '../hooks/useDimKanban'
import { EtiquetaChip } from '@/shared/components/EtiquetaChip'
import { useDimEfectores, type DimEfector } from '@/modules/dotacion/hooks/useDimDotacion'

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
      {
        onSuccess: () => {
          setMostrarTarea(false)
          setMensajeTarea('')
          setDestinatarioId('')
        },
      },
    )
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-3 space-y-2 hover:shadow-md transition-shadow">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            {tarjeta.tipo.toUpperCase()}
          </span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${COLOR_BADGE[tarjeta.colorBadge]}`}>
            {tarjeta.diasSinMovimiento}d
          </span>
        </div>
        <button
          onClick={() => setExpandido((v) => !v)}
          className="text-gray-300 hover:text-gray-500 text-xs leading-none shrink-0"
        >
          {expandido ? '▲' : '▼'}
        </button>
      </div>

      {/* Efector + puesto */}
      <div>
        <p className="text-xs font-semibold text-gray-700 font-mono">{tarjeta.efector}</p>
        <p className="text-xs text-gray-600 line-clamp-2" title={tarjeta.literalPuesto}>
          {tarjeta.especialidad ?? tarjeta.literalPuesto}
        </p>
      </div>

      {/* Etiquetas */}
      {tarjeta.etiquetas.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tarjeta.etiquetas.map((e) => (
            <EtiquetaChip key={e.id} etiqueta={e} />
          ))}
        </div>
      )}

      {/* Expandido: detalle + asignación + tarea */}
      {expandido && (
        <div className="border-t pt-2 space-y-2 text-xs text-gray-500">
          <p><span className="font-medium text-gray-600">CR:</span> {tarjeta.codigoRegistro}</p>
          {tarjeta.subEstado  && <p><span className="font-medium text-gray-600">Sub-estado:</span> {tarjeta.subEstado}</p>}
          {tarjeta.eeBaja     && <p><span className="font-medium text-gray-600">EE Baja:</span> {tarjeta.eeBaja}</p>}
          {tarjeta.expediente && <p><span className="font-medium text-gray-600">Expediente:</span> {tarjeta.expediente}</p>}

          {/* Asignación */}
          <div>
            <p className="font-medium text-gray-600 mb-1">Asignado a:</p>
            <select
              value={asignadoId ?? ''}
              onChange={(e) => onAsignar(tarjeta.id, e.target.value || null)}
              className="w-full border rounded px-2 py-1 text-xs"
            >
              <option value="">— Sin asignar —</option>
              {supervisores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.apellido} {s.nombre}
                </option>
              ))}
            </select>
          </div>

          {/* Crear tarea */}
          {!mostrarTarea ? (
            <button
              onClick={() => setMostrarTarea(true)}
              className="w-full text-xs px-2 py-1 rounded border border-dashed border-gray-300 text-gray-500 hover:border-blue-400 hover:text-blue-600"
            >
              + Crear tarea
            </button>
          ) : (
            <div className="space-y-1.5 border rounded p-2 bg-gray-50">
              <select
                value={destinatarioId}
                onChange={(e) => setDestinatarioId(e.target.value)}
                className="w-full border rounded px-2 py-1 text-xs"
              >
                <option value="">— Destinatario —</option>
                {supervisores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.apellido} {s.nombre}
                  </option>
                ))}
              </select>
              <textarea
                value={mensajeTarea}
                onChange={(e) => setMensajeTarea(e.target.value)}
                placeholder="Mensaje de la tarea..."
                rows={2}
                className="w-full border rounded px-2 py-1 text-xs resize-none"
              />
              <div className="flex gap-1">
                <button
                  onClick={handleCrearTarea}
                  disabled={crearTarea.isPending || !mensajeTarea.trim() || !destinatarioId}
                  className="flex-1 text-xs px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  Enviar
                </button>
                <button
                  onClick={() => { setMostrarTarea(false); setMensajeTarea(''); setDestinatarioId('') }}
                  className="text-xs px-2 py-1 rounded border border-gray-300 text-gray-500 hover:bg-gray-100"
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
}: {
  estado:       ColEstado
  tarjetas:     KanbanTarjeta[]
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
}) {
  return (
    <div className={`flex flex-col rounded-xl border-2 ${COLOR_COL[estado]} min-w-[260px] max-w-[300px] w-full`}>
      <div className="px-3 py-2 border-b border-inherit">
        <span className="text-sm font-semibold text-gray-700">{LABEL_COL[estado]}</span>
        <span className="ml-2 text-xs text-gray-400">{tarjetas.length}</span>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-2 max-h-[calc(100vh-220px)]">
        {tarjetas.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-4">Sin concursos</p>
        ) : (
          tarjetas.map((t) => (
            <Tarjeta
              key={t.id}
              tarjeta={t}
              supervisores={supervisores}
              asignadoId={asignaciones.get(t.id) ?? null}
              onAsignar={onAsignar}
            />
          ))
        )}
      </div>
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
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Efectores a cargo</span>
      {sup.efectores.length === 0 && <span className="text-xs text-gray-400">Ninguno</span>}
      {sup.efectores.map((sigla) => (
        <span key={sigla} title={nombre(sigla) ?? sigla} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
          {sigla}
          <button
            type="button"
            aria-label={`Quitar ${sigla}`}
            disabled={quitar.isPending}
            onClick={() => quitar.mutate({ usuarioId: sup.id, efector: sigla })}
            className="text-blue-400 hover:text-red-600"
          >
            ×
          </button>
        </span>
      ))}
      <div className="ml-auto flex items-center gap-1.5">
        <select value={nuevo} onChange={(e) => setNuevo(e.target.value)} className="max-w-[16rem] rounded border px-2 py-1 text-xs" aria-label={`Agregar efector a ${sup.apellido ?? sup.username}`}>
          <option value="">Agregar efector…</option>
          {disponibles.map((e) => {
            const resp = responsables.get(e.sigla)
            return (
              <option key={e.sigla} value={e.sigla}>
                {e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}{resp ? ` (a cargo de ${resp.apellido ?? resp.username})` : ''}
              </option>
            )
          })}
        </select>
        <button type="button" onClick={agregar} disabled={!nuevo || asignar.isPending} className="rounded bg-primary px-2.5 py-1 text-xs font-semibold text-gray-900 hover:bg-primary-dark disabled:opacity-40">
          Asignar
        </button>
      </div>
      {otro && <p className="w-full text-[11px] text-amber-700">{nuevo} hoy está a cargo de {otro.apellido} {otro.nombre}: pasa a {sup.apellido} {sup.nombre}.</p>}
      {error && <p className="w-full text-[11px] text-red-700">{error}</p>}
    </div>
  )
}

// ─── Panel supervisor ─────────────────────────────────────────────────────────

function PanelSupervisor({
  sup,
  supervisores,
  asignaciones,
  onAsignar,
  columnas,
  efectores,
  responsables,
}: {
  sup:          KanbanSupervisor
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  columnas:     ColEstado[]
  efectores:    DimEfector[]
  responsables: Map<string, KanbanSupervisor>
}) {
  const total = columnas.reduce((acc, col) => acc + sup.tarjetas[col].length, 0)
  const [abierto, setAbierto] = useState(true)

  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
      <button
        onClick={() => setAbierto((v) => !v)}
        className="flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-gray-900"
      >
        <span>{abierto ? '▼' : '▶'}</span>
        <span>{sup.apellido || sup.nombre ? `${sup.apellido ?? ''} ${sup.nombre ?? ''}`.trim() : sup.username}</span>
        <span className="text-xs font-normal text-gray-400">· {total} concursos en curso</span>
      </button>

      <EfectoresSupervisor sup={sup} efectores={efectores} responsables={responsables} />

      {abierto && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {columnas.map((col) => (
            <Columna
              key={col}
              estado={col}
              tarjetas={sup.tarjetas[col]}
              supervisores={supervisores}
              asignaciones={asignaciones}
              onAsignar={onAsignar}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Página principal ─────────────────────────────────────────────────────────

export function KanbanDimSgrasvPage() {
  const { data, isLoading } = useKanbanDimSgrasv()
  const { data: efectores = [] } = useDimEfectores()
  const asignar = useAsignarDimConcurso()

  const asignaciones = new Map<string, string>()
  if (data) {
    for (const sup of data.supervisores) {
      for (const col of data.columnas) {
        for (const t of sup.tarjetas[col]) {
          asignaciones.set(t.id, sup.id)
        }
      }
    }
  }

  // Efector -> supervisor responsable.
  const responsables = new Map<string, KanbanSupervisor>()
  for (const s of data?.supervisores ?? []) for (const e of s.efectores) responsables.set(e, s)

  function handleAsignar(concursoId: string, usuarioId: string | null) {
    asignar.mutate({ dimConcursoId: concursoId, usuarioId })
  }

  if (isLoading) return <div className="p-6 text-sm text-gray-500">Cargando kanban...</div>
  if (!data)     return <div className="p-6 text-sm text-red-500">Error al cargar el kanban.</div>

  const totalGeneral =
    data.supervisores.reduce((acc, s) => acc + data.columnas.reduce((a, c) => a + s.tarjetas[c].length, 0), 0) +
    data.columnas.reduce((acc, c) => acc + data.sinAsignar[c].length, 0)

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Kanban de concursos</h1>
          <p className="text-sm text-gray-500">Concursos en curso sin asignar y los de cada usuario de Supervisión de Concursos.</p>
        </div>
        <span className="text-sm text-gray-500">{totalGeneral} concursos</span>
      </div>

      {/* Sin asignar */}
      {data.columnas.some((c) => data.sinAsignar[c].length > 0) && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-orange-600">
            Sin asignar · {data.columnas.reduce((acc, c) => acc + data.sinAsignar[c].length, 0)}
          </p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {data.columnas.map((col) => (
              <Columna
                key={col}
                estado={col}
                tarjetas={data.sinAsignar[col]}
                supervisores={data.supervisores}
                asignaciones={asignaciones}
                onAsignar={handleAsignar}
              />
            ))}
          </div>
        </div>
      )}

      <hr />

      {/* Por supervisor */}
      <div className="space-y-6">
        {data.supervisores.map((sup) => (
          <PanelSupervisor
            key={sup.id}
            sup={sup}
            supervisores={data.supervisores}
            asignaciones={asignaciones}
            onAsignar={handleAsignar}
            columnas={data.columnas}
            efectores={efectores}
            responsables={responsables}
          />
        ))}
      </div>
    </div>
  )
}
