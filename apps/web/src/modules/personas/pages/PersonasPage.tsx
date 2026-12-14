import { useSearchParams } from 'react-router-dom'
import type { PersonaFilters } from '@srrhh/types'
import { useDebounce } from '@/shared/hooks/useDebounce'
import type { FiltrosCatalogoValores } from '@/shared/components/filtros/FiltrosCatalogo'
import {
  FiltrosCatalogoUniones,
  type GrupoCatalogo,
  serializarGrupos,
} from '@/shared/components/filtros/FiltrosCatalogoUniones'
import { escalafonLabel } from '@/shared/lib/escalafonLabel'
import { capitalizar, nombrePersona } from '@/shared/lib/utils'
import { usePersonas, usePersonasCatalogos, useCatalogoFiltrosPersonas } from '../hooks/usePersonas'
import { PanelPersona } from '../components/PanelPersona'

const LIMIT = 50
const INPUT = 'h-10 pr-3 rounded-lg border border-gray-300 bg-white text-sm shadow-sm focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30'
const TH = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-white whitespace-nowrap'

export function PersonasPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const search       = searchParams.get('search') ?? ''
  const hospitalId   = searchParams.get('hospitalId') ?? ''
  const escalafonId  = searchParams.get('escalafonId') ?? ''
  const codigoRegistroId = searchParams.get('codigoRegistroId') ?? ''
  // Personas ya no filtra por modalidad: se ignora `modalidad` de la URL (links viejos).
  const modalidad    = '' as '' | 'pof' | 'pou'
  const activo       = (searchParams.get('activo') ?? '') as '' | 'true' | 'false'
  const puestoCargoId        = searchParams.get('puestoCargoId') ?? ''
  const especialidadPuestoId = searchParams.get('especialidadPuestoId') ?? ''
  const idSial       = searchParams.get('idSial') ?? ''
  const soloJefes    = searchParams.get('soloJefes') === 'true'
  const page         = Number(searchParams.get('page') ?? '1')

  // S21: uniones (OR) de la cascada de catálogo. Persisten en la URL como JSON
  // en el param `grupos` (incluye labels para presentación de los chips).
  const grupos: GrupoCatalogo[] = (() => {
    const raw = searchParams.get('grupos')
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as GrupoCatalogo[]) : []
    } catch {
      return []
    }
  })()

  function setParam(key: string, value: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value); else next.delete(key)
      next.delete('page')
      return next
    })
  }

  function setPage(p: number | ((prev: number) => number)) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      const newPage = typeof p === 'function' ? p(Number(prev.get('page') ?? '1')) : p
      if (newPage === 1) next.delete('page'); else next.set('page', String(newPage))
      return next
    }, { replace: true })
  }

  // S3-6: debounce 300ms — no dispara un fetch por cada tecla.
  const searchDebounced = useDebounce(search, 300)

  const filters: PersonaFilters = {
    page,
    limit: LIMIT,
    ...(searchDebounced && { search: searchDebounced }),
    ...(hospitalId && { hospitalId }),
    ...(escalafonId && { escalafonId }),
    ...(codigoRegistroId && { codigoRegistroId }),
    ...(modalidad && { modalidad }),
    ...(activo && { activo: activo === 'true' }),
    ...(puestoCargoId && { puestoCargoId }),
    ...(especialidadPuestoId && { especialidadPuestoId }),
    ...(grupos.length > 0 && { grupos: serializarGrupos(grupos) }),
    ...(idSial && { idSial }),
    ...(soloJefes && { soloJefes: true }),
  }

  const { data, isLoading, isFetching, isError } = usePersonas(filters)
  // Catálogos de los filtros: salen de dim_* (GET /api/v1/personas/catalogos).
  // FiltrosCatalogoUniones pinta la cascada con este catálogo; acá se leen (misma
  // cache de TanStack Query) para resolver los labels de los chips de filtros activos.
  const { data: catalogosDim } = usePersonasCatalogos()
  const hospitales = catalogosDim?.hospitales
  const escalafones = catalogosDim?.escalafones
  const codigosRegistro = catalogosDim?.codigosRegistro
  const catalogoFiltros = useCatalogoFiltrosPersonas({ escalafonId, codigoRegistroId, puestoCargoId })
  const puestoSeleccionado = catalogoFiltros.puestos.find((p) => p.id === puestoCargoId)
  const especialidadesDelPuesto = catalogoFiltros.especialidades

  // S21: sincroniza los cambios del componente FiltrosCatalogo con la URL,
  // reseteando la página. El componente ya emite el reseteo de la cascada
  // inferior (al cambiar escalafón manda modalidad/puesto/especialidad vacíos).
  function onChangeFiltros(cambios: Partial<FiltrosCatalogoValores>) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      const mapa: Record<keyof FiltrosCatalogoValores, string> = {
        reparticionId: 'hospitalId',
        escalafonId: 'escalafonId',
        codigoRegistroId: 'codigoRegistroId',
        modalidad: 'modalidad',
        puestoCargoId: 'puestoCargoId',
        especialidadPuestoId: 'especialidadPuestoId',
      }
      for (const [k, v] of Object.entries(cambios)) {
        const param = mapa[k as keyof FiltrosCatalogoValores]
        if (v) next.set(param, v); else next.delete(param)
      }
      next.delete('page')
      return next
    })
  }

  const valoresFiltros: FiltrosCatalogoValores = {
    reparticionId: hospitalId,
    escalafonId,
    codigoRegistroId,
    modalidad: modalidad as '' | 'pof' | 'pou',
    puestoCargoId,
    especialidadPuestoId,
  }

  // S21: fija el grupo en edición como una unión (OR), resolviendo sus labels
  // desde las caches de catálogo, y limpia la cascada para armar el próximo.
  function agregarUnion() {
    const nuevo: GrupoCatalogo = {
      reparticionId: hospitalId,
      escalafonId,
      codigoRegistroId,
      modalidad: modalidad as '' | 'pof' | 'pou',
      puestoCargoId,
      especialidadPuestoId,
      labels: {
        reparticion: hospitalId ? hospitales?.find((h) => h.id === hospitalId)?.sigla : undefined,
        escalafon: escalafonId
          ? (() => {
              const e = escalafones?.find((e) => e.id === escalafonId)
              return e ? escalafonLabel(e.nombre) : undefined
            })()
          : undefined,
        codigoRegistro: codigoRegistroId
          ? (() => {
              const cr = codigosRegistro?.find((c) => c.id === codigoRegistroId)
              return cr ? `${cr.codigo} — ${cr.literal}` : undefined
            })()
          : undefined,
        modalidad: modalidad ? (modalidad === 'pof' ? 'Planta (POF)' : 'Guardia (POU)') : undefined,
        puesto: puestoCargoId ? puestoSeleccionado?.nombre : undefined,
        especialidad: especialidadPuestoId
          ? especialidadesDelPuesto.find((e) => e.id === especialidadPuestoId)?.nombre
          : undefined,
      },
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('grupos', JSON.stringify([...grupos, nuevo]))
      // Limpia la cascada en edición.
      for (const k of ['hospitalId', 'escalafonId', 'codigoRegistroId', 'modalidad', 'puestoCargoId', 'especialidadPuestoId']) {
        next.delete(k)
      }
      next.delete('page')
      return next
    })
  }

  function quitarGrupo(index: number) {
    const restantes = grupos.filter((_, i) => i !== index)
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (restantes.length) next.set('grupos', JSON.stringify(restantes))
      else next.delete('grupos')
      next.delete('page')
      return next
    })
  }

  // ?persona=CUIL abre el panel lateral con el detalle (los enlaces viejos /personas/:id redirigen acá).
  const personaAbierta = searchParams.get('persona')
  function abrirPersona(cuil: string | null) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (cuil) next.set('persona', cuil); else next.delete('persona')
      return next
    })
  }

  const chips: { label: string; key: string }[] = []
  if (search) chips.push({ label: `"${search}"`, key: 'search' })
  if (idSial) chips.push({ label: `ID SIAL: ${idSial}`, key: 'idSial' })
  if (hospitalId) chips.push({ label: hospitales?.find((h) => h.id === hospitalId)?.sigla ?? hospitalId, key: 'hospitalId' })
  if (escalafonId) {
    const e = escalafones?.find((e) => e.id === escalafonId)
    chips.push({ label: e ? escalafonLabel(e.nombre) : escalafonId, key: 'escalafonId' })
  }
  if (codigoRegistroId) {
    const cr = codigosRegistro?.find((c) => c.id === codigoRegistroId)
    chips.push({ label: cr ? `${cr.codigo} — ${cr.literal}` : codigoRegistroId, key: 'codigoRegistroId' })
  }
  if (puestoCargoId) chips.push({ label: capitalizar(puestoSeleccionado?.nombre) || puestoCargoId, key: 'puestoCargoId' })
  if (especialidadPuestoId) {
    const esp = especialidadesDelPuesto.find((e) => e.id === especialidadPuestoId)
    chips.push({ label: capitalizar(esp?.nombre) || especialidadPuestoId, key: 'especialidadPuestoId' })
  }
  function quitarChip(key: string) {
    // La cascada del catálogo se limpia vía onChangeFiltros (resetea los niveles inferiores).
    if (key === 'escalafonId') onChangeFiltros({ escalafonId: '', codigoRegistroId: '' })
    else if (key === 'codigoRegistroId') onChangeFiltros({ codigoRegistroId: '' })
    else if (key === 'puestoCargoId') onChangeFiltros({ puestoCargoId: '' })
    else if (key === 'especialidadPuestoId') onChangeFiltros({ especialidadPuestoId: '' })
    else if (key === 'hospitalId') onChangeFiltros({ reparticionId: '' })
    else setParam(key, '')
  }
  const hayFiltros = chips.length > 0 || grupos.length > 0 || !!activo || soloJefes
  const total = data?.meta.total ?? 0

  return (
    <div className="space-y-4">
      {/* Estado (clic = filtrar, otro clic = quitar) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Toggle label="Todas" detalle="Sin filtrar por estado" color="bg-white border-gray-200" activo={!activo && !soloJefes} onClick={() => setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('activo'); n.delete('soloJefes'); n.delete('page'); return n })} />
        <Toggle label="Activas" detalle="Solo personas activas" color="bg-green-50 border-green-200" activo={activo === 'true'} onClick={() => setParam('activo', activo === 'true' ? '' : 'true')} />
        <Toggle label="Inactivas" detalle="Solo personas inactivas" color="bg-gray-50 border-gray-200" activo={activo === 'false'} onClick={() => setParam('activo', activo === 'false' ? '' : 'false')} />
        <Toggle label="Jefes" detalle="Con cargo de conducción vigente" color="bg-amber-50 border-amber-200" activo={soloJefes} onClick={() => setParam('soloJefes', soloJefes ? '' : 'true')} />
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_16rem]">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>👤</span>
            <input type="search" value={search} onChange={(e) => setParam('search', e.target.value)}
              placeholder="Buscar por nombre, CUIL o DNI"
              className={`${INPUT} w-full pl-9`} />
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>#</span>
            <input type="search" value={idSial} onChange={(e) => setParam('idSial', e.target.value)}
              placeholder="ID SIAL exacto"
              className={`${INPUT} w-full pl-8`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <FiltrosCatalogoUniones
            valores={valoresFiltros}
            onChange={onChangeFiltros}
            grupos={grupos}
            onAgregarUnion={agregarUnion}
            onQuitarGrupo={quitarGrupo}
            mostrarModalidad={false}
            catalogo={catalogoFiltros}
          />
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <span key={chip.key} className="inline-flex items-center gap-1 rounded-full bg-secondary/10 px-2.5 py-1 text-xs font-medium text-secondary">
                {chip.label}
                <button type="button" onClick={() => quitarChip(chip.key)} className="ml-0.5 hover:text-secondary/60" aria-label={`Quitar filtro ${chip.label}`}>×</button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 text-xs text-gray-500">
          {data && (
            <span className="inline-flex items-center rounded-full bg-navy px-3 py-1 font-semibold text-white">
              {total.toLocaleString('es-AR')} {total === 1 ? 'persona' : 'personas'}
            </span>
          )}
          {isFetching && <span>Actualizando…</span>}
          {hayFiltros && (
            <button type="button" onClick={() => setSearchParams({})} className="ml-auto text-secondary hover:underline">Limpiar filtros</button>
          )}
        </div>
      </div>

      {/* Tabla */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {isLoading ? (
          <p className="p-6 text-sm text-gray-400">Cargando personas…</p>
        ) : isError ? (
          <p className="p-6 text-sm text-red-600">No se pudo cargar el listado de personas.</p>
        ) : !data?.data.length ? (
          <p className="p-6 text-sm text-gray-400">No hay personas con estos filtros.</p>
        ) : (
          <div className={`overflow-x-auto ${isFetching ? 'opacity-60' : ''}`}>
            <table className="min-w-full text-sm">
              <thead className="bg-navy">
                <tr>
                  {['Persona', 'Puesto', 'Efector', 'Cargo', 'Situación', 'Estado'].map((h) => <th key={h} className={TH}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.data.map((p) => (
                  <tr key={p.id} onClick={() => abrirPersona(p.id)} title="Ver el detalle de la persona"
                    className={`cursor-pointer border-b border-gray-200 last:border-b-0 transition-colors hover:bg-primary/10 ${personaAbierta === p.id ? 'bg-primary/10' : 'odd:bg-white even:bg-gray-50'}`}>
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-gray-900">{nombrePersona(p.apellidoNombre) || '—'}</p>
                      <p className="font-mono text-[11px] text-gray-500">CUIL {p.cuil}{p.idSial ? ` · ID SIAL ${p.idSial}` : ''}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-gray-900">{capitalizar(p.puesto) || '—'}</p>
                      {p.especialidadPrincipal && <p className="text-xs text-gray-500">{capitalizar(p.especialidadPrincipal)}</p>}
                      {p.codigoRegistro && <span className="mt-1 inline-flex rounded-md bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary-dark">CR {p.codigoRegistro}</span>}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs font-semibold text-gray-800">{p.efector ?? '—'}</td>
                    <td className="px-4 py-3 align-top font-mono text-xs text-gray-800 whitespace-nowrap">
                      {p.codigoCargo ?? <span className="font-sans text-gray-400">Sin cargo</span>}
                      {p.puestoVigente === false && <p className="font-sans text-[11px] text-gray-400">Último puesto</p>}
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-gray-700">{capitalizar(p.situacionRevista) || '—'}</td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${p.activo ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-600 border-gray-300'}`}>
                        {p.activo ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.meta.pages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">← Anterior</button>
            <span>Página {data.meta.page} de {data.meta.pages}</span>
            <button type="button" disabled={page >= data.meta.pages} onClick={() => setPage((p) => p + 1)} className="rounded border bg-white px-3 py-1 disabled:opacity-40">Siguiente →</button>
          </div>
        )}
      </div>
      {personaAbierta && <PanelPersona id={personaAbierta} onClose={() => abrirPersona(null)} />}
    </div>
  )
}

function Toggle({ label, detalle, color, activo, onClick }: { label: string; detalle: string; color: string; activo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-left shadow-sm transition-colors ${color} ${activo ? 'ring-2 ring-secondary' : 'hover:brightness-95'}`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">{label}</p>
      <p className="mt-0.5 text-xs text-gray-500">{detalle}</p>
    </button>
  )
}
