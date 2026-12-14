import { usePanelesDetalle } from '@/shared/components/PanelesDetalle'
import { useEffect, useRef, useCallback, memo, useMemo, useState } from 'react'
import {
  ChevronRightIcon,
  ChevronDownIcon,
  UserIcon,
  BriefcaseIcon,
  BuildingOfficeIcon,
} from '@heroicons/react/24/outline'
import { tipoColor,
  stripRedundantPrefix,
  agruparDept,
  esDireccionAdjuntaGestion,
  UMBRAL_DEPT,
  etiquetaSituacion,
} from '../lib/organigramaHelpers'
import type { OrganigramaNodo, OrganigramaPersona } from '../hooks/useOrganigrama'
import type { GrupoDept } from '../lib/organigramaHelpers'
import { capitalizar, capitalizarEtiqueta } from '@/shared/lib/utils'

export interface PersonaSeleccionada {
  persona: OrganigramaPersona
  nodeName: string
  nodeTitle: string
}

interface Props {
  node: OrganigramaNodo
  depth?: number
  onPersonaClick: (data: PersonaSeleccionada) => void
  forceOpenIds?: Set<string>
  highlightId?: string | null
  // Accordion: el padre controla qué hijo está abierto
  isOpen?: boolean
  onToggle?: (id: string) => void
}

// Nodo hoja de acordeón para grupos DEPT
const GrupoDeptAcordeon = memo(function GrupoDeptAcordeon({
  grupo,
  depth,
  onPersonaClick,
  forceOpenIds,
  highlightId,
  isOpen,
  onToggle,
}: {
  grupo: GrupoDept
  depth: number
  onPersonaClick: (data: PersonaSeleccionada) => void
  forceOpenIds?: Set<string>
  highlightId?: string | null
  isOpen: boolean
  onToggle: (id: string) => void
}) {
  const indent = depth * 20
  // openChildId: qué hijo del grupo está abierto (accordion interno)
  const [openChildId, setOpenChildId] = useState<string | null>(null)

  // Forzar apertura si algún nodo del grupo está en forceOpenIds
  useEffect(() => {
    if (forceOpenIds && grupo.nodos.some((n) => forceOpenIds.has(n.id))) {
      onToggle(grupo.label)
      const target = grupo.nodos.find((n) => forceOpenIds.has(n.id))
      if (target) setOpenChildId(target.id)
    }
  }, [forceOpenIds, grupo.nodos, grupo.label, onToggle])

  const handleChildToggle = useCallback((id: string) => {
    setOpenChildId((prev) => (prev === id ? null : id))
  }, [])

  return (
    <div>
      <div
        className="flex items-center gap-2 py-2 px-2 rounded-lg hover:bg-blue-50 cursor-pointer border border-transparent hover:border-blue-100"
        style={{ marginLeft: indent }}
        onClick={() => onToggle(grupo.label)}
      >
        <span className="flex-shrink-0 w-5 h-5 flex items-center justify-center text-gray-400">
          {isOpen ? (
            <ChevronDownIcon className="w-3.5 h-3.5" />
          ) : (
            <ChevronRightIcon className="w-3.5 h-3.5" />
          )}
        </span>
        <BuildingOfficeIcon className="w-5 h-5 text-blue-500 flex-shrink-0" />
        <span className="text-sm font-semibold text-blue-700">{grupo.label}</span>
      </div>
      {isOpen && (
        <div>
          {grupo.nodos.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              onPersonaClick={onPersonaClick}
              forceOpenIds={forceOpenIds}
              highlightId={highlightId}
              isOpen={openChildId === child.id}
              onToggle={handleChildToggle}
            />
          ))}
        </div>
      )}
    </div>
  )
})

export const TreeNode = memo(function TreeNode({
  node,
  depth = 0,
  onPersonaClick,
  forceOpenIds,
  highlightId,
  isOpen: isOpenProp,
  onToggle,
}: Props) {
  // Nodo raíz (depth=0) maneja su propio estado; el resto es controlado por el padre
  const [rootOpen, setRootOpen] = useState(true)
  const isOpen = depth === 0 ? rootOpen : (isOpenProp ?? false)

  // openChildId: qué hijo directo está abierto (accordion)
  const [openChildId, setOpenChildId] = useState<string | null>(() => {
    // Al iniciar, abrir el primer hijo si depth < 1
    return depth < 1 && node.hijos.length > 0 ? node.hijos[0]!.id : null
  })
  // openGroupLabel: qué grupo DEPT está abierto
  const [openGroupLabel, setOpenGroupLabel] = useState<string | null>(null)

  const hasChildren = node.hijos.length > 0
  const indent = depth * 20
  const isHighlighted = highlightId != null && node.id === highlightId
  const rowRef = useRef<HTMLDivElement>(null)

  // forceOpen: si este nodo está en forceOpenIds, abrirlo y notificar al padre
  useEffect(() => {
    if (!forceOpenIds?.has(node.id)) return
    if (depth === 0) setRootOpen(true)
    else onToggle?.(node.id)
  }, [forceOpenIds, node.id, depth, onToggle])

  // forceOpen: si un descendiente está en forceOpenIds, abrir el hijo correcto
  useEffect(() => {
    if (!forceOpenIds || !hasChildren) return
    for (const child of node.hijos) {
      if (forceOpenIds.has(child.id)) {
        setOpenChildId(child.id)
        return
      }
    }
  }, [forceOpenIds, node.hijos, hasChildren])

  useEffect(() => {
    if (isHighlighted) rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [isHighlighted])

  const handleToggleSelf = useCallback(() => {
    if (depth === 0) setRootOpen((o) => !o)
    else onToggle?.(node.id)
  }, [depth, onToggle, node.id])

  const handleChildToggle = useCallback((id: string) => {
    setOpenChildId((prev) => (prev === id ? null : id))
    setOpenGroupLabel(null)
  }, [])

  const handleGroupToggle = useCallback((label: string) => {
    setOpenGroupLabel((prev) => (prev === label ? null : label))
    setOpenChildId(null)
  }, [])

  const { hijosNormales, gruposDept } = useMemo(() => {
    // Ravioli "DGA": agrupar las Direcciones Adjuntas de Gestión Administrativa
    // (una por hospital) en un acordeón, en vez de ~15 filas sueltas. Es un
    // agrupador, no un puesto real.
    const hijosDGA = node.hijos.filter((h) => esDireccionAdjuntaGestion(h))
    const agrupaDGA = hijosDGA.length >= 2
    const grupoDGA: GrupoDept[] = agrupaDGA
      ? [{ label: `DGA — Direcciones Adjuntas de Gestión (${hijosDGA.length})`, nodos: hijosDGA }]
      : []

    const base = agrupaDGA ? node.hijos.filter((h) => !esDireccionAdjuntaGestion(h)) : node.hijos
    const hijosDept = base.filter((h) => h.tipo === 'DEPT')
    if (hijosDept.length < UMBRAL_DEPT) {
      return { hijosNormales: base, gruposDept: grupoDGA }
    }
    return {
      hijosNormales: base.filter((h) => h.tipo !== 'DEPT'),
      gruposDept: [...agruparDept(hijosDept), ...grupoDGA],
    }
  }, [node.hijos])

  return (
    <div>
      <div
        ref={rowRef}
        className={`flex items-start gap-2 py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors duration-700 ${
          depth === 0 ? 'mb-1' : ''
        } ${isHighlighted ? 'bg-amber-100 ring-2 ring-amber-400' : ''}`}
        style={{ marginLeft: indent }}
      >
        <button
          onClick={handleToggleSelf}
          disabled={!hasChildren}
          className={`flex-shrink-0 mt-0.5 w-5 h-5 flex items-center justify-center rounded ${
            hasChildren ? 'text-gray-500 hover:text-gray-800' : 'cursor-default'
          }`}
        >
          {hasChildren ? (
            isOpen ? (
              <ChevronDownIcon className="w-3.5 h-3.5" />
            ) : (
              <ChevronRightIcon className="w-3.5 h-3.5" />
            )
          ) : (
            // Marcador de nodo hoja — antes acá no se renderizaba nada y la
            // única forma de notar "esto no se puede desplegar" era fijarse
            // que faltaba la flechita. Un punto explícito es una señal
            // positiva en vez de depender de una ausencia.
            <span className="w-1 h-1 rounded-full bg-gray-300" aria-hidden="true" />
          )}
        </button>

        <span
          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 mt-0.5 ${tipoColor(node.tipo)}`}
        >
          {node.tipo}
        </span>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900 leading-tight">
            {stripRedundantPrefix(node.nombre)}
          </p>
          {node.persona ? (
            <p
              className="text-xs text-secondary flex items-center gap-1 mt-0.5 cursor-pointer hover:underline"
              onClick={() =>
                onPersonaClick({
                  persona: node.persona!,
                  nodeName: stripRedundantPrefix(node.nombre),
                  nodeTitle: node.tipo,
                })
              }
            >
              <UserIcon className="w-3 h-3 flex-shrink-0" />
              {capitalizar(node.persona.nombre)}
              {node.persona.cargo && <span className="text-gray-500 ml-1">· {capitalizarEtiqueta(node.persona.cargo)}</span>}
              {node.persona.cargoId && (
                <button
                  onClick={(e) => { e.stopPropagation(); usePanelesDetalle.getState().abrirCargo(node.persona!.cargoId!) }}
                  className="inline-flex items-center gap-1 font-mono text-[10px] bg-gray-100 border border-gray-200 text-gray-500 px-1.5 py-0.5 rounded hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-colors ml-1"
                >
                  <BriefcaseIcon className="w-3 h-3" />
                  {node.persona.codigoCargo ?? 'Ver cargo'}
                </button>
              )}
            </p>
          ) : node.cargoVacante ? (
            <p className="text-xs text-amber-600 font-medium mt-0.5 flex items-center gap-1.5">
              <span className="italic">Vacante</span>
              <button
                onClick={(e) => { e.stopPropagation(); if (node.cargoVacante!.cargoId) usePanelesDetalle.getState().abrirCargo(node.cargoVacante!.cargoId) }}
                className="inline-flex items-center gap-1 font-mono text-[10px] bg-amber-50 border border-amber-200 text-amber-700 px-1.5 py-0.5 rounded hover:bg-amber-100 transition-colors not-italic"
              >
                <BriefcaseIcon className="w-3 h-3" />
                {node.cargoVacante.codigoCargo ?? 'Ver cargo'}
              </button>
            </p>
          ) : node.razonSinCargo === 'guardia_residencia_docente' ? (
            <p className="text-xs text-gray-400 mt-0.5 italic">Guardia / Residencia</p>
          ) : node.razonSinCargo === 'dato_incompleto' ? (
            <p className="text-xs text-gray-400 mt-0.5 italic">Dato incompleto en padrón</p>
          ) : node.tipo ===
            'REGIMEN' ? null /* Los nodos REGIMEN son agrupadores de escalafón, no cargos — no pueden estar "vacantes" */ : (
            <p className="text-xs text-amber-600 font-medium mt-0.5 italic">Vacante</p>
          )}
          {!node.persona && node.titularEnRetencion && (
            <p
              className="text-[11px] text-gray-500 mt-0.5"
              title="La jefatura figura en retención de cargo: no se asume cubierta ni vacante"
            >
              Titular en retención: {capitalizar(node.titularEnRetencion.nombre)}
              {node.titularEnRetencion.codigoCargo && (
                <span className="font-mono text-[10px] ml-1">· {node.titularEnRetencion.codigoCargo}</span>
              )}
              <span className="italic ml-1">
                {node.titularEnRetencion.tieneOtroCargoActivo
                  ? '(ejerce en otro cargo)'
                  : '(sin otro cargo activo)'}
              </span>
            </p>
          )}
          {node.persona && node.otrosTitulares && node.otrosTitulares.length > 0 && (
            <ul className="mt-0.5 space-y-0.5" title="Otros cargos de conducción activos en esta repartición">
              {node.otrosTitulares.map((o) => (
                <li key={`${o.cargoId ?? o.personaId ?? o.nombre}-${o.jcat ?? ''}`} className="text-[11px] text-gray-500 flex items-center gap-1">
                  <UserIcon className="w-3 h-3 flex-shrink-0 opacity-60" />
                  {capitalizar(o.nombre)}
                  {o.cargo && <span className="ml-1">· {capitalizarEtiqueta(o.cargo)}</span>}
                  {o.jcat && <span className="font-mono text-[10px] ml-1">{o.jcat}</span>}
                  {o.situacionRevista && o.situacionRevista.toLowerCase() !== 'activo' && (
                    <span className="italic ml-1">
                      ({etiquetaSituacion(o.situacionRevista)}
                      {o.tieneOtroCargoActivo ? ', ejerce en otro cargo' : ''})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {node.id && node.tipo !== 'REGIMEN' && (
            <span className="inline-block text-[10px] font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded mt-1">
              {node.id}
            </span>
          )}
        </div>
      </div>

      {hasChildren && isOpen && (
        <div>
          {hijosNormales.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              onPersonaClick={onPersonaClick}
              forceOpenIds={forceOpenIds}
              highlightId={highlightId}
              isOpen={openChildId === child.id}
              onToggle={handleChildToggle}
            />
          ))}
          {gruposDept.map((grupo) => (
            <GrupoDeptAcordeon
              key={grupo.label}
              grupo={grupo}
              depth={depth + 1}
              onPersonaClick={onPersonaClick}
              forceOpenIds={forceOpenIds}
              highlightId={highlightId}
              isOpen={openGroupLabel === grupo.label}
              onToggle={handleGroupToggle}
            />
          ))}
        </div>
      )}
    </div>
  )
})
