import { useMemo, useState } from 'react'
import { ChevronDownIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useComparacionPou, useHospitalesPou, useDetalleCargosComparacion, type ComparacionPouRow } from '../hooks/usePou'
import { useHospitales } from '@/shared/hooks/useCatalogos'
import { useVersionesNormaPou } from '../hooks/usePouNorma'

// Orden canónico de perfiles POU (valores normalizados en BD)
const ORDEN_PERFIL = [
  'especialista en la guardia medico',
  'profesional de la guardia medico',
  'jefe de seccion',
  'jefe de unidad',
  'profesional de la salud',
  'tecnico/a de la salud',
]

// Etiquetas legibles para la UI
const LABEL_PERFIL: Record<string, string> = {
  'especialista en la guardia medico': 'Especialista en la guardia médico',
  'profesional de la guardia medico':  'Profesional de la guardia médico',
  'jefe de seccion':                   'Jefe de sección',
  'jefe de unidad':                    'Jefe de unidad',
  'profesional de la salud':           'Profesional de la salud',
  'tecnico/a de la salud':             'Técnico/a de la salud',
}

// Días del POU (lunes a domingo), como vienen ordenados en ocupadosPorDia.
const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']
const DIAS_LARGO = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

/** Primera letra en mayúscula ("terapia intensiva" → "Terapia intensiva"). */
function capitalizar(s: string | null | undefined): string {
  if (!s) return ''
  return s.charAt(0).toLocaleUpperCase('es') + s.slice(1)
}
const etiquetaPerfil = (p: string) => LABEL_PERFIL[p] ?? capitalizar(p)

// Zonas de la tabla: cada una con su color, para leerla de un vistazo.
const Z = {
  doc:  { th: 'bg-sky-100 text-sky-900',         sub: 'bg-sky-50 text-sky-800',         td: 'bg-sky-50/60',     tdTot: 'bg-sky-100/70',     borde: 'border-l-2 border-l-sky-300' },
  sis:  { th: 'bg-emerald-100 text-emerald-900', sub: 'bg-emerald-50 text-emerald-800', td: 'bg-emerald-50/60', tdTot: 'bg-emerald-100/70', borde: 'border-l-2 border-l-emerald-300' },
  ret:  { th: 'bg-orange-100 text-orange-900',   sub: 'bg-orange-50 text-orange-800',   td: 'bg-orange-50/60',  tdTot: 'bg-orange-100/70',  borde: 'border-l-2 border-l-orange-300' },
  dif:  { th: 'bg-gray-100 text-gray-800',       sub: 'bg-gray-50 text-gray-700',       td: 'bg-white',         tdTot: 'bg-gray-100',       borde: 'border-l-2 border-l-gray-300' },
  sem:  { th: 'bg-slate-100 text-slate-700',     sub: 'bg-slate-50 text-slate-600',     td: 'bg-slate-50/60',   tdTot: 'bg-slate-100/70',   borde: 'border-l-2 border-l-slate-300' },
  dias: { th: 'bg-amber-100 text-amber-900',     sub: 'bg-amber-50 text-amber-800',     td: 'bg-amber-50/60',   tdTot: 'bg-amber-100/70',   borde: 'border-l-2 border-l-amber-300' },
}
const COLUMNAS = 22 // 1 + norma 3 + semanal 3 + sistema 5 + dif 1 + retenidos 1 + días 8

// La norma semanal (Hacienda) no coincide con la norma vigente en diaria o semanal.
const semanalDistinta = (r: ComparacionPouRow) =>
  r.enNorma && r.semanalDiaria != null && (r.semanalDiaria !== (r.pouDiaria ?? 0) || (r.semanalSemanal ?? 0) !== (r.pouSemanal ?? 0))

// Ocupados de un día contra la dotación diaria de la norma: rojo si faltan.
function CeldaDia({ n, diaria, total, primera }: { n: number; diaria: number | null; total?: boolean; primera?: boolean }) {
  const falta = diaria != null && diaria > 0 && n < diaria
  const base = total ? Z.dias.tdTot : Z.dias.td
  return (
    <td className={`px-1.5 py-2 text-center tabular-nums ${primera ? Z.dias.borde : ''} ${falta ? 'bg-red-100 text-red-700 font-bold' : `${base} ${n === 0 ? 'text-gray-300' : 'text-gray-700'}`}`}>
      {n}
    </td>
  )
}

function badgeDif(dif: number) {
  if (dif === 0) return <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-green-100 text-green-700 font-bold">0</span>
  if (dif > 0)   return <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold">-{dif}</span>   // faltan cargos
  return           <span className="inline-block min-w-[2rem] px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 font-bold">+{Math.abs(dif)}</span> // exceso
}

const LABEL_ESTADO: Record<string, string> = { vigente: 'Vigente', validacion_vacante: 'En validación' }
const LABEL_SUB: Record<string, string> = { retenido: 'Retenido', ocupado: 'Ocupado', vacante: 'Vacante', concurso: 'En concurso' }

// ── Modal detalle de cargos ──────────────────────────────────────────────────
function ModalDetalleCargos({
  sigla, perfil, especialidad, columna, onClose,
}: {
  sigla: string; perfil: string; especialidad: string
  columna: string; onClose: () => void
}) {
  const { data = [], isLoading } = useDetalleCargosComparacion({ sigla, perfil, especialidad })

  const filtrados = useMemo(() => {
    if (columna === 'sistemaTotal')    return data.filter((c) => c.subEstado !== 'retenido')
    if (columna === 'sistemaOcupado')  return data.filter((c) => c.subEstado === 'ocupado')
    if (columna === 'sistemaRetenido') return data.filter((c) => c.subEstado === 'retenido')
    if (columna === 'sistemaVacante')  return data.filter((c) => c.subEstado === 'vacante' && c.estado === 'vigente')
    if (columna === 'sistemaConcurso') return data.filter((c) => c.subEstado === 'concurso')
    if (columna === 'sistemaValidacion') return data.filter((c) => c.estado === 'validacion_vacante')
    return data
  }, [data, columna])

  const LABEL_COL: Record<string, string> = {
    sistemaTotal: 'Total sistema', sistemaOcupado: 'Ocupados activos', sistemaRetenido: 'Retenidos',
    sistemaVacante: 'Vacantes', sistemaConcurso: 'En concurso', sistemaValidacion: 'En validación',
  }

  const th = 'px-3 py-2 text-left font-semibold text-gray-600 border-b'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-5xl max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <div className="flex items-center flex-wrap gap-x-2">
            <span className="font-bold font-mono text-gray-900">{sigla}</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm text-gray-600">{etiquetaPerfil(perfil)}</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm font-medium text-gray-800">{capitalizar(especialidad)}</span>
            <span className="ml-1 text-xs font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">{LABEL_COL[columna]}</span>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-auto flex-1">
          {isLoading ? (
            <p className="text-center py-8 text-gray-400">Cargando...</p>
          ) : filtrados.length === 0 ? (
            <p className="text-center py-8 text-gray-400">Sin cargos</p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className={th}>Código</th>
                  <th className={th}>Estado</th>
                  <th className={th}>Situación</th>
                  <th className={`${th} bg-amber-50`}>Día</th>
                  <th className={`${th} bg-amber-50`}>Escritorio</th>
                  <th className={th}>Ocupante</th>
                  <th className={th}>CUIL</th>
                  <th className={th}>ID SIAL</th>
                  <th className={th}>En POU desde</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((c) => (
                  <tr key={c.codigo} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-1.5 font-mono text-gray-700">{c.codigo}</td>
                    <td className="px-3 py-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                        c.estado === 'vigente' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                      }`}>{LABEL_ESTADO[c.estado] ?? capitalizar(c.estado)}</span>
                    </td>
                    <td className="px-3 py-1.5">
                      {c.situacionRevista?.toLowerCase().startsWith('retenci') ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800"
                          title={c.retieneParaPuesto ? `Ejerce: ${capitalizar(c.retieneParaPuesto)}${c.retieneParaRep ? ` · ${c.retieneParaRep}` : ''}` : 'Retiene el cargo'}
                        >Retenido</span>
                      ) : c.subEstado && (
                        <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                          c.subEstado === 'ocupado' ? 'bg-blue-100 text-blue-700'
                          : c.subEstado === 'vacante' ? 'bg-orange-100 text-orange-700'
                          : 'bg-purple-100 text-purple-700'
                        }`}>{LABEL_SUB[c.subEstado] ?? capitalizar(c.subEstado)}</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-gray-800 bg-amber-50/40">
                      {c.dia ? capitalizar(c.dia.toLocaleLowerCase('es'))
                        : c.retieneParaPuesto ? (
                          <span className="text-[11px] text-amber-800" title={c.retieneParaRep ?? undefined}>
                            Ejerce {capitalizar(c.retieneParaPuesto)}{c.retieneParaDia ? ` (${capitalizar(c.retieneParaDia.toLocaleLowerCase('es'))})` : ''}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-gray-700 bg-amber-50/40">{c.escritorio ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-3 py-1.5 text-gray-800">{c.ocupanteNombre ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-3 py-1.5 font-mono text-gray-500">{c.ocupanteCuil ?? '—'}</td>
                    <td className="px-3 py-1.5 font-mono text-gray-500">{c.ocupanteIdSial ?? '—'}</td>
                    <td className="px-3 py-1.5 text-gray-500">{c.pouDesde ? new Date(c.pouDesde).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400 text-right">
          {filtrados.length} cargo{filtrados.length !== 1 ? 's' : ''}
        </div>
      </div>
    </div>
  )
}

// ── Fila de especialidad ──────────────────────────────────────────────────────
type ModalState = { sigla: string; perfil: string; especialidad: string; columna: string } | null

function NumCell({ value, onClick, className = '' }: { value: number; onClick?: () => void; className?: string }) {
  if (value === 0) return <span className="text-gray-300">0</span>
  return (
    <button onClick={onClick} className={`font-semibold hover:underline cursor-pointer ${className}`}>
      {value}
    </button>
  )
}

// Borde izquierdo de la fila según el resultado: verde OK, rojo faltan, naranja exceso, violeta sin norma.
function bordeEstado(row: { enNorma: boolean; diferencia: number }) {
  if (!row.enNorma) return 'border-l-purple-400'
  if (row.diferencia === 0) return 'border-l-green-400'
  return row.diferencia > 0 ? 'border-l-red-400' : 'border-l-orange-400'
}

function FilaEspecialidad({ row, onOpenModal }: {
  row: ComparacionPouRow
  onOpenModal: (columna: string) => void
}) {
  const sinNorma = !row.enNorma
  const td = 'px-3 py-2 text-center tabular-nums'

  return (
    <tr className="border-b border-gray-100 text-xs hover:brightness-95">
      <td className={`pl-9 pr-3 py-2 text-gray-800 bg-white border-l-4 ${bordeEstado(row)}`}>
        {capitalizar(row.especialidad)}
        {sinNorma && (
          <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-700">Sin norma</span>
        )}
      </td>
      {/* Norma vigente (resolución) */}
      <td className={`${td} ${Z.doc.td} ${Z.doc.borde} text-sky-800`}>{sinNorma ? '—' : row.pouDiaria ?? '—'}</td>
      <td className={`${td} ${Z.doc.td} text-sky-800`}>{sinNorma ? '—' : row.pouSemanal || '—'}</td>
      <td className={`${td} ${Z.doc.td} font-semibold text-sky-900`}>{sinNorma ? '—' : row.pouDotacion}</td>
      {/* Norma semanal (Hacienda): informativa */}
      <td className={`${td} ${Z.sem.td} ${Z.sem.borde} ${semanalDistinta(row) ? 'bg-purple-100 text-purple-800 font-semibold' : 'text-slate-500'}`}
        title={row.semanalDiaria != null ? `Semanal declara ${row.semanalDiaria} diaria y ${row.semanalSemanal ?? 0} semanal` : 'Sin fila en la norma semanal'}>
        {row.semanalDotacion ?? '—'}
      </td>
      <td className={`${td} ${Z.sem.td} text-slate-500`}>{row.semanalDotacion != null ? row.pouActivos : '—'}</td>
      <td className={`${td} ${Z.sem.td} text-slate-500`}>{row.semanalDotacion != null ? row.pouVacantes : '—'}</td>
      {/* Sistema */}
      <td className={`${td} ${Z.sis.td} ${Z.sis.borde}`}>
        <NumCell value={row.sistemaTotal} onClick={() => onOpenModal('sistemaTotal')} className="text-emerald-900" />
      </td>
      <td className={`${td} ${Z.sis.td}`}>
        <NumCell value={row.sistemaOcupado} onClick={() => onOpenModal('sistemaOcupado')} className="text-emerald-700" />
      </td>
      <td className={`${td} ${Z.sis.td}`}>
        <NumCell value={row.sistemaVacante} onClick={() => onOpenModal('sistemaVacante')} className="text-orange-700" />
      </td>
      <td className={`${td} ${Z.sis.td}`}>
        {row.sistemaConcurso > 0
          ? <button onClick={() => onOpenModal('sistemaConcurso')} className="badge-indigo hover:opacity-80">{row.sistemaConcurso}</button>
          : <span className="text-gray-300">0</span>}
      </td>
      <td className={`${td} ${Z.sis.td}`}>
        {row.sistemaValidacion > 0
          ? <button onClick={() => onOpenModal('sistemaValidacion')} className="bg-yellow-100 text-yellow-800 px-1.5 py-0.5 rounded text-xs font-semibold hover:opacity-80">{row.sistemaValidacion}</button>
          : <span className="text-gray-300">0</span>}
      </td>
      {/* Diferencia */}
      <td className={`${td} ${Z.dif.td} ${Z.dif.borde}`}>{badgeDif(row.diferencia)}</td>
      {/* Retenidos: no cuentan para la diferencia */}
      <td className={`${td} ${Z.ret.td} ${Z.ret.borde}`}>
        <NumCell value={row.sistemaRetenido} onClick={() => onOpenModal('sistemaRetenido')} className="text-orange-800" />
      </td>
      {/* Ocupados por día del POU (padrón) */}
      {row.ocupadosPorDia.map((n, i) => <CeldaDia key={i} n={n} diaria={sinNorma ? null : row.pouDiaria} primera={i === 0} />)}
      <td className={`px-1.5 py-2 text-center tabular-nums ${Z.dias.td} text-gray-400`} title="Ocupados sin día del POU en el padrón">{row.ocupadosSinDia || ''}</td>
    </tr>
  )
}

// ── Bloque de perfil (acordeón) ───────────────────────────────────────────────
function BloquePerfilSigla({
  sigla, perfil, filas,
}: { sigla: string; perfil: string; filas: ComparacionPouRow[] }) {
  const [abierto, setAbierto] = useState(true)
  const [modal, setModal] = useState<ModalState>(null)

  const totales = useMemo(() => filas.reduce(
    (acc, r) => ({
      pouDotacion:       acc.pouDotacion + r.pouDotacion,
      pouActivos:        acc.pouActivos + r.pouActivos,
      pouVacantes:       acc.pouVacantes + r.pouVacantes,
      sistemaTotal:      acc.sistemaTotal + r.sistemaTotal,
      sistemaOcupado:    acc.sistemaOcupado + r.sistemaOcupado,
      sistemaRetenido:   acc.sistemaRetenido + r.sistemaRetenido,
      sistemaVacante:    acc.sistemaVacante + r.sistemaVacante,
      sistemaConcurso:   acc.sistemaConcurso + r.sistemaConcurso,
      sistemaValidacion: acc.sistemaValidacion + r.sistemaValidacion,
      diferencia:        acc.diferencia + r.diferencia,
      pouDiaria:         acc.pouDiaria + (r.enNorma ? r.pouDiaria ?? 0 : 0),
      pouSemanal:        acc.pouSemanal + (r.enNorma ? r.pouSemanal ?? 0 : 0),
      semanalDotacion:   acc.semanalDotacion + (r.semanalDotacion ?? 0),
      porDia:            acc.porDia.map((n, i) => n + (r.ocupadosPorDia[i] ?? 0)),
      sinDia:            acc.sinDia + r.ocupadosSinDia,
    }),
    { pouDiaria:0, pouSemanal:0, semanalDotacion:0, porDia:[0,0,0,0,0,0,0], sinDia:0, pouDotacion:0, pouActivos:0, pouVacantes:0, sistemaTotal:0, sistemaOcupado:0, sistemaRetenido:0, sistemaVacante:0, sistemaConcurso:0, sistemaValidacion:0, diferencia:0 }
  ), [filas])

  const enNorma = filas.some((f) => f.enNorma)
  const td = 'px-3 py-2 text-center text-xs font-semibold tabular-nums'

  return (
    <>
      {/* Cabecera del perfil */}
      <tr
        className="cursor-pointer select-none border-b border-gray-200 hover:brightness-95"
        onClick={() => setAbierto((v) => !v)}
      >
        <td className={`px-3 py-2 font-semibold text-sm text-gray-800 bg-gray-50 border-l-4 ${bordeEstado({ enNorma, diferencia: totales.diferencia })}`}>
          <div className="flex items-center gap-1.5">
            {abierto
              ? <ChevronDownIcon className="w-3.5 h-3.5 text-gray-500" />
              : <ChevronRightIcon className="w-3.5 h-3.5 text-gray-500" />}
            {etiquetaPerfil(perfil)}
            <span className="ml-1 text-xs text-gray-400 font-normal">
              {filas.length} especialidad{filas.length !== 1 ? 'es' : ''}
            </span>
          </div>
        </td>
        <td className={`${td} ${Z.doc.tdTot} ${Z.doc.borde} text-sky-900`}>{totales.pouDiaria}</td>
        <td className={`${td} ${Z.doc.tdTot} text-sky-900`}>{totales.pouSemanal || '—'}</td>
        <td className={`${td} ${Z.doc.tdTot} text-sky-900`}>{totales.pouDotacion}</td>
        <td className={`${td} ${Z.sem.tdTot} ${Z.sem.borde} text-slate-600`}>{totales.semanalDotacion}</td>
        <td className={`${td} ${Z.sem.tdTot} text-slate-600`}>{totales.pouActivos}</td>
        <td className={`${td} ${Z.sem.tdTot} text-slate-600`}>{totales.pouVacantes}</td>
        <td className={`${td} ${Z.sis.tdTot} ${Z.sis.borde} text-emerald-900`}>{totales.sistemaTotal}</td>
        <td className={`${td} ${Z.sis.tdTot} text-emerald-700`}>{totales.sistemaOcupado}</td>
        <td className={`${td} ${Z.sis.tdTot} text-orange-700`}>{totales.sistemaVacante}</td>
        <td className={`${td} ${Z.sis.tdTot} text-indigo-700`}>{totales.sistemaConcurso || '—'}</td>
        <td className={`${td} ${Z.sis.tdTot} text-yellow-700`}>{totales.sistemaValidacion || '—'}</td>
        <td className={`${td} ${Z.dif.tdTot} ${Z.dif.borde}`}>{badgeDif(totales.diferencia)}</td>
        <td className={`${td} ${Z.ret.tdTot} ${Z.ret.borde} text-orange-800`}>{totales.sistemaRetenido || '—'}</td>
        {totales.porDia.map((n, i) => <CeldaDia key={i} n={n} diaria={totales.pouDiaria} total primera={i === 0} />)}
        <td className={`px-1.5 py-2 text-center text-xs tabular-nums ${Z.dias.tdTot} text-gray-500`}>{totales.sinDia || ''}</td>
      </tr>
      {abierto && filas.map((r) => (
        <FilaEspecialidad
          key={`${sigla}-${perfil}-${r.especialidad}`}
          row={r}
          onOpenModal={(columna) => setModal({ sigla, perfil, especialidad: r.especialidad, columna })}
        />
      ))}
      {modal && <ModalDetalleCargos {...modal} onClose={() => setModal(null)} />}
    </>
  )
}

// ── Bloque por sigla ──────────────────────────────────────────────────────────
function BloqueSigla({ sigla, nombre, filas }: { sigla: string; nombre: string; filas: ComparacionPouRow[] }) {
  const [abierto, setAbierto] = useState(true)

  const porPerfil = useMemo(() => {
    const map = new Map<string, ComparacionPouRow[]>()
    for (const r of filas) {
      const arr = map.get(r.perfil) ?? []
      arr.push(r)
      map.set(r.perfil, arr)
    }
    // Los perfiles fuera de ORDEN_PERFIL van al final: descartarlos dejaría el total
    // de la sigla ("Faltan N cargos") sin filas que lo expliquen.
    const otros = [...map.keys()].filter((p) => !ORDEN_PERFIL.includes(p)).sort()
    return [...ORDEN_PERFIL.filter((p) => map.has(p)), ...otros].map((p) => ({ perfil: p, filas: map.get(p)! }))
  }, [filas])

  const totalDif = filas.reduce((s, r) => s + r.diferencia, 0)
  const dotacion = filas.reduce((s, r) => s + r.pouDotacion, 0)
  const cargos = filas.reduce((s, r) => s + r.sistemaTotal, 0)

  return (
    <>
      {/* Separación visual entre hospitales */}
      <tr aria-hidden><td colSpan={COLUMNAS} className="h-3 bg-white" /></tr>
      {/* Cabecera de sigla */}
      <tr
        className="cursor-pointer select-none bg-slate-700 hover:bg-slate-800 text-white"
        onClick={() => setAbierto((v) => !v)}
      >
        <td className="px-3 py-2.5" colSpan={COLUMNAS}>
          <div className="flex items-center gap-2 flex-wrap">
            {abierto
              ? <ChevronDownIcon className="w-4 h-4" />
              : <ChevronRightIcon className="w-4 h-4" />}
            <span className="font-mono text-sm font-bold">{sigla}</span>
            {nombre !== sigla && <span className="text-sm text-slate-200">{nombre}</span>}
            <span className="ml-2 text-xs px-2 py-0.5 rounded bg-sky-200 text-sky-900">Norma {dotacion}</span>
            <span className="text-xs px-2 py-0.5 rounded bg-emerald-200 text-emerald-900">Sistema {cargos}</span>
            {totalDif === 0 ? (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-green-200 text-green-900">OK</span>
            ) : (
              <span className={`text-xs font-semibold px-2 py-0.5 rounded ${totalDif > 0 ? 'bg-red-200 text-red-900' : 'bg-orange-200 text-orange-900'}`}>
                {totalDif > 0 ? `Faltan ${totalDif} cargos` : `Exceso de ${Math.abs(totalDif)} cargos`}
              </span>
            )}
          </div>
        </td>
      </tr>
      {abierto && porPerfil.map(({ perfil, filas: pf }) => (
        <BloquePerfilSigla key={`${sigla}-${perfil}`} sigla={sigla} perfil={perfil} filas={pf} />
      ))}
    </>
  )
}

// ── Página principal ──────────────────────────────────────────────────────────
export function PouTriangulacionPage() {
  const [siglasFiltro, setSiglasFiltro] = useState<string[]>([])
  const { data: siglasDisponibles = [] } = useHospitalesPou()
  const { data: hospitales = [] } = useHospitales()
  const { data = [], isLoading } = useComparacionPou(siglasFiltro.length > 0 ? siglasFiltro : undefined)
  const { data: versiones = [] } = useVersionesNormaPou()
  const normaVigente = versiones.find((v) => v.estado === 'vigente')

  const nombreHospital = useMemo(() => {
    const m = new Map(hospitales.map((h) => [h.sigla, h.nombre]))
    return (s: string) => m.get(s) ?? s
  }, [hospitales])

  const porSigla = useMemo(() => {
    const map = new Map<string, ComparacionPouRow[]>()
    for (const r of data) {
      const arr = map.get(r.sigla) ?? []
      arr.push(r)
      map.set(r.sigla, arr)
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, 'es'))
  }, [data])

  const resumen = useMemo(() => ({
    dotacion: data.reduce((s, r) => s + r.pouDotacion, 0),
    activos:  data.reduce((s, r) => s + r.pouActivos, 0),
    cargos:   data.reduce((s, r) => s + r.sistemaTotal, 0),
    ocupados: data.reduce((s, r) => s + r.sistemaOcupado, 0),
    retenidos: data.reduce((s, r) => s + r.sistemaRetenido, 0),
    sinNorma: data.filter((r) => !r.enNorma).reduce((s, r) => s + r.sistemaTotal, 0),
    dif:      data.reduce((s, r) => s + r.diferencia, 0),
  }), [data])

  function toggleSigla(s: string) {
    setSiglasFiltro((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
  }

  const thSub = 'px-2 py-1.5 text-center text-[11px] font-semibold border-b border-gray-200'

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Cabecera ── */}
      <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-gray-200 bg-white space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-lg font-bold text-gray-900">Triangulación POU vs sistema</h1>
          <span className="text-xs text-gray-500">Norma vigente (resolución) contra los cargos de guardia (CPH-G y CPH-J-POU). La norma semanal que declara Hacienda se muestra como dato informativo. Solo efectores que declaran POU: SAME, EAIT y atención primaria van aparte.</span>
        </div>

        {!isLoading && (
          <div className="flex flex-wrap gap-2">
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5">
              <p className="text-[10px] uppercase tracking-wide text-sky-700">Norma vigente{normaVigente?.resolucion ? ` · ${normaVigente.resolucion}` : ''}</p>
              <p className="text-sm font-bold text-sky-900 tabular-nums">{resumen.dotacion} <span className="text-xs font-normal">dotación · {resumen.activos} activos</span></p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5">
              <p className="text-[10px] uppercase tracking-wide text-emerald-700">Sistema</p>
              <p className="text-sm font-bold text-emerald-900 tabular-nums">{resumen.cargos} <span className="text-xs font-normal">cargos · {resumen.ocupados} ocupados activos · {resumen.retenidos} retenidos</span></p>
            </div>
            {resumen.sinNorma > 0 && (
              <div className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5">
                <p className="text-[10px] uppercase tracking-wide text-purple-700">Sin norma</p>
                <p className="text-sm font-bold text-purple-900 tabular-nums">{resumen.sinNorma} <span className="text-xs font-normal">cargos</span></p>
              </div>
            )}
            <div className={`rounded-lg border px-3 py-1.5 ${resumen.dif === 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
              <p className={`text-[10px] uppercase tracking-wide ${resumen.dif === 0 ? 'text-green-700' : 'text-red-700'}`}>Diferencia</p>
              <p className={`text-sm font-bold tabular-nums ${resumen.dif === 0 ? 'text-green-900' : 'text-red-900'}`}>
                {resumen.dif === 0 ? 'Sin diferencias' : `${resumen.dif > 0 ? '-' : '+'}${Math.abs(resumen.dif)} cargos`}
              </p>
            </div>
          </div>
        )}

        {/* Selector de siglas */}
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-xs text-gray-500 mr-1">Hospitales:</span>
          <button
            onClick={() => setSiglasFiltro([])}
            className={`px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
              siglasFiltro.length === 0
                ? 'bg-primary border-primary text-black'
                : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            Todos ({siglasDisponibles.length})
          </button>
          {siglasDisponibles.map((s) => (
            <button
              key={s}
              onClick={() => toggleSigla(s)}
              title={nombreHospital(s)}
              className={`px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                siglasFiltro.includes(s)
                  ? 'bg-primary border-primary text-black'
                  : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Referencias */}
        <div className="flex flex-wrap gap-3 text-[11px] text-gray-500">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-green-400" />Coincide con la norma</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-400" />Faltan cargos</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-orange-400" />Exceso de cargos</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-purple-400" />Sin fila en la norma</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-purple-100 border border-purple-300" />Semanal (Hacienda) distinta a la norma vigente</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-300" />Día con menos ocupados que la dotación diaria</span>
        </div>
      </div>

      {/* ── Tabla ── */}
      <div className="flex-1 overflow-auto px-4 pb-4">
        {isLoading ? (
          <p className="text-center py-10 text-gray-400">Cargando...</p>
        ) : data.length === 0 ? (
          <p className="text-center py-10 text-gray-400">Sin datos POU para los hospitales seleccionados</p>
        ) : (
          <table className="w-full text-sm border-separate border-spacing-0">
            <thead className="sticky top-0 z-10">
              <tr>
                <th rowSpan={2} className="px-3 py-2 text-left text-xs font-semibold text-gray-700 border-b border-gray-200 bg-white min-w-[16rem]">Puesto / especialidad</th>
                <th colSpan={3} className={`px-3 py-2 text-center text-xs font-bold ${Z.doc.th} ${Z.doc.borde} rounded-tl-md`}
                  title="Norma de la resolución vigente (Cargos Históricos → Norma POU · versiones)">📄 Norma vigente (resolución)</th>
                <th colSpan={3} className={`px-3 py-2 text-center text-xs font-bold ${Z.sem.th} ${Z.sem.borde}`}
                  title="Lo que Hacienda declara y paga cada semana (Carga Semanal). Informativo: debe encajar en la norma. En violeta, las filas donde no coincide.">🧾 Semanal (Hacienda)</th>
                <th colSpan={5} className={`px-3 py-2 text-center text-xs font-bold ${Z.sis.th} ${Z.sis.borde}`}>💻 Sistema (cargos)</th>
                <th rowSpan={2} className={`px-3 py-2 text-center text-xs font-bold ${Z.dif.th} ${Z.dif.borde} border-b border-gray-200`}>Dif.</th>
                <th rowSpan={2} className={`px-3 py-2 text-center text-xs font-bold ${Z.ret.th} ${Z.ret.borde} border-b border-gray-200`}
                  title="Ocupados por alguien en retención de cargo: ejerce otro puesto, no cubre la guardia y no cuenta para la diferencia">Retenidos</th>
                <th colSpan={8} className={`px-3 py-2 text-center text-xs font-bold ${Z.dias.th} ${Z.dias.borde} rounded-tr-md`}
                  title="Ocupados según el día del POU que el padrón le asigna a cada uno. En rojo, los días con menos ocupados que la dotación diaria.">
                  📅 Ocupados por día (padrón)
                </th>
              </tr>
              <tr>
                <th className={`${thSub} ${Z.doc.sub} ${Z.doc.borde}`}>Diaria</th>
                <th className={`${thSub} ${Z.doc.sub}`}>Semanal</th>
                <th className={`${thSub} ${Z.doc.sub}`}>Dotación</th>
                <th className={`${thSub} ${Z.sem.sub} ${Z.sem.borde}`}>Dotación</th>
                <th className={`${thSub} ${Z.sem.sub}`}>Activos</th>
                <th className={`${thSub} ${Z.sem.sub}`}>Vacantes</th>
                <th className={`${thSub} ${Z.sis.sub} ${Z.sis.borde}`}>Total</th>
                <th className={`${thSub} ${Z.sis.sub}`} title="Ocupados que cubren la guardia">Ocupado</th>
                <th className={`${thSub} ${Z.sis.sub}`}>Vacante</th>
                <th className={`${thSub} ${Z.sis.sub}`}>Concurso</th>
                <th className={`${thSub} ${Z.sis.sub}`}>Validación</th>
                {DIAS.map((d, i) => (
                  <th key={d} title={DIAS_LARGO[i]} className={`${thSub} ${Z.dias.sub} ${i === 0 ? Z.dias.borde : ''}`}>{d}</th>
                ))}
                <th title="Ocupados sin día del POU en el padrón" className={`${thSub} ${Z.dias.sub}`}>s/d</th>
              </tr>
            </thead>
            <tbody>
              {porSigla.map(([sigla, filas]) => (
                <BloqueSigla key={sigla} sigla={sigla} nombre={nombreHospital(sigla)} filas={filas} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
