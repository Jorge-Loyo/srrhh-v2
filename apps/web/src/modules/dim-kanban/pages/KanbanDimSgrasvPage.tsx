import { useState } from 'react'
import {
  useKanbanDimSgrasv,
  useAsignarDimConcurso,
  useCrearTareaDim,
  LABEL_COL,
  COLOR_COL,
  COLOR_BADGE,
  type KanbanTarjeta,
  type KanbanSupervisor,
  type ColEstado,
} from '../hooks/useDimKanban'
import { EtiquetaChip } from '@/shared/components/EtiquetaChip'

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
                  {s.apellido} {s.nombre} ({s.rolSlug})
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

// ─── Panel supervisor ─────────────────────────────────────────────────────────

function PanelSupervisor({
  sup,
  supervisores,
  asignaciones,
  onAsignar,
  columnas,
}: {
  sup:          KanbanSupervisor
  supervisores: KanbanSupervisor[]
  asignaciones: Map<string, string>
  onAsignar:    (concursoId: string, usuarioId: string | null) => void
  columnas:     ColEstado[]
}) {
  const total = columnas.reduce((acc, col) => acc + sup.tarjetas[col].length, 0)
  const [abierto, setAbierto] = useState(true)

  return (
    <div className="space-y-2">
      <button
        onClick={() => setAbierto((v) => !v)}
        className="flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-gray-900"
      >
        <span>{abierto ? '▼' : '▶'}</span>
        <span>{sup.apellido} {sup.nombre}</span>
        <span className="text-xs font-normal text-gray-400">({sup.rolSlug})</span>
        <span className="text-xs font-normal text-gray-400">· {total} concursos</span>
        {sup.efectores.length > 0 && (
          <span className="text-xs font-normal text-blue-500">
            [{sup.efectores.join(', ')}]
          </span>
        )}
      </button>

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
        <h1 className="text-xl font-semibold text-gray-900">Kanban concursos dim</h1>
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
          />
        ))}
      </div>
    </div>
  )
}
