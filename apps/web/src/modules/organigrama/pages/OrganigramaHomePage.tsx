import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChartBarSquareIcon, ArrowRightIcon } from '@heroicons/react/24/outline'
import { useDimEfectores } from '@/modules/dotacion/hooks/useDimDotacion'
import KpiVacantesPanel from '../components/KpiVacantesPanel'
import { capitalizarEtiqueta } from '@/shared/lib/utils'

const SECCIONES = [
  { id: 'nivel-central', name: 'Nivel Central', path: '/organigrama/seccion/nivel-central' },
  { id: 'atencion-primaria', name: 'Atención Primaria', path: '/organigrama/seccion/atencion-primaria' },
]

// Orden preferido de categorías (Hospital.tipo) — el resto se agrega
// alfabéticamente al final. Se compara en MAYÚSCULA/sin tilde porque la BD
// guarda tipo/universo normalizados a mayúscula (ej. 'HOSPITALES DE AGUDOS',
// universo 'HOSPITALES'); antes se comparaba contra Title Case y no matcheaba
// ningún hospital, dejando el listado vacío.
const CATEGORIA_ORDEN = [
  'HOSPITALES DE AGUDOS',
  'HOSPITALES DE NIÑOS',
  'HOSPITALES DE SALUD MENTAL',
  'HOSPITALES MONOVALENTES',
]
const norm = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()

export function OrganigramaHomePage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const { data: hospitales } = useDimEfectores()

  // Solo efectores reales (no dependencias de Nivel Central/APS/SAME — esas
  // se navegan desde las dos "Secciones" de arriba, no desde este buscador).
  const hospitalesPorCategoria = useMemo(() => {
    const efectores = (hospitales ?? []).filter((h) => norm(h.universoTotalizador) === 'HOSPITALES').map((h) => ({ ...h, id: h.sigla, nombre: h.nombre ?? h.sigla }))
    const grupos = new Map<string, typeof efectores>()
    efectores.forEach((h) => {
      const cat = h.tipo || 'Otros'
      if (!grupos.has(cat)) grupos.set(cat, [])
      grupos.get(cat)!.push(h)
    })
    const categorias = [...grupos.keys()].sort((a, b) => {
      const ia = CATEGORIA_ORDEN.indexOf(norm(a))
      const ib = CATEGORIA_ORDEN.indexOf(norm(b))
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b, 'es')
    })
    return categorias.map((cat) => ({ categoria: cat, hospitales: grupos.get(cat)!.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) }))
  }, [hospitales])

  const q = search.trim().toLowerCase()
  const filteredSecciones = q ? SECCIONES.filter((s) => s.name.toLowerCase().includes(q)) : SECCIONES
  const todosHospitales = hospitalesPorCategoria.flatMap((g) => g.hospitales)
  const filteredHospitales = q ? todosHospitales.filter((h) => h.nombre.toLowerCase().includes(q) || h.sigla.toLowerCase().includes(q)) : null

  const go = (sigla: string) => navigate(`/organigrama/${sigla.toUpperCase()}`)

  const TarjetaEfector = ({ sigla, nombre }: { sigla: string; nombre: string }) => (
    <button
      type="button"
      onClick={() => go(sigla)}
      className="group flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left shadow-sm transition-colors hover:border-secondary/40 hover:bg-primary/10"
    >
      <span className="inline-flex w-16 flex-shrink-0 justify-center rounded-md bg-secondary/10 px-2 py-1 font-mono text-xs font-bold text-secondary-dark">{sigla}</span>
      <span className="flex-1 text-sm font-medium text-gray-800">{capitalizarEtiqueta(nombre)}</span>
      <ArrowRightIcon className="h-4 w-4 flex-shrink-0 text-gray-300 transition-colors group-hover:text-secondary" />
    </button>
  )

  return (
    <div className="h-full overflow-auto p-4">
      <div className="space-y-4">
        {/* Encabezado y búsqueda */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <ChartBarSquareIcon className="h-6 w-6 text-secondary" />
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-gray-900">Organigrama</h1>
              <p className="text-sm text-gray-500">Estructura de cada efector con quién conduce cada repartición y qué jefaturas están vacantes.</p>
            </div>
            <span className="inline-flex items-center rounded-full bg-navy px-3 py-1 text-xs font-semibold text-white">
              {todosHospitales.length} efectores
            </span>
          </div>
          <div className="relative mt-3">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar sección o efector por nombre o sigla"
              className="h-10 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-sm shadow-sm focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/30"
              autoFocus
            />
          </div>
        </div>

        {q ? (
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSecciones.map((s) => (
                <button key={s.id} type="button" onClick={() => navigate(s.path)}
                  className="flex items-center justify-between rounded-xl border border-navy/20 bg-navy/5 px-4 py-3 text-left font-semibold text-navy hover:bg-navy/10">
                  {s.name}
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              ))}
              {filteredHospitales?.map((h) => <TarjetaEfector key={h.id} sigla={h.sigla} nombre={h.nombre} />)}
            </div>
            {filteredSecciones.length === 0 && filteredHospitales?.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Sin resultados para "{search}".</p>}
          </div>
        ) : (
          <>
            {/* Vacantes de conducción del Ministerio */}
            <KpiVacantesPanel />

            <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Administración central</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SECCIONES.map((s) => (
                  <button key={s.id} type="button" onClick={() => navigate(s.path)}
                    className="group flex items-center gap-3 rounded-xl bg-navy px-4 py-3 text-left text-white shadow-sm transition-colors hover:bg-navy/90">
                    <span className="flex-1 text-sm font-semibold">{s.name}</span>
                    <ArrowRightIcon className="h-4 w-4 text-white/60 group-hover:text-white" />
                  </button>
                ))}
              </div>
            </section>

            {hospitalesPorCategoria.map(({ categoria, hospitales: hs }) => (
              <section key={categoria} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <h2 className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  {capitalizarEtiqueta(categoria)}
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">{hs.length}</span>
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {hs.map((h) => <TarjetaEfector key={h.id} sigla={h.sigla} nombre={h.nombre} />)}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
