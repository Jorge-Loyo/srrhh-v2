import { rutaWizardConcursos, rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { useEffect, useRef, useState } from 'react'
import { tipoOrigenConcurso, ORIGEN_LABEL, ORIGEN_BADGE } from '../lib/origenConcurso'
import { Link } from 'react-router-dom'
import { EstadoConcursoCph, esEscalafonCph } from '@srrhh/types'
import type { ConcursoCph, ConcursoCphFilters, PaginatedResponse } from '@srrhh/types'
import { useDebounce } from '@/shared/hooks/useDebounce'
import {
  useHospitales,
  useEscalafones,
  usePuestosCargoNormalizados,
  useEspecialidadesDePuestoId,
} from '@/shared/hooks/useCatalogos'
import { hospitalLabel } from '@/shared/lib/hospitalLabel'
import { capitalizar } from '@/shared/lib/utils'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { ComboBuscable } from '@/shared/components/selectores/ComboBuscable'
import { sinPuestoSinEspecificar } from '@/shared/lib/puestoSinEspecificar'
import { MultiSelectDropdown } from '@/shared/components/ui/MultiSelectDropdown'
import { useConcursosCph } from '../hooks/useConcursosCph'
import { useEtiquetas, useAsignarEtiqueta, useCrearEtiqueta } from '@/shared/hooks/useEtiquetas'
import { entidadEtiqueta } from '../lib/entidadEtiqueta'
import { resultadoEtiquetado } from '../lib/resultadoEtiquetado'
import { FlujoConcursoModal } from './FlujoConcursoModal'
import { EtiquetasControl } from '@/shared/components/EtiquetasControl'
import { useToast } from '@/shared/components/ui/useToast'
import {
  ESTADO_LABEL,
  SUB_ESTADO_OPTIONS,
  subEstadoLabel,
  subEstado3Label,
  diasSinMovimiento,
} from '../lib/labels'
import { apiClient } from '@/shared/lib/api-client'
import { EstadoConcursoCeetps } from '@srrhh/types'
import { ESTADO_LABEL as ESTADO_LABEL_CEETPS } from '@/modules/concursos-ceetps/lib/labels'
import { etapaActual, pasoConcurso, type PasoConcurso } from '../lib/etapas'
import { useConcursosDimCatalogos, useMisEfectores, type FiltrosDim } from '@/modules/cargos/hooks/useBandejaGestionDim'

export const LIMIT = 50

// CEETPS lee dim_concurso: sus estados son los de esa tabla, no los del modelo viejo.
const ESTADOS_DIM_CEETPS = ['autorizado', 'activo', 'finalizado', 'suspendido']
function estadoLabel(e: string): string {
  return e === 'autorizado' ? 'Autorizado' : ESTADO_LABEL[e as EstadoConcursoCph]
}

// Semáforo de estado del concurso (primera columna de la tabla). El campo
// booleano `suspendido` puede estar activo aunque el estado calculado no sea
// 'suspendido', así que tiene prioridad para el color rojo.
function semaforoClass(c: ConcursoCph): string {
  if (c.suspendido || c.estado === 'suspendido') return 'bg-red-500'
  const estado: string = c.estado // puede ser un estado CEETPS (variante 'ceetps')
  if (estado === 'activo' || estado === 'autorizado' || estado === 'en_proceso') return 'bg-green-500'
  if (estado === 'finalizado') return 'bg-gray-400'
  if (estado === 'desierto') return 'bg-red-500'
  return 'bg-gray-300' // no_iniciado / sin_autorizar
}

function semaforoLabel(c: ConcursoCph): string {
  if (c.suspendido || c.estado === 'suspendido') return 'Suspendido'
  const estadoCeetps = ESTADO_LABEL_CEETPS[c.estado as unknown as EstadoConcursoCeetps]
  if (estadoCeetps) return estadoCeetps
  if (c.estado === 'activo') return 'Activo'
  if (c.estado === 'finalizado') return 'Finalizado'
  return 'No iniciado'
}

// Destino del botón "Ver"/"Abrir concurso". En la bandeja mixta CPH+CEETPS
// (/cargos/concurso) las filas CEETPS traen el discriminador `tipoConcurso`
// (lo agrega ceetpsToConcursoCphShape en el back) y su id es el de la extensión
// ConcursoCeetps → van al detalle CEETPS (/concursos/ceetps/:id). Las filas CPH
// (sin ese campo, o 'cph') van al wizard CPH como siempre. Evita la navegación
// rota que apuntaba todo a /concursos/cph/:id/wizard con un id CEETPS.
// Filas CEETPS: el wizard CEETPS. Desde la bandeja de Gestión de Cargos, con las 5
// etapas; dentro del módulo Concursos CEETPS (variante 'ceetps'), desde la etapa 2.
// Desde la bandeja de Gestión de Cargos se abre la caratulación (/cargos/concurso/:tipo/:id); desde los módulos
// Concursos CPH / CEETPS (ocultarEtapa1), el wizard de las etapas 2 a 5.
function concursoDetalleHref(c: ConcursoCph, enModuloConcursos: boolean): string {
  const tipo = (c as ConcursoCph & { tipoConcurso?: string }).tipoConcurso === 'ceetps' ? 'ceetps' : 'cph'
  return enModuloConcursos ? rutaWizardConcursos(tipo, c.id) : rutaWizardGestion(tipo, c.id)
}

// Clasifica la documentación respaldatoria del concurso en uno de 3 tipos:
//  - Baja: el concurso tiene expediente de baja cargado (eeBaja) → expediente de baja.
//    Se basa en eeBaja (no en la FK baja/bajaId) porque los concursos importados
//    traen el expediente de baja como texto sin estar vinculados a una fila `bajas`.
//  - Ampliación: cargo nuevo con expediente de alta cargado (cargo.expediente)
//  - Cobertura: cargo sin baja ni expediente de alta (cobertura de dotación, sin doc)
function respaldatoria(c: ConcursoCph): {
  tipo: 'Baja' | 'Ampliación' | 'Retención' | 'Cobertura'
  expediente: string | null
  badgeClass: string
} {
  // El tipo sale del motivo de origen del concurso (dim_concurso.motivo_origen).
  const extra = c as ConcursoCph & { eeCreacion?: string | null; docRespaldatoria?: string | null }
  const eeBaja = c.eeBaja?.trim() || null
  const eeCreacion = extra.eeCreacion?.trim() || null
  const docResp = extra.docRespaldatoria?.trim() || null
  const tipo = tipoOrigenConcurso(c.concurso?.motivoConcurso)
  if (tipo === 'alta_por_baja') return { tipo: 'Baja', expediente: eeBaja, badgeClass: ORIGEN_BADGE.alta_por_baja }
  if (tipo === 'retencion') return { tipo: 'Retención', expediente: docResp ?? eeBaja, badgeClass: ORIGEN_BADGE.retencion }
  if (tipo === 'ampliacion') {
    // El Actualizador guarda el expediente de creación en ee_baja.
    return { tipo: 'Ampliación', expediente: eeCreacion ?? eeBaja ?? c.concurso?.cargo?.expediente ?? null, badgeClass: ORIGEN_BADGE.ampliacion }
  }
  if (tipo === 'cobertura') return { tipo: 'Cobertura', expediente: docResp ?? eeBaja, badgeClass: ORIGEN_BADGE.cobertura }
  // Motivo desconocido: criterio anterior por documentos.
  if (eeBaja) return { tipo: 'Baja', expediente: eeBaja, badgeClass: ORIGEN_BADGE.alta_por_baja }
  const expCargo = c.concurso?.cargo?.expediente
  if (expCargo) return { tipo: 'Ampliación', expediente: expCargo, badgeClass: ORIGEN_BADGE.ampliacion }
  return { tipo: 'Cobertura', expediente: null, badgeClass: ORIGEN_BADGE.cobertura }
}

// Las 5 etapas del concurso CPH (mismas que el wizard).
const ETAPAS = [
  'Apertura / Autorización',
  'Jurado / Dispo',
  'Inscripción / Examen / OM',
  'IFACS / INSAL',
  'Designación',
] as const

// Mini-stepper de 5 pasos para la columna "Etapa". El paso actual se resalta,
// los anteriores van con check, los siguientes en gris.
// `paso` null = la base no dice en qué paso está (p. ej. suspendido): se marcan como hechos los pasos
// anteriores a `minimo` y ninguno queda resaltado.
function EtapaStepper({ paso, minimo }: PasoConcurso) {
  const actual = paso ?? 0
  const sinPaso = paso === null
  return (
    <div
      className="flex items-center gap-1"
      title={sinPaso ? 'Paso exacto no registrado en la base' : undefined}
    >
      {ETAPAS.map((titulo, idx) => {
        const num = idx + 1
        const completa = sinPaso ? num < (minimo ?? 1) : num < actual
        const esActual = num === actual
        return (
          <span
            key={num}
            title={`${num}. ${titulo}${esActual ? ' (actual)' : completa ? ' ✓' : ''}`}
            className={[
              'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold',
              esActual
                ? 'bg-secondary text-white ring-2 ring-secondary/30'
                : completa
                  ? 'bg-green-500 text-white'
                  : 'bg-gray-200 text-gray-400',
            ].join(' ')}
          >
            {completa ? '✓' : num}
          </span>
        )
      })}
    </div>
  )
}

// Hook de datos por defecto: el listado CPH (GET /api/v1/concursos-cph). La
// bandeja "Gestión de Concursos" (/cargos/concurso) le pasa otro hook (mixto
// CPH+CEETPS) vía la prop `useData` — ver useBandejaGestion.
type UseDataHook = (
  filters: ConcursoCphFilters,
) => {
  data: PaginatedResponse<ConcursoCph> | undefined
  isLoading: boolean
  isFetching: boolean
  isError: boolean
}

// Props de reutilización: `titulo` cambia el encabezado ("Concursos CPH" vs
// "Gestión de Concursos") y `useData` la fuente de datos (CPH-only vs mixta).
// Ambas opcionales con default CPH para no romper el uso original.
export interface ConcursosListaTabProps {
  titulo?: string
  descripcion?: string
  useData?: UseDataHook
  // 'ceetps': misma vista pero sin lo que es solo de CPH (acciones, etiquetas,
  // especialidad, filtros avanzados) y con los estados propios de CEETPS.
  variante?: 'cph' | 'ceetps'
  // 'concurso': muestra eeConcurso (expediente de concurso Etapa 1) como dato
  // principal. 'origen': muestra el expediente de baja/ampliación (default,
  // usado en la bandeja mixta /cargos/concurso donde muchos CPH aún no tienen
  // eeConcurso porque están en Etapa 1).
  columnaRespaldatoria?: 'origen' | 'concurso'
  // true en /concursos/cph: oculta la Etapa 1 del filtro (el backend ya la
  // excluye con soloEtapa1Superada, así que elegirla devolvería siempre vacío).
  ocultarEtapa1?: boolean
  // 'dim': datos de dim_* (bandeja /cargos/concurso): etiquetas sobre dim_etiquetas_concurso, siglas de dim_efectores,
  // filtro rápido CPH/CEETPS y filtros avanzados Carrera/Puesto/Especialidad de los catálogos dim.
  fuente?: 'legacy' | 'dim'
  // /concursos/cph y /concursos/ceetps: la página ya fija el tipo; se ocultan los botones CPH / CEETPS.
  tipoFijo?: 'cph' | 'ceetps'
}

// Tab "Concursos": el listado principal (filtros + tabla + etiquetado masivo).
// Extraído de ConcursosCphPage.tsx (PASO 1b) para poder reutilizarlo tal cual
// en /cargos/concurso. Comportamiento idéntico al original.
export function ConcursosListaTab({
  titulo = 'Concursos CPH',
  descripcion,
  useData = useConcursosCph,
  variante = 'cph',
  columnaRespaldatoria = 'origen',
  ocultarEtapa1 = false,
  fuente = 'legacy',
  tipoFijo,
}: ConcursosListaTabProps = {}) {
  const esCeetps = variante === 'ceetps'
  const esDim = fuente === 'dim'
  const [search, setSearch] = useState('')
  const [especialidad, setEspecialidad] = useState('')
  // Filtro multi-sigla (efector): ids de hospital seleccionados. [] = todas.
  const [hospitalIds, setHospitalIds] = useState<string[]>([])
  const [estado, setEstado] = useState<'' | EstadoConcursoCph | EstadoConcursoCeetps>('')
  const [subEstado, setSubEstado] = useState('')
  // Filtro por ETAPA (1..5 del stepper), reemplaza al viejo filtro por
  // subEstado3. '' = todas. Filtra por sub_estado vía el param `etapa` al back.
  const [etapa, setEtapa] = useState<'' | 1 | 2 | 3 | 4 | 5>('')
  const [origen, setOrigen] = useState<'' | 'baja' | 'ampliacion' | 'retencion' | 'cobertura'>('')
  const [motivoConcurso, setMotivoConcurso] = useState<'' | 'alta_por_baja' | 'nuevo_cargo'>('')
  // Etapa 5: '' = todos, 'true' = con persona / validados, 'false' = sin.
  const [personaOm, setPersonaOm] = useState<'' | 'true' | 'false'>('')
  const [validado, setValidado] = useState<'' | 'true' | 'false'>('')
  const [puesto, setPuesto] = useState('')
  // Id del puesto elegido en el catálogo. Estado SOLO-UI: habilita y alimenta
  // la especialidad dependiente (useEspecialidadesDePuestoId). NO viaja al
  // backend — el back sigue filtrando por `puesto` (nombre string).
  const [puestoCargoId, setPuestoCargoId] = useState('')
  const [conduccion, setConduccion] = useState<'' | 'true' | 'false'>('')
  // Filtros de la bandeja dim_*: tipo rápido (CPH/CEETPS) y catálogos Carrera / Puesto / Especialidad.
  const [tipoRapido, setTipoRapido] = useState<'' | 'cph' | 'ceetps'>('')
  // "Mis efectores": solo los concursos de los efectores asignados al usuario.
  const [misEfectores, setMisEfectores] = useState(false)
  const { data: efectoresMios } = useMisEfectores(esDim)
  const [carreraDim, setCarreraDim] = useState('')
  const [puestoDimId, setPuestoDimId] = useState('')
  const [especialidadDimId, setEspecialidadDimId] = useState('')
  const [etiquetasFiltro, setEtiquetasFiltro] = useState<string[]>([]) // nombres de etiqueta
  // Ordenamiento por fecha. DEFAULT: fecha de expediente, descendente (más
  // reciente primero), alineado con el default del backend.
  const [ordenarPor, setOrdenarPor] = useState<'fecha_ee_concurso' | 'fecha_baja'>(
    'fecha_ee_concurso',
  )
  const [orden, setOrden] = useState<'asc' | 'desc'>('desc')
  // Rangos de fecha (YYYY-MM-DD), independientes: baja y expediente de concurso.
  const [fechaBajaDesde, setFechaBajaDesde] = useState('')
  const [fechaBajaHasta, setFechaBajaHasta] = useState('')
  const [fechaEeConcursoDesde, setFechaEeConcursoDesde] = useState('')
  const [fechaEeConcursoHasta, setFechaEeConcursoHasta] = useState('')
  const [detalle, setDetalle] = useState<ConcursoCph | null>(null)
  const [page, setPage] = useState(1)
  const [showFlujo, setShowFlujo] = useState(false)
  const [conFaltantes, setConFaltantes] = useState(false)
  const [importando, setImportando] = useState(false)
  const [menuAcciones, setMenuAcciones] = useState(false)
  const menuAccionesRef = useRef<HTMLDivElement>(null)
  const [drawerAvanzado, setDrawerAvanzado] = useState(false)
  const [importResult, setImportResult] = useState<{
    total: number
    actualizados: number
    creados: number
    noEncontrados: number
  } | null>(null)
  const searchDebounced = useDebounce(search, 300)
  const especialidadDebounced = useDebounce(especialidad, 300)
  const puestoDebounced = useDebounce(puesto, 300)

  // ── Etiquetado masivo ──
  const [modoSeleccion, setModoSeleccion] = useState(false)
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set())
  const [etiquetaMasiva, setEtiquetaMasiva] = useState('') // nombre elegido o nuevo
  const [aplicandoMasivo, setAplicandoMasivo] = useState(false)
  const { data: catalogoEtiquetas = [] } = useEtiquetas()
  const asignarEtiqueta = useAsignarEtiqueta()
  const crearEtiqueta = useCrearEtiqueta()
  const { toast, ToastUI } = useToast()

  useEffect(() => {
    if (!menuAcciones) return
    function handleClickOutside(e: MouseEvent) {
      if (menuAccionesRef.current && !menuAccionesRef.current.contains(e.target as Node)) {
        setMenuAcciones(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuAcciones])

  async function handleImportarCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImportando(true)
    setImportResult(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await apiClient.post('/api/v1/concursos-cph/importar-csv', form)
      setImportResult(res.data.data)
    } catch {
      toast.error('Error al importar el archivo')
    } finally {
      setImportando(false)
      e.target.value = ''
    }
  }

  const filters: ConcursoCphFilters & FiltrosDim = {
    page,
    limit: LIMIT,
    ...(searchDebounced && { search: searchDebounced }),
    ...(especialidadDebounced && { especialidad: especialidadDebounced }),
    ...(puestoDebounced && { puesto: puestoDebounced }),
    ...(conduccion && { conduccion: conduccion === 'true' }),
    ...(esDim && tipoRapido && { tipo: tipoRapido }),
    ...(esDim && misEfectores && { misEfectores: true }),
    ...(esDim && carreraDim && { carrera: carreraDim }),
    ...(esDim && puestoDimId && { tipoCargoId: Number(puestoDimId) }),
    ...(esDim && especialidadDimId && { especialidadId: Number(especialidadDimId) }),
    ...(hospitalIds.length && { hospitalIds: hospitalIds.join(',') }),
    ...(estado && { estado: estado as EstadoConcursoCph }),
    ...(subEstado && { subEstado }),
    ...(etapa !== '' && { etapa }),
    ...(origen && { origen }),
    // motivoConcurso se mapea a origen para que useBandejaGestionDim lo convierta
    // a motivoOrigen en el backend dim. En el backend legacy se ignora (no existe
    // ese filtro en concursos-cph.service), pero no rompe nada.
    ...(motivoConcurso === 'alta_por_baja' && !origen && { origen: 'baja' as const }),
    ...(motivoConcurso === 'nuevo_cargo'   && !origen && { origen: 'ampliacion' as const }),
    ...(conFaltantes && { conFaltantes: true }),
    ...(personaOm && { personaOm: personaOm === 'true' }),
    ...(validado && { validado: validado === 'true' }),
    ordenarPor,
    orden,
    ...(fechaBajaDesde && { fechaBajaDesde }),
    ...(fechaBajaHasta && { fechaBajaHasta }),
    ...(fechaEeConcursoDesde && { fechaEeConcursoDesde }),
    ...(fechaEeConcursoHasta && { fechaEeConcursoHasta }),
    ...(etiquetasFiltro.length && {
      etiquetaIds: etiquetasFiltro
        .map((nombre) => catalogoEtiquetas.find((e) => e.nombre === nombre)?.id)
        .filter((x): x is string => !!x)
        .join(','),
    }),
  }

  const { data, isLoading, isFetching, isError } = useData(filters)
  const { data: hospitales } = useHospitales()
  const { data: catalogosDim } = useConcursosDimCatalogos(esDim)
  // Puestos y especialidades de los catálogos dim, acotados por la carrera / el puesto elegidos.
  const puestosDim = (catalogosDim?.puestos ?? []).filter((p) => !carreraDim || p.codigoRegistro === carreraDim)
  const especialidadesDim = (catalogosDim?.especialidades ?? []).filter((e) =>
    puestoDimId ? e.tipoCargoid === Number(puestoDimId) : puestosDim.some((p) => p.id === e.tipoCargoid),
  )

  // Catálogo de puestos CPH para el autocompletar del filtro "Puesto".
  // Se acota al escalafón CPH (igual que el wizard y FiltrosCatalogo): sin
  // escalafonId el hook no trae nada (query enabled: !!escalafonId).
  const { data: escalafones = [] } = useEscalafones(true)
  // Match flexible del escalafón CPH. El nombre en la BD depende del estado de la base: "Nueva Carrera
  // Prof. Hosp" (código 22, base actual) o "Nueva Carrera Profesional Hospitalaria" (código 37, base nueva).
  // Primero por código/nombre conocido (esEscalafonCph); si no, se normaliza (minúsculas + sin acentos) y se
  // busca por "prof"+"hosp" o "cph" para no depender del texto exacto y evitar el "Catálogo no disponible".
  const normEsc = (s: string) =>
    (s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const escalafonCphId = escalafones.find((e) => {
    if (esEscalafonCph(e)) return true
    const n = normEsc(e.nombre)
    return (n.includes('prof') && n.includes('hosp')) || n.includes('cph')
  })?.id
  const { data: puestosCatalogoTodos = [] } = usePuestosCargoNormalizados(escalafonCphId || undefined)
  const puestosCatalogo = sinPuestoSinEspecificar(puestosCatalogoTodos)
  // Especialidades del puesto EXACTO por id (preferido en filtros: evita el bug
  // de puestos homónimos). Alimenta el combo de Especialidad dependiente.
  const { data: especialidadesPuesto = [] } = useEspecialidadesDePuestoId(
    puestoCargoId || undefined,
  )

  function resetPage<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v)
      setPage(1)
    }
  }

  const filasVisibles = data?.data ?? []
  const todasSeleccionadas =
    filasVisibles.length > 0 && filasVisibles.every((c) => seleccionados.has(c.id))

  function toggleSeleccion(id: string) {
    setSeleccionados((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleTodas() {
    setSeleccionados((prev) => {
      if (filasVisibles.every((c) => prev.has(c.id))) {
        // deseleccionar solo las visibles
        const next = new Set(prev)
        filasVisibles.forEach((c) => next.delete(c.id))
        return next
      }
      const next = new Set(prev)
      filasVisibles.forEach((c) => next.add(c.id))
      return next
    })
  }

  function salirModoSeleccion() {
    setModoSeleccion(false)
    setSeleccionados(new Set())
    setEtiquetaMasiva('')
  }

  // Aplica la etiqueta elegida (existente por nombre, o nueva) a todos los
  // concursos seleccionados. Crea la etiqueta si el nombre no existe.
  async function aplicarEtiquetaMasiva() {
    const nombre = etiquetaMasiva.trim()
    const ids = [...seleccionados]
    if (!nombre || ids.length === 0) return
    setAplicandoMasivo(true)
    try {
      const existente = catalogoEtiquetas.find(
        (e) => e.nombre.toLowerCase() === nombre.toLowerCase(),
      )
      const etiquetaId = existente ? existente.id : (await crearEtiqueta.mutateAsync({ nombre })).id
      let ok = 0
      let status: number | undefined
      for (const entidadId of ids) {
        try {
          await asignarEtiqueta.mutateAsync({
            etiquetaId,
            entidad: entidadEtiqueta(esDim, esCeetps),
            entidadId,
          })
          ok++
        } catch (e) {
          // sigue con los demás
          status = (e as { response?: { status?: number } }).response?.status
        }
      }
      const resultado = resultadoEtiquetado(nombre, ok, ids.length, status)
      if (resultado.ok) {
        toast.success(resultado.texto)
        salirModoSeleccion()
      } else {
        // La selección queda, para poder reintentar.
        toast.error(resultado.texto)
      }
    } catch {
      toast.error('No se pudo aplicar la etiqueta')
    } finally {
      setAplicandoMasivo(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-primary text-xl font-bold text-gray-900">{titulo}</h1>
            {descripcion && <p className="text-sm text-gray-500">{descripcion}</p>}
          </div>
          <div className="relative" ref={menuAccionesRef}>
            <button
              onClick={() => setMenuAcciones((v) => !v)}
              className={`btn-outline text-sm ${
                conFaltantes || modoSeleccion
                  ? 'bg-secondary/10 border-secondary text-secondary font-semibold'
                  : ''
              }`}
            >
              ⚙ Acciones ▾
            </button>
            {menuAcciones && (
              <div className="absolute right-0 z-50 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                {!esCeetps && (
                  <label
                    className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50 cursor-pointer ${
                      importando ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    {importando ? '…' : '↑'} {importando ? 'Importando...' : 'Importar CSV'}
                    <input
                      type="file"
                      accept=".csv"
                      className="hidden"
                      onChange={(e) => {
                        handleImportarCsv(e)
                        setMenuAcciones(false)
                      }}
                      disabled={importando}
                    />
                  </label>
                )}
                <button
                  onClick={() => {
                    setShowFlujo(true)
                    setMenuAcciones(false)
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  📋 Flujo del concurso
                </button>
                {!esCeetps && (
                  <button
                    onClick={() => {
                      setConFaltantes((v) => !v)
                      setPage(1)
                      setMenuAcciones(false)
                    }}
                    className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${
                      conFaltantes ? 'text-warning font-semibold' : 'text-gray-700'
                    }`}
                  >
                    ⚠️ {conFaltantes ? 'Quitar filtro: con documentación faltante' : 'Con documentación faltante'}
                  </button>
                )}
                <button
                  onClick={() => {
                    if (modoSeleccion) salirModoSeleccion()
                    else setModoSeleccion(true)
                    setMenuAcciones(false)
                  }}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${
                    modoSeleccion ? 'text-secondary font-semibold' : 'text-gray-700'
                  }`}
                >
                  🏷️ {modoSeleccion ? 'Cancelar selección' : 'Etiquetar varios'}
                </button>
              </div>
            )}
          </div>
        </div>
        {importResult && (
          <div className="text-sm bg-green-50 border border-green-200 rounded px-3 py-2 text-green-800">
            Importación completada — {importResult.actualizados} actualizados,{' '}
            {importResult.creados} creados, {importResult.noEncontrados} no encontrados de{' '}
            {importResult.total} filas.
          </div>
        )}

        {modoSeleccion && (
          <div className="flex flex-wrap items-center gap-3 bg-secondary/5 border border-secondary/30 rounded px-3 py-2">
            <span className="text-sm font-medium text-gray-700">
              {seleccionados.size} concurso(s) seleccionado(s)
            </span>
            <input
              type="text"
              list="etiquetas-masivo"
              value={etiquetaMasiva}
              onChange={(e) => setEtiquetaMasiva(e.target.value)}
              placeholder="Etiqueta a aplicar (existente o nueva)"
              className="h-9 px-3 border border-gray-300 rounded text-sm min-w-[240px] focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
            />
            <datalist id="etiquetas-masivo">
              {catalogoEtiquetas.map((e) => (
                <option key={e.id} value={e.nombre} />
              ))}
            </datalist>
            <button
              onClick={aplicarEtiquetaMasiva}
              disabled={aplicandoMasivo || seleccionados.size === 0 || !etiquetaMasiva.trim()}
              className="btn-primary text-sm disabled:opacity-50"
            >
              {aplicandoMasivo ? 'Aplicando...' : 'Aplicar etiqueta'}
            </button>
            <span className="text-xs text-gray-500">
              Tip: podés usar el filtro y "Seleccionar todos" para etiquetar por lote.
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            placeholder="Buscar por expediente de concurso o de baja, persona que ocupaba el cargo o persona designada..."
            value={search}
            onChange={(e) => resetPage(setSearch)(e.target.value)}
            className="h-10 px-3 border border-gray-300 rounded flex-1 min-w-[240px] focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          />
          {/* Multi-sigla: varios efectores a la vez (OR/IN). El value guarda
              ids de hospital; formatOption muestra "SIGLA — Nombre". Sin
              selección muestra "Todas las siglas"; con selección el propio
              componente agrega el conteo ("Todas las siglas (3)"). */}
          <MultiSelectDropdown
            label="Todas las siglas"
            value={hospitalIds}
            options={esDim ? (catalogosDim?.efectores.map((e) => e.sigla) ?? []) : (hospitales?.map((h) => h.id) ?? [])}
            onChange={resetPage(setHospitalIds)}
            className="min-w-[220px]"
            formatOption={(id) => {
              if (esDim) {
                const e = catalogosDim?.efectores.find((x) => x.sigla === id)
                return e?.nombre ? `${e.sigla} — ${e.nombre}` : id
              }
              const h = hospitales?.find((x) => x.id === id)
              return h ? hospitalLabel(h) : id
            }}
          />
        </div>

        {/* Filtro rápido por estado (4 botones) + filtros avanzados */}
        <div className="flex flex-wrap items-center gap-2">
          {esDim && (
            <button
              type="button"
              onClick={() => resetPage(setMisEfectores)(!misEfectores)}
              aria-pressed={misEfectores}
              disabled={!efectoresMios?.length}
              title={efectoresMios?.length ? `Tus efectores: ${efectoresMios.join(', ')}` : 'No tenés efectores asignados'}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                misEfectores
                  ? 'bg-navy text-white border-navy'
                  : 'bg-white text-gray-700 border-gray-400 hover:border-navy hover:text-navy'
              }`}
            >
              Mis efectores{efectoresMios?.length ? ` (${efectoresMios.length})` : ''}
            </button>
          )}
          {esDim && !tipoFijo &&
            (['cph', 'ceetps'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => resetPage(setTipoRapido)(tipoRapido === t ? '' : t)}
                aria-pressed={tipoRapido === t}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  tipoRapido === t
                    ? 'bg-primary text-white border-primary'
                    : 'bg-white text-gray-700 border-gray-400 hover:border-primary hover:text-primary'
                }`}
              >
                {t === 'cph' ? 'CPH' : 'CEETPS'}
              </button>
            ))}
          {(esCeetps ? ESTADOS_DIM_CEETPS : Object.values(EstadoConcursoCph)).map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => resetPage(setEstado)(estado === e ? '' : (e as EstadoConcursoCph))}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                estado === e
                  ? 'bg-secondary text-white border-secondary'
                  : 'bg-white text-gray-600 border-gray-300 hover:border-secondary hover:text-secondary'
              }`}
            >
              {estadoLabel(e)}
            </button>
          ))}
          {/* Ordenamiento por fecha: columna + dirección (default fecha de
              expediente, más reciente primero). */}
          <div className="flex items-center gap-2 ml-auto">
            <label className="text-xs font-semibold text-gray-500 whitespace-nowrap">
              Ordenar por
            </label>
            <select
              value={ordenarPor}
              onChange={(e) =>
                resetPage(setOrdenarPor)(e.target.value as 'fecha_ee_concurso' | 'fecha_baja')
              }
              aria-label="Ordenar por fecha"
              className="h-8 px-2 border border-gray-300 rounded text-xs focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
            >
              <option value="fecha_ee_concurso">Fecha de expediente</option>
              <option value="fecha_baja">Fecha de baja</option>
            </select>
            <select
              value={orden}
              onChange={(e) => resetPage(setOrden)(e.target.value as 'asc' | 'desc')}
              aria-label="Dirección del orden"
              className="h-8 px-2 border border-gray-300 rounded text-xs focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
            >
              <option value="desc">Más reciente primero</option>
              <option value="asc">Más antiguo primero</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => setDrawerAvanzado(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-gray-300 text-gray-600 hover:border-secondary hover:text-secondary transition-colors"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L13 10.414V17a1 1 0 01-.553.894l-4 2A1 1 0 017 19v-8.586L3.293 6.707A1 1 0 013 6V3z"
                clipRule="evenodd"
              />
            </svg>
            Filtros avanzados
            {(etapa !== '' ||
              motivoConcurso ||
              (!esCeetps && (subEstado || origen || personaOm || validado || puesto || conduccion)) ||
              fechaBajaDesde ||
              fechaBajaHasta ||
              fechaEeConcursoDesde ||
              fechaEeConcursoHasta ||
              etiquetasFiltro.length > 0 ||
              carreraDim ||
              puestoDimId ||
              especialidadDimId) && (
              <span className="bg-secondary/20 text-secondary text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                {[
                  etapa !== '',
                  motivoConcurso,
                  ...(!esCeetps ? [subEstado, origen, personaOm, validado, puesto, conduccion] : []),
                  fechaBajaDesde,
                  fechaBajaHasta,
                  fechaEeConcursoDesde,
                  fechaEeConcursoHasta,
                  carreraDim,
                  puestoDimId,
                  especialidadDimId,
                ].filter(Boolean).length + (etiquetasFiltro.length > 0 ? 1 : 0)}
              </span>
            )}
          </button>
        </div>

        {/* Burbujas de filtros aplicados */}
        {(() => {
          const origenLabel: Record<string, string> = {
            baja: 'Baja',
            ampliacion: 'Ampliación',
            cobertura: 'Cobertura de dotación',
          }
          const chips: { label: string; onClear: () => void }[] = []
          if (searchDebounced)
            chips.push({ label: `Búsqueda: "${searchDebounced}"`, onClear: () => setSearch('') })
          if (especialidadDebounced)
            chips.push({
              label: `Especialidad: "${especialidadDebounced}"`,
              onClear: () => setEspecialidad(''),
            })
          if (puestoDebounced)
            chips.push({
              label: `Puesto: "${puestoDebounced}"`,
              onClear: () => {
                setPuesto('')
                setPuestoCargoId('')
                setEspecialidad('')
              },
            })
          if (misEfectores)
            chips.push({ label: `Mis efectores: ${(efectoresMios ?? []).join(', ')}`, onClear: () => resetPage(setMisEfectores)(false) })
          if (tipoRapido)
            chips.push({ label: `Tipo: ${tipoRapido === 'cph' ? 'CPH' : 'CEETPS'}`, onClear: () => resetPage(setTipoRapido)('') })
          if (carreraDim)
            chips.push({
              label: `Carrera: ${catalogosDim?.carreras.find((x) => x.codigoRegistro === carreraDim)?.litCodReg ?? carreraDim}`,
              onClear: () => {
                setPuestoDimId('')
                setEspecialidadDimId('')
                resetPage(setCarreraDim)('')
              },
            })
          if (puestoDimId)
            chips.push({
              label: `Puesto: ${capitalizar(catalogosDim?.puestos.find((x) => String(x.id) === puestoDimId)?.nombre) || puestoDimId}`,
              onClear: () => {
                setEspecialidadDimId('')
                resetPage(setPuestoDimId)('')
              },
            })
          if (especialidadDimId)
            chips.push({
              label: `Especialidad: ${capitalizar(catalogosDim?.especialidades.find((x) => String(x.id) === especialidadDimId)?.nombre) || especialidadDimId}`,
              onClear: () => resetPage(setEspecialidadDimId)(''),
            })
          if (conduccion)
            chips.push({
              label: conduccion === 'true' ? 'Cargo de conducción' : 'Cargo de ejecución',
              onClear: () => resetPage(setConduccion)(''),
            })
          // Un chip por sigla seleccionada; se puede quitar individualmente.
          hospitalIds.forEach((id) => {
            const h = hospitales?.find((x) => x.id === id)
            chips.push({
              label: `Sigla: ${esDim ? id : h ? hospitalLabel(h) : id}`,
              onClear: () => resetPage(setHospitalIds)(hospitalIds.filter((x) => x !== id)),
            })
          })
          if (estado)
            chips.push({
              label: `Estado: ${estadoLabel(estado)}`,
              onClear: () => resetPage(setEstado)(''),
            })
          if (subEstado)
            chips.push({
              label: `Sub-estado: ${subEstadoLabel(subEstado)}`,
              onClear: () => resetPage(setSubEstado)(''),
            })
          if (etapa !== '')
            chips.push({
              label: `Etapa: ${ETAPAS[etapa - 1]}`,
              onClear: () => resetPage(setEtapa)(''),
            })
          if (motivoConcurso)
            chips.push({
              label: `Motivo: ${motivoConcurso === 'alta_por_baja' ? 'Alta por baja' : 'Nuevo cargo'}`,
              onClear: () => resetPage(setMotivoConcurso)(''),
            })
          if (origen)
            chips.push({
              label: `Respaldatoria: ${origenLabel[origen]}`,
              onClear: () => resetPage(setOrigen)('' as '' | 'baja' | 'ampliacion' | 'cobertura'),
            })
          if (conFaltantes)
            chips.push({
              label: 'Con documentación faltante',
              onClear: () => {
                setConFaltantes(false)
                setPage(1)
              },
            })
          if (personaOm)
            chips.push({
              label:
                personaOm === 'true'
                  ? 'Con persona del orden de mérito'
                  : 'Sin persona del orden de mérito',
              onClear: () => resetPage(setPersonaOm)(''),
            })
          if (validado)
            chips.push({
              label: validado === 'true' ? 'Validados' : 'Sin validar',
              onClear: () => resetPage(setValidado)(''),
            })
          if (fechaBajaDesde || fechaBajaHasta)
            chips.push({
              label: `Fecha de baja: ${fechaBajaDesde || '…'} → ${fechaBajaHasta || '…'}`,
              onClear: () => {
                resetPage(setFechaBajaDesde)('')
                setFechaBajaHasta('')
              },
            })
          if (fechaEeConcursoDesde || fechaEeConcursoHasta)
            chips.push({
              label: `Fecha de carga: ${fechaEeConcursoDesde || '…'} → ${fechaEeConcursoHasta || '…'}`,
              onClear: () => {
                resetPage(setFechaEeConcursoDesde)('')
                setFechaEeConcursoHasta('')
              },
            })
          if (etiquetasFiltro.length > 0)
            chips.push({
              label: `Etiquetas: ${etiquetasFiltro.join(', ')}`,
              onClear: () => resetPage(setEtiquetasFiltro)([]),
            })
          if (chips.length === 0) return null
          return (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-gray-400">Filtros:</span>
              {chips.map((c) => (
                <span
                  key={c.label}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary/10 px-2.5 py-0.5 text-xs text-secondary"
                >
                  {c.label}
                  <button
                    type="button"
                    onClick={c.onClear}
                    className="leading-none opacity-70 hover:opacity-100"
                    aria-label={`Quitar filtro ${c.label}`}
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setEspecialidad('')
                  setHospitalIds([])
                  setEstado('')
                  setSubEstado('')
                  setEtapa('')
                  setOrigen('')
                  setMotivoConcurso('')
                  setConFaltantes(false)
                  setPersonaOm('')
                  setValidado('')
                  setPuesto('')
                  setPuestoCargoId('')
                  setConduccion('')
                  setFechaBajaDesde('')
                  setFechaBajaHasta('')
                  setFechaEeConcursoDesde('')
                  setFechaEeConcursoHasta('')
                  setEtiquetasFiltro([])
                  setTipoRapido('')
                  setCarreraDim('')
                  setPuestoDimId('')
                  setEspecialidadDimId('')
                  setPage(1)
                }}
                className="text-xs text-gray-500 underline hover:text-gray-700"
              >
                Limpiar todo
              </button>
            </div>
          )
        })()}
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando concursos...</p>}
        {isError && (
          <p className="p-6 text-sm text-danger">No se pudo cargar el listado de concursos.</p>
        )}

        {!isLoading && !isError && data && (
          <>
            {data.data.length === 0 && (
              <p className="p-6 text-sm text-gray-400 text-center">
                Sin resultados para los filtros aplicados.
              </p>
            )}

            {data.data.length > 0 && (
              <div className="overflow-x-auto">
                <table className={`w-full text-sm ${isFetching ? 'opacity-60' : ''}`}>
                  <thead className="bg-navy text-white text-left">
                    <tr>
                      {modoSeleccion && (
                        <th className="px-3 py-3 font-semibold w-8">
                          <input
                            type="checkbox"
                            checked={todasSeleccionadas}
                            onChange={toggleTodas}
                            aria-label="Seleccionar todos los visibles"
                            className="h-4 w-4 cursor-pointer align-middle"
                          />
                        </th>
                      )}
                      <th className="px-3 py-3 font-semibold w-8" title="Estado" />
                      <th className="px-4 py-3 font-semibold">Motivo</th>
                      <th className="px-4 py-3 font-semibold">
                        {columnaRespaldatoria === 'concurso' ? 'Expediente de concurso' : 'Respaldatoria'}
                      </th>
                      <th className="px-4 py-3 font-semibold">Puesto</th>
                      <th className="px-4 py-3 font-semibold">Especialidad</th>
                      <th className="px-4 py-3 font-semibold">Hospital</th>
                      <th className="px-4 py-3 font-semibold">Repartición</th>
                      <th className="px-4 py-3 font-semibold">Etapa</th>
                      <th className="px-4 py-3 font-semibold">Sub-estado</th>
                      <th className="px-4 py-3 font-semibold">Etiquetas</th>
                      <th className="px-4 py-3 font-semibold" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.data.map((c) => {
                      return (
                        <tr key={c.id} className="hover:bg-gray-50">
                          {modoSeleccion && (
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={seleccionados.has(c.id)}
                                onChange={() => toggleSeleccion(c.id)}
                                aria-label={`Seleccionar concurso ${c.eeConcurso ?? c.id}`}
                                className="h-4 w-4 cursor-pointer align-middle"
                              />
                            </td>
                          )}
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block h-2.5 w-2.5 rounded-full ${semaforoClass(c)}`}
                              title={semaforoLabel(c)}
                              aria-label={semaforoLabel(c)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            {(() => {
                              const t = tipoOrigenConcurso(c.concurso?.motivoConcurso)
                              if (!t) return <span className="text-gray-300">—</span>
                              return <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${ORIGEN_BADGE[t]}`}>{ORIGEN_LABEL[t]}</span>
                            })()}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {/* Solo el documento, tal como está registrado. En la vista de concursos: el EE de concurso. */}
                            <span className="font-mono text-gray-700 whitespace-nowrap">
                              {columnaRespaldatoria === 'concurso'
                                ? (c.eeConcurso?.trim() || '')
                                : (respaldatoria(c).expediente ?? '')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-600 text-xs">
                            {capitalizar(c.puestoSolicitado ?? c.concurso?.cargo?.literalPuesto) || '—'}
                          </td>
                          <td className="px-4 py-3 text-gray-600 text-xs">
                            {capitalizar(
                              c.especialidadSolicitada ??
                                c.concurso?.cargo?.especialidadLegacy ??
                                c.concurso?.cargo?.especialidad,
                            ) || '—'}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{c.hospital?.sigla ?? '—'}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs">
                            {capitalizar(c.concurso?.cargo?.descripcionRepa ?? c.concurso?.cargo?.codigoRepa) || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <EtapaStepper
                              {...(esDim
                                ? pasoConcurso({
                                    tipo: (c as ConcursoCph & { tipoConcurso?: string }).tipoConcurso,
                                    subEstado: c.subEstado,
                                    etapa: (c as ConcursoCph & { etapa?: number | null }).etapa,
                                  })
                                : { paso: (c as ConcursoCph & { etapa?: number }).etapa ?? etapaActual(c.subEstado) })}
                            />
                          </td>
                          <td className="px-4 py-3 text-gray-600">{subEstadoLabel(c.subEstado)}</td>
                          <td className="px-4 py-3">
                            <EtiquetasControl
                              entidad={entidadEtiqueta(esDim, esCeetps)}
                              entidadId={esDim ? (c.concursoId ?? c.id) : c.id}
                              asignadas={c.etiquetas ?? []}
                              variant="compacto"
                            />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => setDetalle(c)}
                                title="Ver más información"
                                aria-label="Ver más información"
                                className="btn-outline px-2 text-secondary"
                              >
                                ⓘ
                              </button>
                              <Link to={concursoDetalleHref(c, ocultarEtapa1)} className="btn-outline">
                                Ver
                              </Link>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {data.meta.pages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
                <span>
                  Página {data.meta.page} de {data.meta.pages} — {data.meta.total} en total
                </span>
                <div className="flex gap-2">
                  <button
                    className="btn-outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Anterior
                  </button>
                  <button
                    className="btn-outline"
                    disabled={page >= data.meta.pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {showFlujo && <FlujoConcursoModal onClose={() => setShowFlujo(false)} />}
      {detalle && <DetalleConcursoModal concurso={detalle} variante={variante} enModuloConcursos={ocultarEtapa1} onClose={() => setDetalle(null)} />}

      {/* Drawer de filtros avanzados — mismo patrón visual que /dotacion */}
      {drawerAvanzado && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawerAvanzado(false)} />
          <div className="relative bg-white w-full max-w-sm h-full shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <h2 className="font-primary text-base font-bold text-gray-900">
                Filtros avanzados
              </h2>
              <button
                onClick={() => setDrawerAvanzado(false)}
                className="text-gray-400 hover:text-gray-700 text-xl leading-none"
              >
                ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Motivo
                </p>
                <select
                  value={motivoConcurso}
                  onChange={(e) => resetPage(setMotivoConcurso)(e.target.value as '' | 'alta_por_baja' | 'nuevo_cargo')}
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todos los motivos</option>
                  <option value="alta_por_baja">Alta por baja</option>
                  <option value="nuevo_cargo">Nuevo cargo</option>
                </select>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Etiquetas
                </p>
                <MultiSelectDropdown
                  label="Etiquetas"
                  value={etiquetasFiltro}
                  options={catalogoEtiquetas.map((et) => et.nombre)}
                  onChange={(v) => resetPage(setEtiquetasFiltro)(v)}
                  className="w-full"
                />
              </section>

              {!esCeetps && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Sub-estado
                </p>
                <select
                  value={subEstado}
                  onChange={(e) => resetPage(setSubEstado)(e.target.value)}
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todos los sub-estados</option>
                  {SUB_ESTADO_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </section>
              )}

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Etapa
                </p>
                <select
                  value={etapa}
                  onChange={(e) =>
                    resetPage(setEtapa)(e.target.value === '' ? '' : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5))
                  }
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todas las etapas</option>
                  {ETAPAS.map((nombre, i) => {
                    const num = i + 1
                    if (ocultarEtapa1 && num === 1) return null
                    return (
                      <option key={num} value={num}>
                        {num}. {nombre}
                      </option>
                    )
                  })}
                </select>
              </section>

              {!esCeetps && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Documentación respaldatoria
                </p>
                <select
                  value={origen}
                  onChange={(e) =>
                    resetPage(setOrigen)(e.target.value as '' | 'baja' | 'ampliacion' | 'retencion' | 'cobertura')
                  }
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Toda respaldatoria</option>
                  <option value="baja">Baja</option>
                  <option value="ampliacion">Ampliación</option>
                  <option value="retencion">Retención de cargo</option>
                  <option value="cobertura">Cobertura de dotación</option>
                </select>
              </section>
              )}

              {!esCeetps && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Persona del orden de mérito
                </p>
                <select
                  value={personaOm}
                  onChange={(e) =>
                    resetPage(setPersonaOm)(e.target.value as '' | 'true' | 'false')
                  }
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todos</option>
                  <option value="true">Con persona elegida</option>
                  <option value="false">Sin persona elegida</option>
                </select>
              </section>
              )}

              {!esCeetps && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Validado contra el padrón
                </p>
                <select
                  value={validado}
                  onChange={(e) =>
                    resetPage(setValidado)(e.target.value as '' | 'true' | 'false')
                  }
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todos</option>
                  <option value="true">Validados</option>
                  <option value="false">Sin validar</option>
                </select>
              </section>
              )}

              {!esCeetps && !esDim && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Puesto
                </p>
                <ComboBuscable
                  modo="unico"
                  label=""
                  options={puestosCatalogo.map((p) => ({ value: p.nombre, label: capitalizar(p.nombre) }))}
                  selected={puesto ? [puesto] : []}
                  onChange={(v) => {
                    const nombre = v[0] ?? ''
                    resetPage(setPuesto)(nombre)
                    setPuestoCargoId(puestosCatalogo.find((p) => p.nombre === nombre)?.id ?? '')
                    resetPage(setEspecialidad)('')
                  }}
                  placeholder={escalafonCphId ? 'Buscar puesto…' : 'Catálogo no disponible'}
                  disabled={!escalafonCphId}
                />
              </section>
              )}

              {!esCeetps && !esDim && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Especialidad del puesto
                </p>
                <ComboBuscable
                  modo="unico"
                  label=""
                  options={especialidadesPuesto.map((e) => ({ value: e.nombre, label: capitalizar(e.nombre) }))}
                  selected={especialidad ? [especialidad] : []}
                  onChange={(v) => resetPage(setEspecialidad)(v[0] ?? '')}
                  placeholder={
                    !puestoCargoId
                      ? 'Elegí un puesto primero'
                      : especialidadesPuesto.length === 0
                        ? 'El puesto no tiene especialidades'
                        : 'Todas las especialidades'
                  }
                  disabled={!puestoCargoId || especialidadesPuesto.length === 0}
                />
              </section>
              )}

              {esDim && (
                <>
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Carrera
                </p>
                <ComboBuscable
                  modo="unico"
                  label=""
                  options={(catalogosDim?.carreras ?? []).map((x) => ({ value: x.codigoRegistro, label: capitalizar(x.litCodReg) }))}
                  selected={carreraDim ? [carreraDim] : []}
                  onChange={(v) => {
                    setPuestoDimId('')
                    setEspecialidadDimId('')
                    resetPage(setCarreraDim)(v[0] ?? '')
                  }}
                  placeholder="Todas las carreras"
                />
              </section>
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Puesto
                </p>
                <ComboBuscable
                  modo="unico"
                  label=""
                  options={puestosDim.map((x) => ({ value: String(x.id), label: capitalizar(x.nombre) }))}
                  selected={puestoDimId ? [puestoDimId] : []}
                  onChange={(v) => {
                    setEspecialidadDimId('')
                    resetPage(setPuestoDimId)(v[0] ?? '')
                  }}
                  placeholder="Todos los puestos"
                />
              </section>
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Especialidad
                </p>
                <ComboBuscable
                  modo="unico"
                  label=""
                  options={especialidadesDim.map((x) => ({ value: String(x.id), label: capitalizar(x.nombre) }))}
                  selected={especialidadDimId ? [especialidadDimId] : []}
                  onChange={(v) => resetPage(setEspecialidadDimId)(v[0] ?? '')}
                  placeholder="Todas las especialidades"
                />
              </section>
                </>
              )}
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Fecha de baja
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[11px] text-gray-500 mb-1">Desde</span>
                    <input
                      type="date"
                      value={fechaBajaDesde}
                      onChange={(e) => resetPage(setFechaBajaDesde)(e.target.value)}
                      className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-gray-500 mb-1">Hasta</span>
                    <input
                      type="date"
                      value={fechaBajaHasta}
                      onChange={(e) => resetPage(setFechaBajaHasta)(e.target.value)}
                      className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                    />
                  </label>
                </div>
              </section>

              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Fecha de carga del concurso
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[11px] text-gray-500 mb-1">Desde</span>
                    <input
                      type="date"
                      value={fechaEeConcursoDesde}
                      onChange={(e) => resetPage(setFechaEeConcursoDesde)(e.target.value)}
                      className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-gray-500 mb-1">Hasta</span>
                    <input
                      type="date"
                      value={fechaEeConcursoHasta}
                      onChange={(e) => resetPage(setFechaEeConcursoHasta)(e.target.value)}
                      className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                    />
                  </label>
                </div>
              </section>

              {!esCeetps && (
              <section>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Tipo de cargo
                </p>
                <select
                  value={conduccion}
                  onChange={(e) =>
                    resetPage(setConduccion)(e.target.value as '' | 'true' | 'false')
                  }
                  className="w-full h-10 px-3 border border-gray-300 rounded text-sm focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
                >
                  <option value="">Todos</option>
                  <option value="true">Conducción (jefaturas/dirección)</option>
                  <option value="false">Ejecución</option>
                </select>
              </section>
              )}
            </div>

            <div className="px-4 py-3 border-t border-gray-200 flex gap-2">
              {(subEstado ||
                etapa !== '' ||
                motivoConcurso ||
                origen ||
                personaOm ||
                validado ||
                puesto ||
                conduccion ||
                fechaBajaDesde ||
                fechaBajaHasta ||
                fechaEeConcursoDesde ||
                fechaEeConcursoHasta ||
                carreraDim ||
                puestoDimId ||
                especialidadDimId ||
                etiquetasFiltro.length > 0) && (
                <button
                  onClick={() => {
                    resetPage(setSubEstado)('')
                    resetPage(setEtapa)('')
                    resetPage(setMotivoConcurso)('')
                    resetPage(setOrigen)('')
                    resetPage(setPersonaOm)('')
                    resetPage(setValidado)('')
                    resetPage(setPuesto)('')
                    setPuestoCargoId('')
                    resetPage(setEspecialidad)('')
                    resetPage(setConduccion)('')
                    resetPage(setFechaBajaDesde)('')
                    setFechaBajaHasta('')
                    resetPage(setFechaEeConcursoDesde)('')
                    setFechaEeConcursoHasta('')
                    resetPage(setEtiquetasFiltro)([])
                    setCarreraDim('')
                    setPuestoDimId('')
                    setEspecialidadDimId('')
                  }}
                  className="flex-1 btn-outline text-danger border-danger hover:bg-danger/5"
                >
                  Limpiar filtros
                </button>
              )}
              <button onClick={() => setDrawerAvanzado(false)} className="flex-1 btn-primary">
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {ToastUI}
    </div>
  )
}

// Modal de detalle: muestra la información del concurso que no entra en la
// tabla (escalafón, cargo, hospital completo, persona, expedientes, etc.).
function DetalleConcursoModal({
  concurso: c,
  variante,
  enModuloConcursos,
  onClose,
}: {
  concurso: ConcursoCph
  variante: 'cph' | 'ceetps'
  enModuloConcursos: boolean
  onClose: () => void
}) {
  const r = respaldatoria(c)
  const dias = diasSinMovimiento(c.updatedAt)
  const filas: { label: string; valor: string }[] = [
    {
      label: 'Carrera',
      valor: (c as ConcursoCph & { tipoConcurso?: string }).tipoConcurso === 'ceetps' ? 'CEETPS' : 'CPH',
    },
    {
      label: 'Cargo (código)',
      valor: c.concurso?.cargo?.codigo ?? c.concurso?.cargo?.literalPuesto ?? '—',
    },
    { label: 'Puesto', valor: c.puestoSolicitado ?? c.concurso?.cargo?.literalPuesto ?? '—' },
    {
      label: 'Especialidad',
      valor:
        c.especialidadSolicitada ??
        c.concurso?.cargo?.especialidadLegacy ??
        c.concurso?.cargo?.especialidad ??
        '—',
    },
    { label: 'Hospital', valor: c.hospital?.nombre ?? c.hospital?.sigla ?? '—' },
    { label: 'Persona (baja)', valor: c.concurso?.persona?.apellidoNombre ?? 'Vacante' },
    { label: 'Respaldatoria', valor: `${r.tipo}${r.expediente ? ` — ${r.expediente}` : ''}` },
    { label: 'Expediente de concurso', valor: c.eeConcurso ?? '—' },
    { label: 'Disposición', valor: c.disposicion ?? '—' },
    { label: 'Tipo de gestión', valor: c.tipoGestion ?? '—' },
    { label: 'Sub-estado', valor: subEstadoLabel(c.subEstado) },
    { label: 'Etapa (sub-estado 3)', valor: subEstado3Label(c.subEstado3) },
    { label: 'Últ. movimiento', valor: dias === 0 ? 'Hoy' : `hace ${dias} días` },
  ]
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h3 className="font-primary text-base font-bold text-gray-900">Detalle del concurso</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 text-xl leading-none"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
          <dl className="divide-y divide-gray-100 text-sm">
            {filas.map((f) => (
              <div key={f.label} className="flex gap-4 py-2">
                <dt className="w-44 shrink-0 text-gray-500">{f.label}</dt>
                <dd className="text-gray-800">{f.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <Link to={concursoDetalleHref(c, enModuloConcursos)} className="btn-primary text-sm">
            Abrir concurso
          </Link>
          <button onClick={onClose} className="btn-outline text-sm">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
