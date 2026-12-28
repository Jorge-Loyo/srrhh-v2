import { useMemo, useState } from 'react'
import { ChevronDownIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { getApiErrorMessage } from '@/shared/lib/utils'
import { useDetalleCargosComparacion } from '../hooks/usePou'
import {
  obtenerVersionNormaPou, useAnularVersionPou, useGuardarModificacionPou, useNormaPouVigente, usePrevisualizarModificacionPou,
  type ResumenModificacion, type VersionNorma,
} from '../hooks/usePouNorma'
import { exportarAnexoExcel, exportarAnexoPdf, type VersionAnexo } from '../lib/exportarAnexoPou'
import type { FilaAnexo } from '../lib/anexoPou'
import {
  EDICION_VACIA, PERFILES_ANEXO, SISTEMA_VACIO, calcularFila, categoriaDeCargo, claveFila, clavePouDePerfil,
  cuerpoModificacion, hayCambios, perfilLleva,
  type AccionEditor, type CalculoFila, type CategoriaCargo, type Edicion, type FilaNormaVigente,
} from '../lib/editorNorma'

// Zonas de la tabla, como en Triangulación POU.
const Z = {
  act:  { th: 'bg-sky-100 text-sky-900',         sub: 'bg-sky-50 text-sky-800',         td: 'bg-sky-50/60',     tot: 'bg-sky-100/70',     borde: 'border-l-2 border-l-sky-300' },
  nue:  { th: 'bg-emerald-100 text-emerald-900', sub: 'bg-emerald-50 text-emerald-800', td: 'bg-emerald-50/60', tot: 'bg-emerald-100/70', borde: 'border-l-2 border-l-emerald-300' },
  dif:  { th: 'bg-gray-100 text-gray-800',       sub: 'bg-gray-50 text-gray-700',       td: 'bg-white',         tot: 'bg-gray-100',       borde: 'border-l-2 border-l-gray-300' },
  dias: { th: 'bg-amber-100 text-amber-900',     sub: 'bg-amber-50 text-amber-800',     td: 'bg-amber-50/60',   tot: 'bg-amber-100/70',   borde: 'border-l-2 border-l-amber-300' },
}
const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']
const COLUMNAS = 1 + 5 + 6 + 1 + 7

const capitalizar = (s: string | null | undefined) => (s ? s.charAt(0).toLocaleUpperCase('es') + s.slice(1).toLocaleLowerCase('es') : '')
const nuevoId = () => (globalThis.crypto?.randomUUID?.() ?? String(Math.random()))

function badgeDif(dif: number) {
  if (dif === 0) return <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-green-100 text-green-700 font-bold">0</span>
  if (dif > 0) return <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold" title="Faltan cargos">-{dif}</span>
  return <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 font-bold" title="Sobran cargos">+{Math.abs(dif)}</span>
}

function Num({ n, onClick, cls = '' }: { n: number; onClick?: () => void; cls?: string }) {
  if (!onClick || n === 0) return <span className={n === 0 ? 'text-gray-300' : cls}>{n}</span>
  return <button type="button" onClick={onClick} className={`font-semibold hover:underline ${cls}`}>{n}</button>
}

function Cambio({ antes, despues, onClick, cls = '' }: { antes: number; despues: number; onClick?: () => void; cls?: string }) {
  const cambia = antes !== despues
  return (
    <button type="button" onClick={onClick} className={`tabular-nums hover:underline ${cambia ? 'font-bold text-emerald-800' : despues === 0 ? 'text-gray-300' : cls}`}
      title={cambia ? `Antes ${antes}` : undefined}>
      {despues}
    </button>
  )
}

function InputDot({ value, original, onChange }: { value: number; original: number; onChange: (n: number) => void }) {
  return (
    <input type="number" min={0} max={500} value={value}
      onChange={(e) => onChange(Math.max(0, Math.min(500, Number(e.target.value) || 0)))}
      className={`w-12 h-7 text-center text-xs rounded border tabular-nums ${value !== original ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900' : 'border-gray-300 bg-white'}`} />
  )
}

function CeldaDia({ n, diaria, primera, total }: { n: number; diaria: number; primera?: boolean; total?: boolean }) {
  const falta = diaria > 0 && n < diaria
  return (
    <td className={`px-1.5 py-1.5 text-center tabular-nums ${primera ? Z.dias.borde : ''} ${falta ? 'bg-red-100 text-red-700 font-bold' : `${total ? Z.dias.tot : Z.dias.td} ${n === 0 ? 'text-gray-300' : 'text-gray-700'}`}`}>{n}</td>
  )
}

// ── Modal: cargos de una fila y sus acciones ─────────────────────────────────
type FiltroCargos = 'todos' | CategoriaCargo

function ModalCargosFila({ fila, filtroInicial, edicion, setEdicion, todasLasFilas, onClose }: {
  fila: FilaNormaVigente
  filtroInicial: FiltroCargos
  edicion: Edicion
  setEdicion: (fn: (e: Edicion) => Edicion) => void
  todasLasFilas: FilaNormaVigente[]
  onClose: () => void
}) {
  const [filtro, setFiltro] = useState<FiltroCargos>(filtroInicial)
  const { data = [], isLoading } = useDetalleCargosComparacion({ sigla: fila.sigla, perfil: fila.perfilPou, especialidad: fila.especialidadPou })
  const calc = calcularFila(fila, edicion)
  const visibles = data.filter((c) => filtro === 'todos' || categoriaDeCargo(c) === filtro)
  const accionDe = (codigo: string) => edicion.acciones.find((a) => a.tipo !== 'alta' && a.codigoCargo === codigo)
  const alta = edicion.acciones.find((a): a is Extract<AccionEditor, { tipo: 'alta' }> => a.tipo === 'alta' && a.destino === fila.clave)
  const entrantes = edicion.acciones.filter((a): a is Extract<AccionEditor, { tipo: 'transferencia' }> => a.tipo === 'transferencia' && a.destino === fila.clave)
  const destinos = todasLasFilas.filter((f) => f.clave !== fila.clave)
  const etiquetaFila = (f: FilaNormaVigente) => `${f.sigla} · ${f.perfil}${f.especialidad ? ` ${capitalizar(f.especialidad)}` : ''}`

  function setAccion(codigo: string, categoria: CategoriaCargo, tipo: '' | 'baja' | 'pasaje_pof' | 'transferencia', destino?: string) {
    setEdicion((e) => {
      const resto = e.acciones.filter((a) => a.tipo === 'alta' || a.codigoCargo !== codigo)
      if (!tipo) return { ...e, acciones: resto }
      if (tipo === 'transferencia') {
        const d = destino ?? destinos.find((f) => f.sigla === fila.sigla)?.clave ?? destinos[0]?.clave
        if (!d) return e
        return { ...e, acciones: [...resto, { id: nuevoId(), tipo, codigoCargo: codigo, origen: fila.clave, destino: d, categoria }] }
      }
      return { ...e, acciones: [...resto, { id: nuevoId(), tipo, codigoCargo: codigo, origen: fila.clave, categoria }] }
    })
  }

  function setAltas(n: number) {
    setEdicion((e) => {
      const resto = e.acciones.filter((a) => !(a.tipo === 'alta' && a.destino === fila.clave))
      return { ...e, acciones: n > 0 ? [...resto, { id: alta?.id ?? nuevoId(), tipo: 'alta', destino: fila.clave, cantidad: n }] : resto }
    })
  }

  const th = 'px-3 py-2 text-left font-semibold text-gray-600 border-b'
  const TAB = (id: FiltroCargos, label: string, n: number) => (
    <button key={id} type="button" onClick={() => setFiltro(id)}
      className={`px-2.5 py-1 text-xs font-semibold rounded border ${filtro === id ? 'bg-secondary text-white border-secondary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
      {label} ({n})
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <div className="flex items-center flex-wrap gap-x-2">
            <span className="font-bold font-mono text-gray-900">{fila.sigla}</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm text-gray-600">{fila.perfil}</span>
            <span className="text-sm font-medium text-gray-800">{capitalizar(fila.especialidad)}</span>
            <span className="ml-2 text-xs px-2 py-0.5 rounded bg-sky-100 text-sky-800">Norma {calc.cargosNormaAntes} → {calc.cargosNormaDespues}</span>
            <span className="text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Cargos {calc.activosAntes + calc.vacantesAntes} → {calc.activos + calc.vacantes}</span>
            {badgeDif(calc.diferencia)}
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600"><XMarkIcon className="w-5 h-5" /></button>
        </div>
        <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center gap-3">
          <div className="flex gap-1.5">
            {TAB('todos', 'Todos', data.length)}
            {TAB('activo', 'Activos', data.filter((c) => categoriaDeCargo(c) === 'activo').length)}
            {TAB('vacante', 'Vacantes', data.filter((c) => categoriaDeCargo(c) === 'vacante').length)}
            {TAB('retenido', 'Retenidos', data.filter((c) => categoriaDeCargo(c) === 'retenido').length)}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <label className="text-xs font-semibold text-gray-600">Cargos nuevos a crear</label>
            <input type="number" min={0} max={200} value={alta?.cantidad ?? 0}
              onChange={(e) => setAltas(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
              className="w-16 h-8 text-center text-sm rounded border border-gray-300" />
            {calc.diferencia > 0 && (
              <button type="button" onClick={() => setAltas((alta?.cantidad ?? 0) + calc.diferencia)}
                className="text-xs px-2.5 py-1.5 rounded border border-secondary text-secondary hover:bg-secondary/10 font-medium">
                Crear los {calc.diferencia} que faltan
              </button>
            )}
          </div>
        </div>
        {entrantes.length > 0 && (
          <div className="px-4 py-2 border-b border-gray-100 bg-emerald-50/60 text-xs text-emerald-900">
            Entran por transferencia: {entrantes.map((a) => <span key={a.id} className="font-mono ml-1">{a.codigoCargo}</span>)}
          </div>
        )}
        <div className="overflow-auto flex-1">
          {isLoading ? <p className="text-center py-8 text-gray-400">Cargando...</p>
            : visibles.length === 0 ? <p className="text-center py-8 text-gray-400">Sin cargos</p>
            : (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className={th}>Código</th>
                    <th className={th}>Situación</th>
                    <th className={th}>Ocupante</th>
                    <th className={`${th} bg-amber-50`}>Día</th>
                    <th className={th}>Acción</th>
                    <th className={th}>Destino</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((c) => {
                    const cat = categoriaDeCargo(c)
                    const a = accionDe(c.codigo)
                    return (
                      <tr key={c.codigo} className={`border-b border-gray-100 ${a ? 'bg-amber-50/60' : 'hover:bg-gray-50'}`}>
                        <td className="px-3 py-1.5 font-mono text-gray-700">{c.codigo}</td>
                        <td className="px-3 py-1.5">
                          <span className={`px-1.5 py-0.5 rounded font-semibold ${cat === 'activo' ? 'bg-blue-100 text-blue-700' : cat === 'retenido' ? 'bg-amber-100 text-amber-800' : 'bg-orange-100 text-orange-700'}`}>
                            {cat === 'activo' ? 'Activo' : cat === 'retenido' ? 'Retenido' : c.subEstado === 'concurso' ? 'En concurso' : c.estado === 'validacion_vacante' ? 'En validación' : 'Vacante'}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-gray-800">{c.ocupanteNombre ?? <span className="text-gray-300">—</span>}</td>
                        <td className="px-3 py-1.5 bg-amber-50/40">{c.dia ? capitalizar(c.dia) : <span className="text-gray-300">—</span>}</td>
                        <td className="px-3 py-1.5">
                          <select value={a?.tipo ?? ''} onChange={(e) => setAccion(c.codigo, cat, e.target.value as '' | 'baja' | 'pasaje_pof' | 'transferencia')}
                            className="h-7 text-xs rounded border border-gray-300 px-1">
                            <option value="">Sin cambios</option>
                            <option value="baja">Dar de baja (No vigente)</option>
                            <option value="transferencia">Transferir</option>
                            <option value="pasaje_pof">Pasar a POF</option>
                          </select>
                        </td>
                        <td className="px-3 py-1.5">
                          {a?.tipo === 'transferencia' ? (
                            <select value={a.destino} onChange={(e) => setAccion(c.codigo, cat, 'transferencia', e.target.value)}
                              className="h-7 text-xs rounded border border-gray-300 px-1 max-w-[22rem]">
                              {destinos.map((f) => <option key={f.clave} value={f.clave}>{etiquetaFila(f)}</option>)}
                            </select>
                          ) : a?.tipo === 'pasaje_pof' ? (
                            <span className="text-gray-500">{cat === 'activo' ? 'Pasa a POF con la persona' : 'Pasa a POF y va a concurso'}</span>
                          ) : a?.tipo === 'baja' ? <span className="text-danger">Queda No vigente</span> : <span className="text-gray-300">—</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
        </div>
        <div className="px-4 py-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
          <span>Transferir dentro de CPH-G conserva el código; si cambia de carrera o pasa a POF se crea un código nuevo.</span>
          <button type="button" onClick={onClose} className="btn-outline">Listo</button>
        </div>
      </div>
    </div>
  )
}

// ── Modal: agregar una fila a la norma de un hospital ────────────────────────
function ModalAgregarFila({ sigla, filas, onAgregar, onClose }: {
  sigla: string
  filas: FilaNormaVigente[]
  onAgregar: (f: FilaNormaVigente, diaria: number, semanal: number) => void
  onClose: () => void
}) {
  const [perfil, setPerfil] = useState<string>('Médico/a con Especialidad en')
  const [especialidad, setEspecialidad] = useState('')
  const [diaria, setDiaria] = useState(1)
  const [semanal, setSemanal] = useState(0)
  const delHospital = filas.filter((f) => f.sigla === sigla)
  const base = delHospital[0]
  const sugerencias = [...new Set(filas.filter((f) => f.perfil === perfil && f.especialidad).map((f) => f.especialidad))].sort()
  const lleva = perfilLleva(perfil)
  const esp = lleva ? especialidad.trim().toUpperCase() : perfil === 'Médico/a' ? 'PROFESIONAL GUARDIA' : ''
  const clave = clavePouDePerfil(perfil, esp)
  const k = claveFila(sigla, clave.perfilPou, clave.especialidadPou)
  const yaExiste = filas.some((f) => f.clave === k)
  const valido = !!base && (!lleva || esp.length > 1) && !yaExiste && (diaria > 0 || semanal > 0)

  function agregar() {
    if (!valido || !base) return
    onAgregar({
      clave: k, sigla, grupo: base.grupo, nombreHospital: base.nombreHospital, ordenHospital: base.ordenHospital,
      perfil, especialidad: esp, perfilPou: clave.perfilPou, especialidadPou: clave.especialidadPou,
      dotacionDiaria: 0, dotacionSemanal: 0, orden: Math.max(0, ...delHospital.map((f) => f.orden)) + 1,
      sistema: SISTEMA_VACIO, semanal: null,
    }, diaria, semanal)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <span className="font-bold text-gray-900">Agregar a la norma de {sigla}</span>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600"><XMarkIcon className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Perfil</label>
            <select value={perfil} onChange={(e) => { setPerfil(e.target.value); setEspecialidad('') }} className="h-9 input w-full">
              {PERFILES_ANEXO.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          {lleva && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Especialidad</label>
              <input list="pou-esp-sugeridas" value={especialidad} onChange={(e) => setEspecialidad(e.target.value)}
                placeholder="Como figura en el anexo, p. ej. NEONATOLOGIA" className="h-9 input w-full" />
              <datalist id="pou-esp-sugeridas">{sugerencias.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
          )}
          <div className="flex gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Dotación diaria</label>
              <input type="number" min={0} value={diaria} onChange={(e) => setDiaria(Math.max(0, Number(e.target.value) || 0))} className="h-9 input w-24" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Dotación semanal</label>
              <input type="number" min={0} value={semanal} onChange={(e) => setSemanal(Math.max(0, Number(e.target.value) || 0))} className="h-9 input w-24" />
            </div>
            <div className="self-end text-xs text-gray-500 pb-2">= {diaria * 7 + semanal} cargos</div>
          </div>
          {yaExiste && <p className="text-xs text-danger">Esa fila ya está en la norma de {sigla}: editala en la tabla.</p>}
        </div>
        <div className="px-4 py-3 border-t border-gray-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-outline">Cancelar</button>
          <button type="button" onClick={agregar} disabled={!valido} className="btn-secondary disabled:opacity-40">Agregar fila</button>
        </div>
      </div>
    </div>
  )
}

function BotonesAnexo({ etiqueta, version, filas, cls = '' }: { etiqueta: string; version: VersionAnexo; filas: () => FilaAnexo[] | Promise<FilaAnexo[]>; cls?: string }) {
  const [cargando, setCargando] = useState(false)
  async function bajar(tipo: 'xlsx' | 'pdf') {
    setCargando(true)
    try { const fs = await filas(); if (tipo === 'xlsx') exportarAnexoExcel(version, fs); else exportarAnexoPdf(version, fs) } finally { setCargando(false) }
  }
  return (
    <div className={`flex items-center gap-1.5 ${cls}`}>
      <span className="text-xs text-gray-600">{etiqueta}</span>
      <button type="button" disabled={cargando} onClick={() => bajar('xlsx')} className="text-xs px-2.5 py-1 rounded border border-gray-300 bg-white hover:bg-gray-50 font-semibold disabled:opacity-40">Excel</button>
      <button type="button" disabled={cargando} onClick={() => bajar('pdf')} className="text-xs px-2.5 py-1 rounded border border-gray-300 bg-white hover:bg-gray-50 font-semibold disabled:opacity-40">PDF</button>
    </div>
  )
}

// ── Modal: resumen antes de guardar y resultado ──────────────────────────────
function ModalResumen({ resumen, guardada, guardando, error, onConfirmar, onClose }: {
  resumen: ResumenModificacion
  guardada: VersionNorma | null
  guardando: boolean
  error: string | null
  onConfirmar: () => void
  onClose: () => void
}) {
  const Tarjeta = ({ n, label, cls }: { n: number; label: string; cls: string }) => (
    <div className={`rounded-lg border px-3 py-2 ${cls}`}>
      <p className="text-xl font-bold tabular-nums">{n}</p>
      <p className="text-[11px] uppercase tracking-wide">{label}</p>
    </div>
  )
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200">
          <p className="font-bold text-gray-900">{guardada ? `Versión ${guardada.numero} guardada: en proceso de autorización` : 'Resumen de la modificación de la norma POU'}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {guardada
              ? 'Los cargos no se tocaron todavía: se crean, pasan a No vigente, se transfieren y pasan a POF al cargar la resolución en Cargos Históricos.'
              : 'Revisá los números. Al guardar, la norma queda en proceso de autorización hasta que se cargue la resolución.'}
          </p>
        </div>
        <div className="p-4 space-y-4 overflow-auto">
          <div className="grid grid-cols-4 gap-2">
            <Tarjeta n={resumen.cargosCreados} label="Cargos a crear" cls="border-emerald-200 bg-emerald-50 text-emerald-900" />
            <Tarjeta n={resumen.cargosNoVigentes} label="A No vigente" cls="border-red-200 bg-red-50 text-red-900" />
            <Tarjeta n={resumen.transferencias} label="Transferencias" cls="border-sky-200 bg-sky-50 text-sky-900" />
            <Tarjeta n={resumen.pasajesPof} label="Pasan a POF" cls="border-indigo-200 bg-indigo-50 text-indigo-900" />
          </div>
          <p className="text-xs text-gray-600">
            Filas de la norma: {resumen.filasModificadas} modificadas · {resumen.filasNuevas} nuevas · {resumen.filasEliminadas} eliminadas.
          </p>
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-50">
              <tr className="text-gray-600">
                <th className="px-2 py-1.5 text-left border-b">Hospital · fila</th>
                <th className="px-2 py-1.5 text-center border-b">Norma</th>
                <th className="px-2 py-1.5 text-center border-b">Cargos</th>
                <th className="px-2 py-1.5 text-center border-b">Dif.</th>
              </tr>
            </thead>
            <tbody>
              {resumen.filas.map((f) => (
                <tr key={f.clave} className="border-b border-gray-100">
                  <td className="px-2 py-1.5"><span className="font-mono font-semibold">{f.sigla}</span> · {capitalizar(f.perfilPou)} · {capitalizar(f.especialidadPou)}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{f.cargosNormaAntes} → <strong>{f.cargosNormaDespues}</strong></td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{f.sistemaAntes} → <strong>{f.sistemaDespues}</strong></td>
                  <td className="px-2 py-1.5 text-center">{badgeDif(f.diferencia)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {resumen.filas.some((f) => f.diferencia !== 0) && !guardada && (
            <p className="text-xs text-amber-700">Hay filas donde los cargos no igualan la norma nueva. Se puede guardar igual; la diferencia queda a la vista en Triangulación.</p>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
        <div className="px-4 py-3 border-t border-gray-100 flex justify-end gap-2">
          {guardada ? (
            <>
              <BotonesAnexo etiqueta={`Anexo I de la versión ${guardada.numero}:`} version={guardada} cls="mr-auto"
                filas={async () => (await obtenerVersionNormaPou(guardada.id)).filas} />
              <button type="button" onClick={onClose} className="btn-secondary">Cerrar</button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} className="btn-outline" disabled={guardando}>Volver a editar</button>
              <button type="button" onClick={onConfirmar} disabled={guardando} className="btn-primary disabled:opacity-40">
                {guardando ? 'Guardando...' : 'Guardar modificación'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Bloque de un hospital ────────────────────────────────────────────────────
function BloqueHospital({ sigla, filas, edicion, onDotacion, onAbrir, onAgregarFila }: {
  sigla: string
  filas: FilaNormaVigente[]
  edicion: Edicion
  onDotacion: (f: FilaNormaVigente, diaria: number, semanal: number) => void
  onAbrir: (f: FilaNormaVigente, filtro: FiltroCargos) => void
  onAgregarFila: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const calcs = filas.map((f) => [f, calcularFila(f, edicion)] as const)
  const t = calcs.reduce((a, [f, c]) => ({
    dA: a.dA + f.dotacionDiaria, sA: a.sA + f.dotacionSemanal, actA: a.actA + c.activosAntes, vacA: a.vacA + c.vacantesAntes, retA: a.retA + c.retenidosAntes,
    d: a.d + c.diaria, s: a.s + c.semanal, act: a.act + c.activos, vac: a.vac + c.vacantes, ret: a.ret + c.retenidos,
    dif: a.dif + c.diferencia, cambios: a.cambios + (c.editada || c.altas || c.salen || c.entran ? 1 : 0),
    dias: a.dias.map((n, i) => n + (f.sistema.ocupadosPorDia[i] ?? 0)),
  }), { dA: 0, sA: 0, actA: 0, vacA: 0, retA: 0, d: 0, s: 0, act: 0, vac: 0, ret: 0, dif: 0, cambios: 0, dias: [0, 0, 0, 0, 0, 0, 0] })
  const td = 'px-2 py-1.5 text-center tabular-nums'
  const nombre = filas[0]?.nombreHospital ?? sigla

  return (
    <>
      <tr aria-hidden><td colSpan={COLUMNAS} className="h-2 bg-white" /></tr>
      <tr className="cursor-pointer select-none bg-slate-700 hover:bg-slate-800 text-white" onClick={() => setAbierto((v) => !v)}>
        <td className="px-3 py-2" colSpan={COLUMNAS}>
          <div className="flex items-center gap-2 flex-wrap">
            {abierto ? <ChevronDownIcon className="w-4 h-4" /> : <ChevronRightIcon className="w-4 h-4" />}
            <span className="font-mono text-sm font-bold">{sigla}</span>
            <span className="text-sm text-slate-200">{nombre}</span>
            <span className="ml-2 text-xs px-2 py-0.5 rounded bg-sky-200 text-sky-900">Norma {t.dA * 7 + t.sA}{t.d * 7 + t.s !== t.dA * 7 + t.sA ? ` → ${t.d * 7 + t.s}` : ''}</span>
            {t.cambios > 0 && <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-300 text-emerald-950">{t.cambios} fila{t.cambios !== 1 ? 's' : ''} con cambios</span>}
            <span className={`text-xs font-semibold px-2 py-0.5 rounded ${t.dif === 0 ? 'bg-green-200 text-green-900' : t.dif > 0 ? 'bg-red-200 text-red-900' : 'bg-orange-200 text-orange-900'}`}>
              {t.dif === 0 ? 'OK' : t.dif > 0 ? `Faltan ${t.dif} cargos` : `Sobran ${Math.abs(t.dif)} cargos`}
            </span>
            {abierto && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onAgregarFila() }}
                className="ml-auto text-xs px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 font-semibold">+ Agregar puesto o especialidad</button>
            )}
          </div>
        </td>
      </tr>
      {abierto && calcs.map(([f, c]) => (
        <FilaEditor key={f.clave} f={f} c={c} onDotacion={onDotacion} onAbrir={onAbrir} />
      ))}
      {abierto && (
        <tr className="border-b border-gray-200 text-xs font-semibold">
          <td className="px-3 py-1.5 bg-gray-50 text-gray-700">Total {sigla}</td>
          <td className={`${td} ${Z.act.tot} ${Z.act.borde}`}>{t.dA}</td>
          <td className={`${td} ${Z.act.tot}`}>{t.sA}</td>
          <td className={`${td} ${Z.act.tot}`}>{t.actA}</td>
          <td className={`${td} ${Z.act.tot}`}>{t.vacA}</td>
          <td className={`${td} ${Z.act.tot}`}>{t.retA}</td>
          <td className={`${td} ${Z.nue.tot} ${Z.nue.borde}`}>{t.d}</td>
          <td className={`${td} ${Z.nue.tot}`}>{t.s}</td>
          <td className={`${td} ${Z.nue.tot}`}>{t.act}</td>
          <td className={`${td} ${Z.nue.tot}`}>{t.vac}</td>
          <td className={`${td} ${Z.nue.tot}`}>{t.ret}</td>
          <td className={`${td} ${Z.nue.tot}`} />
          <td className={`${td} ${Z.dif.tot} ${Z.dif.borde}`}>{badgeDif(t.dif)}</td>
          {t.dias.map((n, i) => <CeldaDia key={i} n={n} diaria={t.d} primera={i === 0} total />)}
        </tr>
      )}
    </>
  )
}

function FilaEditor({ f, c, onDotacion, onAbrir }: {
  f: FilaNormaVigente
  c: CalculoFila
  onDotacion: (f: FilaNormaVigente, diaria: number, semanal: number) => void
  onAbrir: (f: FilaNormaVigente, filtro: FiltroCargos) => void
}) {
  const td = 'px-2 py-1.5 text-center tabular-nums'
  const conCambios = c.editada || c.altas > 0 || c.salen > 0 || c.entran > 0
  const borde = c.diferencia === 0 ? 'border-l-green-400' : c.diferencia > 0 ? 'border-l-red-400' : 'border-l-orange-400'
  const noEncaja = f.semanal && (f.semanal.diaria !== f.dotacionDiaria || f.semanal.semanal !== f.dotacionSemanal)
  return (
    <tr className={`border-b border-gray-100 text-xs ${conCambios ? 'bg-emerald-50/40' : ''}`}>
      <td className={`pl-6 pr-3 py-1.5 text-gray-800 bg-white border-l-4 ${borde}`}>
        <span className="text-gray-500">{f.perfil}</span>{f.especialidad && f.perfil !== 'Médico/a' ? <> · {capitalizar(f.especialidad)}</> : null}
        {f.dotacionDiaria === 0 && f.dotacionSemanal === 0 && <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">Nueva</span>}
        {noEncaja && (
          <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-700"
            title={`La norma semanal (Hacienda) declara ${f.semanal!.diaria} diaria y ${f.semanal!.semanal} semanal`}>Semanal distinta</span>
        )}
      </td>
      {/* Norma actual */}
      <td className={`${td} ${Z.act.td} ${Z.act.borde} text-sky-900`}>{f.dotacionDiaria}</td>
      <td className={`${td} ${Z.act.td} text-sky-900`}>{f.dotacionSemanal}</td>
      <td className={`${td} ${Z.act.td}`}><Num n={c.activosAntes} onClick={() => onAbrir(f, 'activo')} cls="text-blue-700" /></td>
      <td className={`${td} ${Z.act.td}`}><Num n={c.vacantesAntes} onClick={() => onAbrir(f, 'vacante')} cls="text-orange-700" /></td>
      <td className={`${td} ${Z.act.td}`}><Num n={c.retenidosAntes} onClick={() => onAbrir(f, 'retenido')} cls="text-amber-800" /></td>
      {/* Norma nueva */}
      <td className={`${td} ${Z.nue.td} ${Z.nue.borde}`}><InputDot value={c.diaria} original={f.dotacionDiaria} onChange={(n) => onDotacion(f, n, c.semanal)} /></td>
      <td className={`${td} ${Z.nue.td}`}><InputDot value={c.semanal} original={f.dotacionSemanal} onChange={(n) => onDotacion(f, c.diaria, n)} /></td>
      <td className={`${td} ${Z.nue.td}`}><Cambio antes={c.activosAntes} despues={c.activos} onClick={() => onAbrir(f, 'activo')} cls="text-blue-700" /></td>
      <td className={`${td} ${Z.nue.td}`}><Cambio antes={c.vacantesAntes} despues={c.vacantes} onClick={() => onAbrir(f, 'vacante')} cls="text-orange-700" /></td>
      <td className={`${td} ${Z.nue.td}`}><Cambio antes={c.retenidosAntes} despues={c.retenidos} onClick={() => onAbrir(f, 'retenido')} cls="text-amber-800" /></td>
      <td className={`${td} ${Z.nue.td}`}>
        <button type="button" onClick={() => onAbrir(f, 'todos')}
          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${c.altas || c.salen || c.entran ? 'border-emerald-500 bg-emerald-100 text-emerald-900' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
          title="Elegir los cargos a dar de baja, transferir o pasar a POF, y los cargos nuevos a crear">
          {c.altas || c.salen || c.entran ? `${c.altas ? `+${c.altas}` : ''}${c.entran ? ` ↘${c.entran}` : ''}${c.salen ? ` −${c.salen}` : ''}`.trim() : 'Cargos…'}
        </button>
      </td>
      <td className={`${td} ${Z.dif.td} ${Z.dif.borde}`} title={c.diferenciaAntes !== c.diferencia ? `Antes ${c.diferenciaAntes}` : undefined}>{badgeDif(c.diferencia)}</td>
      {f.sistema.ocupadosPorDia.map((n, i) => <CeldaDia key={i} n={n} diaria={c.diaria} primera={i === 0} />)}
    </tr>
  )
}

// ── Vista principal ──────────────────────────────────────────────────────────
/** Modificación de la norma POU: se edita la versión vigente y se guarda como versión en proceso de autorización. */
export function EditorNormaPou({ onCerrar }: { onCerrar: () => void }) {
  const { data, isLoading, error } = useNormaPouVigente()
  const [edicion, setEdicion] = useState<Edicion>(EDICION_VACIA)
  const [expediente, setExpediente] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [siglasFiltro, setSiglasFiltro] = useState<string[]>([])
  const [soloCambios, setSoloCambios] = useState(false)
  const [modalCargos, setModalCargos] = useState<{ clave: string; filtro: FiltroCargos } | null>(null)
  const [agregarEn, setAgregarEn] = useState<string | null>(null)
  const [resumen, setResumen] = useState<ResumenModificacion | null>(null)
  const [guardada, setGuardada] = useState<VersionNorma | null>(null)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)
  const previsualizar = usePrevisualizarModificacionPou()
  const guardar = useGuardarModificacionPou()
  const anular = useAnularVersionPou()

  const filas = useMemo(() => [...(data?.filas ?? []), ...edicion.filasNuevas], [data, edicion.filasNuevas])
  const siglas = useMemo(() => [...new Set(filas.map((f) => f.sigla))], [filas])
  const porSigla = useMemo(() => {
    const m = new Map<string, FilaNormaVigente[]>()
    for (const f of filas) m.set(f.sigla, [...(m.get(f.sigla) ?? []), f])
    return [...m.entries()]
      .map(([s, fs]) => [s, fs.sort((a, b) => a.orden - b.orden)] as const)
      .sort(([, a], [, b]) => a[0]!.ordenHospital - b[0]!.ordenHospital)
  }, [filas])
  const visibles = porSigla
    .filter(([s]) => siglasFiltro.length === 0 || siglasFiltro.includes(s))
    .map(([s, fs]) => [s, soloCambios ? fs.filter((f) => { const c = calcularFila(f, edicion); return c.editada || c.altas || c.salen || c.entran }) : fs] as const)
    .filter(([, fs]) => fs.length > 0)

  const cambios = data ? hayCambios(edicion, data.filas) : false
  const totales = useMemo(() => filas.reduce((a, f) => {
    const c = calcularFila(f, edicion)
    return { antes: a.antes + c.cargosNormaAntes, despues: a.despues + c.cargosNormaDespues, dif: a.dif + c.diferencia }
  }, { antes: 0, despues: 0, dif: 0 }), [filas, edicion])
  const resumenAcciones = {
    altas: edicion.acciones.reduce((s, a) => s + (a.tipo === 'alta' ? a.cantidad : 0), 0),
    bajas: edicion.acciones.filter((a) => a.tipo === 'baja').length,
    transf: edicion.acciones.filter((a) => a.tipo === 'transferencia').length,
    pof: edicion.acciones.filter((a) => a.tipo === 'pasaje_pof').length,
  }

  function setDotacion(f: FilaNormaVigente, diaria: number, semanal: number) {
    setEdicion((e) => {
      const dotacion = { ...e.dotacion }
      if (diaria === f.dotacionDiaria && semanal === f.dotacionSemanal && !e.filasNuevas.includes(f)) delete dotacion[f.clave]
      else dotacion[f.clave] = { diaria, semanal }
      return { ...e, dotacion }
    })
  }

  async function revisar() {
    if (!data) return
    setErrorGuardar(null)
    try {
      setResumen(await previsualizar.mutateAsync(cuerpoModificacion(data.filas, edicion, expediente, observaciones)))
    } catch (e) { setErrorGuardar(getApiErrorMessage(e)) }
  }

  async function confirmar() {
    if (!data) return
    setErrorGuardar(null)
    try {
      const r = await guardar.mutateAsync(cuerpoModificacion(data.filas, edicion, expediente, observaciones))
      setGuardada(r.version); setResumen(r.resumen)
    } catch (e) { setErrorGuardar(getApiErrorMessage(e)) }
  }

  function cerrarResumen() {
    setResumen(null)
    if (guardada) { setGuardada(null); setEdicion(EDICION_VACIA); setExpediente(''); setObservaciones(''); onCerrar() }
  }

  if (isLoading) return <p className="text-sm text-gray-400 py-6">Cargando la norma POU vigente...</p>
  if (error || !data) return <p className="text-sm text-danger py-6">{error ? getApiErrorMessage(error) : 'No hay norma POU vigente'}</p>

  const filaModal = modalCargos ? filas.find((f) => f.clave === modalCargos.clave) : null
  const thSub = 'px-2 py-1.5 text-center text-[11px] font-semibold border-b border-gray-200'

  return (
    <div className="space-y-3">
      {/* Norma vigente y modificación en proceso */}
      <div className="rounded-lg border border-secondary/30 bg-secondary/5 p-4 flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-[18rem]">
          <p className="text-sm font-bold text-gray-900">Modificación de la norma POU</p>
          <p className="text-xs text-gray-600 mt-0.5">
            Norma vigente: <strong>{data.version.resolucion}</strong> (Anexo I {data.version.anexoIf}) · versión {data.version.numero}.
            Editá la dotación diaria y semanal y elegí los cargos de cada fila. Al guardar queda en proceso de autorización hasta cargar la resolución.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <BotonesAnexo etiqueta="Anexo I vigente:" version={data.version} filas={() => data.filas} />
          {cambios && (
            <BotonesAnexo etiqueta="Anexo con los cambios (borrador):" version={{ numero: data.version.numero + 1, anexoIf: null, resolucion: 'borrador' }}
              filas={() => filas.map((f) => { const c = calcularFila(f, edicion); return { ...f, dotacionDiaria: c.diaria, dotacionSemanal: c.semanal } })} />
          )}
          <button type="button" onClick={onCerrar} className="btn-outline text-xs">Cerrar</button>
        </div>
      </div>
      {data.enProceso && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center gap-3 text-sm text-amber-900">
          <span>Ya hay una modificación en proceso de autorización: <strong>versión {data.enProceso.numero}</strong> ({data.enProceso.expediente ?? 'sin expediente'}).
            Para guardar otra, primero cargá su resolución en Cargos Históricos o anulala.</span>
          <button type="button" disabled={anular.isPending}
            onClick={() => { if (confirm(`¿Anular la versión ${data.enProceso!.numero}? No se aplicó ningún cambio de cargos.`)) anular.mutate(data.enProceso!.id) }}
            className="ml-auto text-xs px-3 py-1.5 rounded border border-amber-400 hover:bg-amber-100 font-semibold">Anular versión {data.enProceso.numero}</button>
        </div>
      )}

      {/* Expediente y guardar */}
      <div className="rounded-lg border border-gray-200 bg-white p-3 flex flex-wrap items-end gap-3">
        <div className="w-80">
          <label className="block text-xs font-semibold text-gray-500 mb-1">Expediente <span className="text-danger">*</span></label>
          <input value={expediente} onChange={(e) => setExpediente(e.target.value)} placeholder="EX-2027-XXXXXXXX-GCABA-DGAYDRH" className="h-9 input w-full" />
        </div>
        <div className="flex-1 min-w-[14rem]">
          <label className="block text-xs font-semibold text-gray-500 mb-1">Observaciones</label>
          <input value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className="h-9 input w-full" />
        </div>
        <div className="text-xs text-gray-600 tabular-nums">
          Norma <strong>{totales.antes}</strong>{totales.despues !== totales.antes && <> → <strong className="text-emerald-800">{totales.despues}</strong></>} cargos
          {' · '}+{resumenAcciones.altas} a crear · {resumenAcciones.bajas} a No vigente · {resumenAcciones.transf} transferencias · {resumenAcciones.pof} a POF
        </div>
        {cambios && (
          <button type="button" onClick={() => { if (confirm('¿Descartar todos los cambios?')) setEdicion(EDICION_VACIA) }} className="btn-outline text-xs">Descartar cambios</button>
        )}
        <button type="button" onClick={revisar}
          disabled={!cambios || expediente.trim().length < 3 || !!data.enProceso || previsualizar.isPending}
          className="btn-primary disabled:opacity-40">{previsualizar.isPending ? 'Calculando...' : 'Revisar y guardar'}</button>
      </div>
      {errorGuardar && !resumen && <p className="text-sm text-danger">{errorGuardar}</p>}

      {/* Filtros */}
      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="text-xs text-gray-500 mr-1">Hospitales:</span>
        <button type="button" onClick={() => setSiglasFiltro([])}
          className={`px-2.5 py-1 text-xs font-semibold rounded border ${siglasFiltro.length === 0 ? 'bg-primary border-primary text-black' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
          Todos ({siglas.length})
        </button>
        {siglas.map((s) => (
          <button key={s} type="button" onClick={() => setSiglasFiltro((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]))}
            className={`px-2.5 py-1 text-xs font-semibold rounded border ${siglasFiltro.includes(s) ? 'bg-primary border-primary text-black' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
            {s}
          </button>
        ))}
        <label className="ml-3 flex items-center gap-1.5 text-xs text-gray-600">
          <input type="checkbox" checked={soloCambios} onChange={(e) => setSoloCambios(e.target.checked)} /> Solo filas con cambios
        </label>
      </div>

      {/* Tabla */}
      <div className="overflow-auto max-h-[70vh] border border-gray-200 rounded-lg">
        <table className="w-full text-sm border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr>
              <th rowSpan={2} className="px-3 py-2 text-left text-xs font-semibold text-gray-700 border-b border-gray-200 bg-white min-w-[18rem]">Perfil / especialidad</th>
              <th colSpan={5} className={`px-3 py-2 text-center text-xs font-bold ${Z.act.th} ${Z.act.borde}`}>📄 Norma actual</th>
              <th colSpan={6} className={`px-3 py-2 text-center text-xs font-bold ${Z.nue.th} ${Z.nue.borde}`}>✏️ Norma nueva (cómo queda)</th>
              <th rowSpan={2} className={`px-3 py-2 text-center text-xs font-bold ${Z.dif.th} ${Z.dif.borde} border-b border-gray-200`}
                title="Norma nueva − (activos + vacantes después de las acciones)">Dif.</th>
              <th colSpan={7} className={`px-3 py-2 text-center text-xs font-bold ${Z.dias.th} ${Z.dias.borde}`}
                title="Ocupados según el día del POU del padrón. En rojo, los días con menos ocupados que la dotación diaria nueva.">📅 Ocupados por día</th>
            </tr>
            <tr>
              <th className={`${thSub} ${Z.act.sub} ${Z.act.borde}`}>Diaria</th>
              <th className={`${thSub} ${Z.act.sub}`}>Semanal</th>
              <th className={`${thSub} ${Z.act.sub}`}>Activos</th>
              <th className={`${thSub} ${Z.act.sub}`}>Vacantes</th>
              <th className={`${thSub} ${Z.act.sub}`}>Retenidos</th>
              <th className={`${thSub} ${Z.nue.sub} ${Z.nue.borde}`}>Diaria</th>
              <th className={`${thSub} ${Z.nue.sub}`}>Semanal</th>
              <th className={`${thSub} ${Z.nue.sub}`}>Activos</th>
              <th className={`${thSub} ${Z.nue.sub}`}>Vacantes</th>
              <th className={`${thSub} ${Z.nue.sub}`}>Retenidos</th>
              <th className={`${thSub} ${Z.nue.sub}`}>Cargos</th>
              {DIAS.map((d, i) => <th key={d} className={`${thSub} ${Z.dias.sub} ${i === 0 ? Z.dias.borde : ''}`}>{d}</th>)}
            </tr>
          </thead>
          <tbody>
            {visibles.map(([sigla, fs]) => (
              <BloqueHospital key={sigla} sigla={sigla} filas={fs} edicion={edicion}
                onDotacion={setDotacion}
                onAbrir={(f, filtro) => setModalCargos({ clave: f.clave, filtro })}
                onAgregarFila={() => setAgregarEn(sigla)} />
            ))}
          </tbody>
        </table>
      </div>
      {data.sinNorma.length > 0 && (
        <p className="text-xs text-purple-700">
          {data.sinNorma.reduce((s, r) => s + r.sistema.total, 0)} cargos POU del sistema están en filas que la norma no tiene ({data.sinNorma.length} filas). Se ven en Triangulación POU.
        </p>
      )}

      {filaModal && modalCargos && (
        <ModalCargosFila fila={filaModal} filtroInicial={modalCargos.filtro} edicion={edicion} setEdicion={setEdicion}
          todasLasFilas={filas} onClose={() => setModalCargos(null)} />
      )}
      {agregarEn && (
        <ModalAgregarFila sigla={agregarEn} filas={filas} onClose={() => setAgregarEn(null)}
          onAgregar={(f, diaria, semanal) => {
            setEdicion((e) => ({ ...e, filasNuevas: [...e.filasNuevas, f], dotacion: { ...e.dotacion, [f.clave]: { diaria, semanal } } }))
            setAgregarEn(null)
          }} />
      )}
      {resumen && (
        <ModalResumen resumen={resumen} guardada={guardada} guardando={guardar.isPending} error={errorGuardar}
          onConfirmar={confirmar} onClose={cerrarResumen} />
      )}
    </div>
  )
}
