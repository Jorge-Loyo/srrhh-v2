// Kanban del supervisor de concursos (en Tareas): los concursos en curso que tiene a cargo, por fase.
// No iniciado / Caratulado (en curso, sin designado) / Designado (con el CUIL de quien lo va a ocupar).
import { rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { capitalizar } from '@/shared/lib/utils'
import { EtiquetaChip } from '@/shared/components/EtiquetaChip'
import { FASES, LABEL_FASE, type FaseConcurso, type KanbanPropioData, type KanbanTarjeta } from '../hooks/useDimKanban'

const ESTILO_FASE: Record<FaseConcurso, { cabecera: string; borde: string; punto: string; fondo: string; chip: string; ayuda: string }> = {
  no_iniciado: { cabecera: 'bg-slate-100 text-slate-700',     borde: 'border-slate-200',   punto: 'bg-slate-400',   fondo: 'bg-slate-50/70',   chip: 'bg-slate-200 text-slate-700',     ayuda: 'Todavía sin caratular' },
  caratulado:  { cabecera: 'bg-sky-100 text-sky-800',         borde: 'border-sky-200',     punto: 'bg-sky-500',     fondo: 'bg-sky-50/50',     chip: 'bg-sky-200 text-sky-800',         ayuda: 'En curso, sin designado' },
  designado:   { cabecera: 'bg-emerald-100 text-emerald-800', borde: 'border-emerald-200', punto: 'bg-emerald-500', fondo: 'bg-emerald-50/50', chip: 'bg-emerald-200 text-emerald-800', ayuda: 'Con el CUIL de quien lo va a ocupar' },
}
const ESTILO_DIAS: Record<KanbanTarjeta['colorBadge'], string> = {
  verde:   'bg-emerald-50 text-emerald-700 ring-emerald-200',
  naranja: 'bg-orange-50 text-orange-700 ring-orange-200',
  rojo:    'bg-red-50 text-red-700 ring-red-200',
}
const ESTILO_TIPO: Record<string, string> = { cph: 'bg-violet-100 text-violet-700', ceetps: 'bg-teal-100 text-teal-700' }
const POR_PAGINA = 30

function Tarjeta({ t }: { t: KanbanTarjeta }) {
  return (
    <Link
      to={rutaWizardGestion(t.tipo, t.id)}
      className="block rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition hover:-translate-y-px hover:border-gray-300 hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESTILO_TIPO[t.tipo] ?? 'bg-gray-100 text-gray-600'}`}>{t.tipo}</span>
          <span className="truncate font-mono text-xs font-semibold text-gray-800">{t.efector}</span>
        </div>
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${ESTILO_DIAS[t.colorBadge]}`} title="Días sin movimiento">{t.diasSinMovimiento} d</span>
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug text-gray-800">{capitalizar(t.especialidad ?? t.literalPuesto) || 'Sin puesto'}</p>
      {t.especialidad && t.literalPuesto && <p className="line-clamp-1 text-xs text-gray-500">{capitalizar(t.literalPuesto)}</p>}
      {t.fase === 'designado' && (
        <p className="mt-1 truncate text-xs font-medium text-emerald-700">
          Designado: {t.designadoNombre ? capitalizar(t.designadoNombre.toLowerCase()) : t.designadoCuil ?? 'cargado'}
        </p>
      )}
      {t.etiquetas.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">{t.etiquetas.slice(0, 2).map((e) => <EtiquetaChip key={e.id} etiqueta={e} />)}</div>
      )}
      <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-2 text-[11px]">
        <span className="truncate font-mono text-gray-500">{t.codigoCargo ?? 'Sin cargo'}</span>
        {t.subEstado && <span className="truncate text-gray-400">{t.subEstado}</span>}
      </div>
    </Link>
  )
}

function Columna({ fase, tarjetas }: { fase: FaseConcurso; tarjetas: KanbanTarjeta[] }) {
  const [limite, setLimite] = useState(POR_PAGINA)
  const e = ESTILO_FASE[fase]
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border ${e.borde} ${e.fondo}`}>
      <div className={`flex items-center justify-between border-b ${e.borde} px-3 py-2 ${e.cabecera}`}>
        <span>
          <span className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2 w-2 rounded-full ${e.punto}`} />{LABEL_FASE[fase]}</span>
          <span className="block text-[10px] opacity-70">{e.ayuda}</span>
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${e.chip}`}>{tarjetas.length.toLocaleString('es-AR')}</span>
      </div>
      <div className="max-h-[32rem] flex-1 space-y-2 overflow-y-auto p-2">
        {tarjetas.length === 0 ? (
          <p className="py-6 text-center text-xs text-gray-400">Sin concursos</p>
        ) : (
          <>
            {tarjetas.slice(0, limite).map((t) => <Tarjeta key={t.id} t={t} />)}
            {tarjetas.length > limite && (
              <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="w-full rounded-lg border border-dashed border-gray-300 bg-white/70 py-1.5 text-xs font-semibold text-gray-600 hover:bg-white">
                Mostrar más ({(tarjetas.length - limite).toLocaleString('es-AR')} restantes)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function MiKanbanConcursos({ data }: { data: KanbanPropioData }) {
  const [busqueda, setBusqueda] = useState('')
  const q = busqueda.trim().toLowerCase()
  const todas = data.columnas.flatMap((c) => data.tarjetas[c] ?? [])
  const visibles = q
    ? todas.filter((t) => [t.efector, t.literalPuesto, t.especialidad, t.codigoCargo, t.subEstado].join(' ').toLowerCase().includes(q))
    : todas
  const porFase = (f: FaseConcurso) => visibles.filter((t) => t.fase === f)

  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-gray-900">Mis concursos</h2>
          <p className="text-xs text-gray-500">
            {todas.length.toLocaleString('es-AR')} en curso a tu cargo
            {data.efectores.length > 0 ? ` · Efectores: ${data.efectores.join(', ')}` : ' · Sin efectores asignados'}
          </p>
        </div>
        <span className="hidden items-center gap-1.5 sm:flex">
          {FASES.map((f) => (
            <span key={f} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTILO_FASE[f].chip}`}>{LABEL_FASE[f]} {todas.filter((t) => t.fase === f).length}</span>
          ))}
        </span>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar efector, puesto o cargo…"
          className="w-64 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-secondary focus:outline-none"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
        {FASES.map((f) => <Columna key={f} fase={f} tarjetas={porFase(f)} />)}
      </div>
    </section>
  )
}
