import { rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { useState, useEffect } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import { hospitalLabel } from '@/shared/lib/hospitalLabel'
import { fechaCorta } from '@/shared/lib/utils'
import { useDimEfectores, useDimCarreras } from '@/modules/dotacion/hooks/useDimDotacion'
import { buscarCargosDim, crearAltaPorBajaDim, guardarBorradorDim, type CargoDim } from '@/modules/dim-incidencias/hooks/useDimIncidencias'
import {
  OPCIONES_ORIGEN, motivosBajaPara,
  CEETPS_CODIGOS, origenToMotivoConcurso,
  getPuestoOptions, getEspecialidadOptions,
} from '../lib/bajasHelpers'
import { useCadenaRetencion } from '@/modules/retenciones/hooks/useCadenaRetencion'
import { CadenaRetencionTree } from '@/modules/retenciones/components/CadenaRetencionTree'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { ComboBuscable } from '@/shared/components/selectores/ComboBuscable'

type Paso = 1 | 2 | 3

// B-17: el flujo Alta por Baja / Retención / Cobertura Dotación busca en dim_cargos.
interface FilaCargo {
  key: string
  codigo: string
  idSial: string | null
  sigla: string
  puesto: string
  especialidad: string
  persona: string
  personaDeBaja: boolean
  enValidacion: boolean
  subEstado: 'ocupado' | 'concurso' | 'vacante'
  dim: CargoDim
}

function filaDim(c: CargoDim): FilaCargo {
  const sub = (c.subEstado ?? '').toLowerCase()
  return {
    key: c.codigoCargo,
    codigo: c.codigoCargo,
    idSial: c.ocupante?.idSialRol ?? null,
    sigla: c.efector ?? '',
    puesto: c.puesto ?? '',
    especialidad: c.especialidad ?? '',
    persona: c.ocupante?.apellidoNombre ?? '',
    personaDeBaja: !!c.ocupante && !c.ocupante.vigente,
    enValidacion: (c.estado ?? '').toLowerCase().startsWith('en validaci'),
    subEstado: sub === 'ocupado' ? 'ocupado' : sub === 'concurso' ? 'concurso' : 'vacante',
    dim: c,
  }
}

function ModalBuscarCargo({
  origen,
  onSeleccionarDim,
  onCerrar,
}: {
  origen: string
  onSeleccionarDim: (c: CargoDim) => void
  onCerrar: () => void
}) {
  // Modo "Cobertura Dotación": se buscan cargos VACANTES (sin ocupante), que
  // siempre son POU. La carrera se elige entre los códigos de registro válidos
  // para estos concursos (37 y 23). No hay persona ni id_sial que buscar → se
  // ocultan los inputs de texto. Puesto (solo POU) y especialidad (cascada) son
  // desplegables.
  const esCobertura = origen === 'Cobertura Dotación'
  // Modo "Retención de Cargo": solo tiene sentido buscar personas en situación
  // de revista "retención de cargo", y el cargo siempre vigente. Por eso la
  // situación de revista queda fija y el filtro de estado del cargo se oculta.
  const esRetencion = origen === 'Retención de Cargo'

  const [hospitalId, setHospitalId] = useState('')
  const [codigoRegistroId, setCodigoRegistroId] = useState('')
  const [situacionRevista, setSituacionRevista] = useState(esRetencion ? 'retencion de cargo' : '')
  const [busqueda, setBusqueda] = useState('')
  const [personaBusq, setPersonaBusq] = useState('')
  // Alta por baja: por defecto se buscan cargos En validación; el botón habilita también los cargos activos (Vigente).
  const [incluirActivos, setIncluirActivos] = useState(false)
  const puedeIncluirActivos = !esCobertura && !esRetencion
  // Cobertura Dotación: puesto (POU) y especialidad en cascada.
  const [puestoCob, setPuestoCob] = useState('')
  const [especialidadCob, setEspecialidadCob] = useState('')
  // Cobertura Dotación: la carrera se elige entre los códigos válidos para
  // estos concursos (37 y 23). Default = 37.
  const [codigoCobertura, setCodigoCobertura] = useState('37')
  // Catálogos dim
  const { data: efectoresDim } = useDimEfectores()
  const { data: carrerasDim } = useDimCarreras()
  const hospitales: { id: string; sigla: string; nombre: string }[] | undefined = efectoresDim?.map((e) => ({ id: e.sigla, sigla: e.sigla, nombre: e.nombre ?? e.sigla }))
  const codigosRegistro: { id: string; codigo: string; literal: string }[] | undefined = carrerasDim?.map((c) => ({ id: c.codigoRegistro, codigo: c.codigoRegistro, literal: c.litCodReg ?? '' }))

  // Códigos de registro válidos para Cobertura Dotación (37 y 23). El operador
  // elige cuál; el buscador trae vacantes del código seleccionado.
  const CODIGOS_COBERTURA = ['37', '23']
  const codigosRegCobertura = (codigosRegistro ?? []).filter((cr) => CODIGOS_COBERTURA.includes(cr.codigo))
  const codigoRegCoberturaSel = codigosRegCobertura.find((cr) => cr.codigo === codigoCobertura)
  // Puestos POU (guardia) para el desplegable de Cobertura Dotación.
  const puestosPou = getPuestoOptions('POU', '')
  const especialidadesCob = puestoCob ? getEspecialidadOptions(puestoCob) : []

  // ── Mapeos label↔id para los SearchableSelect (combobox con búsqueda) ──────
  // SearchableSelect trabaja con options: string[] (labels); para los campos
  // cuyo value es un id (Sigla→hospitalId, Carrera→codigoRegistroId) se pasan
  // displayToValue/valueToDisplay para traducir label↔id.
  const siglaOptions = (hospitales ?? []).map((h) => hospitalLabel(h))
  const hospitalIdToLabel = (id: string) => {
    const h = (hospitales ?? []).find((x) => x.id === id)
    return h ? hospitalLabel(h) : ''
  }
  const labelToHospitalId = (label: string) => {
    const h = (hospitales ?? []).find((x) => hospitalLabel(x) === label)
    return h?.id ?? ''
  }
  // Carrera (rama default): catálogo de códigos de registro completo (22 y 37 separados).
  const codigosRegCarrera = [...(codigosRegistro ?? [])].sort((a, b) =>
    a.codigo.localeCompare(b.codigo, 'es', { numeric: true }),
  )
  // Carrera (Cobertura): solo los códigos válidos 37/23; el value es el CÓDIGO.
  const coberturaCodigoToLabel = (cod: string) => {
    const cr = codigosRegCobertura.find((c) => c.codigo === cod)
    return cr?.literal ? `${cod} — ${cr.literal}` : cod
  }

  const activoCobertura = !!(codigoRegCoberturaSel && (hospitalId || puestoCob || especialidadCob))
  const activoDefault = !!(hospitalId || codigoRegistroId || busqueda.length >= 2 || personaBusq.length >= 2)
  const activo = esCobertura ? activoCobertura : activoDefault

  const { data, isLoading, isError } = useQuery({
    queryKey: esCobertura
      ? ['cargo-modal-baja-cobertura', hospitalId, codigoRegCoberturaSel?.id, puestoCob, especialidadCob]
      : ['cargo-modal-baja', hospitalId, codigoRegistroId, busqueda, personaBusq, incluirActivos],
    enabled: activo,
    placeholderData: (prev) => prev,
    queryFn: () =>
      buscarCargosDim(
        esCobertura
          ? {
              limit: 40,
              estado: 'vigente',
              // Carrera 23: se elige el cargo de guardia (CPH-G, ocupado o no) y se crea su suplente SG.
              ...(codigoCobertura === '23'
                ? { paraSuplenteGuardia: true, codigoRegistro: '37' }
                : { soloVacantes: true, paraConcurso: true, codigoRegistro: codigoCobertura }),
              ...(hospitalId && { efector: hospitalId }),
              ...(puestoCob && { puesto: puestoCob }),
              ...(especialidadCob && { especialidad: especialidadCob }),
            }
          : {
              limit: 40,
              estado: esRetencion || (puedeIncluirActivos && incluirActivos) ? 'vigente' : 'validacion_vacante',
              ...(hospitalId && { efector: hospitalId }),
              ...(codigoRegistroId && { codigoRegistro: codigoRegistroId }),
              ...(busqueda.length >= 2 && { search: busqueda }),
              ...(personaBusq.length >= 2 && { personaSearch: personaBusq }),
              // Jefaturas no CPH: no se concursan; el buscador trae su cargo base.
              ...(!esRetencion && { paraConcurso: true }),
            },
      ),
  })
  const filas: FilaCargo[] = (data ?? []).map(filaDim)
  const cargando = isLoading
  const fallo = isError
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onCerrar} />
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="font-primary text-base font-bold text-gray-900">Buscar cargo</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {esCobertura && codigoCobertura === '23'
                ? 'Suplente de guardia: elegí el cargo de guardia (CPH-G) del que será suplente; el sistema crea el cargo SG'
                : esCobertura
                  ? 'Cargos vacantes POU (CPH 37) — filtrá por carrera, sigla, puesto y especialidad'
                  : 'Filtrá por sigla, código, puesto, especialidad o persona'}
            </p>
          </div>
          {puedeIncluirActivos && (
            <button
              type="button"
              onClick={() => setIncluirActivos((v) => !v)}
              className={incluirActivos ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
              title="Por defecto se muestran los cargos En validación. Activalo para elegir un cargo activo (Vigente) para el concurso."
            >
              {incluirActivos ? 'Mostrando cargos activos' : 'Habilitar cargos activos'}
            </button>
          )}
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
        </div>
        <div className="px-6 py-4 border-b border-gray-100 space-y-3">
          {esCobertura ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Sigla</label>
                  <SearchableSelect
                    value={hospitalId}
                    onChange={setHospitalId}
                    options={siglaOptions}
                    placeholder="Todas"
                    className="text-sm"
                    valueToDisplay={hospitalIdToLabel}
                    displayToValue={labelToHospitalId}
                  />
                </div>
                <div>
                  {/* Elegible entre los códigos válidos para estos concursos (37 y 23). */}
                  <ComboBuscable
                    modo="unico"
                    requerido
                    label="Carrera"
                    options={CODIGOS_COBERTURA.map((cod) => ({ value: cod, label: coberturaCodigoToLabel(cod) }))}
                    selected={[codigoCobertura]}
                    onChange={(v) => setCodigoCobertura(v[0] || '37')}
                    placeholder="Carrera"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <ComboBuscable
                    modo="unico"
                    label="Puesto (POU)"
                    options={puestosPou.map((x) => ({ value: x, label: x }))}
                    selected={puestoCob ? [puestoCob] : []}
                    onChange={(v) => { setPuestoCob(v[0] ?? ''); setEspecialidadCob('') }}
                    placeholder="Todos"
                  />
                </div>
                <div>
                  <ComboBuscable
                    modo="unico"
                    label="Especialidad"
                    options={especialidadesCob.map((x) => ({ value: x, label: x }))}
                    selected={especialidadCob ? [especialidadCob] : []}
                    onChange={(v) => setEspecialidadCob(v[0] ?? '')}
                    placeholder={puestoCob ? 'Todas' : 'Elegí un puesto primero'}
                    disabled={!puestoCob}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Sigla</label>
                  <SearchableSelect
                    value={hospitalId}
                    onChange={setHospitalId}
                    options={siglaOptions}
                    placeholder="Todas"
                    className="text-sm"
                    valueToDisplay={hospitalIdToLabel}
                    displayToValue={labelToHospitalId}
                  />
                </div>
                <div>
                  <ComboBuscable
                    modo="unico"
                    label="Carrera"
                    options={codigosRegCarrera.map((cr) => ({ value: cr.id, label: `${cr.codigo} — ${cr.literal}` }))}
                    selected={codigoRegistroId ? [codigoRegistroId] : []}
                    onChange={(v) => setCodigoRegistroId(v[0] ?? '')}
                    placeholder="Todas"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input autoFocus type="text" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Código, ID SIAL, puesto, especialidad..." className="input h-9 w-full text-sm" />
                <input type="text" value={personaBusq} onChange={(e) => setPersonaBusq(e.target.value)} placeholder="Nombre o CUIL de la persona..." className="input h-9 w-full text-sm" />
              </div>
            </>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {!activo && (
            <p className="p-6 text-sm text-gray-400 text-center">
              {esCobertura
                ? 'Seleccioná una sigla, un puesto o una especialidad'
                : 'Seleccioná una sigla o escribí al menos 2 caracteres'}
            </p>
          )}
          {activo && cargando && <p className="p-6 text-sm text-gray-400 text-center">Buscando...</p>}
          {activo && !cargando && fallo && (
            <p className="p-6 text-sm text-danger text-center">
              Ocurrió un error al buscar cargos. Reintentá; si persiste, avisá al equipo técnico.
            </p>
          )}
          {activo && !cargando && !fallo && filas.length === 0 && <p className="p-6 text-sm text-gray-400 text-center">Sin resultados.</p>}
          {activo && !cargando && !fallo && filas.length > 0 && (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">Código</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">ID SIAL Rol</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Sigla</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Puesto</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Especialidad</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Persona</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">Situación de revista</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Reemplazante</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filas.map((c) => (
                  <tr key={c.key} onClick={() => onSeleccionarDim(esCobertura && codigoCobertura === '23' ? { ...c.dim!, suplenteDeGuardia: true } : c.dim!)} className="cursor-pointer hover:bg-blue-50 transition-colors">
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-700 whitespace-nowrap">{c.codigo || '—'}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-600 whitespace-nowrap">{c.idSial ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-600 whitespace-nowrap">{c.sigla || '—'}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-800 max-w-[220px]">
                      <span className="font-medium leading-tight line-clamp-2">{c.puesto || '—'}</span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-gray-600 max-w-[140px]">
                      {c.especialidad || <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-gray-600 max-w-[160px]">
                      {c.persona
                        ? <>{c.persona}{c.personaDeBaja && <span className="text-gray-400"> (último ocupante)</span>}</>
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      {(() => {
                        const sr = c.dim.ocupante?.vigente ? (c.dim.ocupante.situacionRevista ?? '') : ''
                        if (!sr) return <span className="text-gray-300">—</span>
                        const n = sr.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
                        const cls = n.startsWith('retencion') ? 'bg-amber-100 text-amber-800' : n.startsWith('comision') ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                        return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{sr.charAt(0).toUpperCase() + sr.slice(1)}</span>
                      })()}
                    </td>
                    <td className="px-3 py-2.5 text-xs max-w-[170px]">
                      {c.dim.reemplazo ? (
                        <>
                          <span className="font-mono font-semibold text-gray-800">{c.dim.reemplazo.codigoCargo}</span>
                          <p className="text-[11px] text-gray-500">{c.dim.reemplazo.ocupante ?? 'Sin ocupante'}</p>
                        </>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {(() => {
                        if (c.enValidacion) {
                          return <span className="badge-warning">En validación</span>
                        }
                        const label = c.subEstado === 'ocupado' ? 'Ocupado' : c.subEstado === 'concurso' ? 'Concurso' : 'Vacante'
                        const cls = c.subEstado === 'ocupado' ? 'badge-success' : c.subEstado === 'concurso' ? 'badge-info' : 'badge-warning'
                        return <span className={cls}>{label}</span>
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

// ── helpers UI ───────────────────────────────────────────────────────────────
function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}{required && <span className="text-danger ml-0.5">*</span>}</label>
      {children}
    </div>
  )
}

function ReadonlyInput({ value, placeholder }: { value: string; placeholder?: string }) {
  return (
    <input
      type="text"
      readOnly
      value={value}
      placeholder={placeholder ?? 'Se completa al seleccionar cargo'}
      className="input h-10 w-full bg-gray-50 text-gray-600"
    />
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-navy uppercase tracking-wide mb-3 pb-1 border-b border-gray-100">{title}</h3>
      {children}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="text-gray-500 w-40 shrink-0">{label}:</span>
      <span className="text-gray-800 font-medium">{value || '—'}</span>
    </div>
  )
}

function derivarDesdeCargoDim(c: CargoDim) {
  const codigo = c.codigoCargo.toUpperCase()
  return {
    cuil: c.ocupante?.cuil ?? '',
    nombreApellido: c.ocupante?.apellidoNombre ?? '',
    codigoRegistro: c.codigoRegistro ?? '37',
    escalafon: c.carrera ?? '',
    puesto: c.puesto ?? '',
    especialidad: c.especialidad ?? '',
  }
}

// ── Página principal ──────────────────────────────────────────────────────────
export function NuevaBajaPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // ── wizard ──
  const [paso, setPaso] = useState<Paso>(1)

  // ── cargo seleccionado (solo dim) ──
  const [cargoDim, setCargoDim] = useState<CargoDim | null>(null)
  const [cargandoCargo, setCargandoCargo] = useState(false)
  const [modalAbierto, setModalAbierto] = useState(false)

  const { data: cadenaRetencion } = useCadenaRetencion(cargoDim?.codigoCargo ?? undefined, paso === 3)

  // ── campos derivados del cargo (readonly) ──
  const [cuil, setCuil] = useState('')
  const [nombreApellido, setNombreApellido] = useState('')
  const [codigoRegistro, setCodigoRegistro] = useState('37')
  const [escalafon, setEscalfon] = useState('')
  const [puesto, setPuesto] = useState('')
  const [especialidad, setEspecialidad] = useState('')
  // Si el cargo trajo la especialidad VACÍA pero hay un puesto, el usuario
  // puede elegir una especialidad entre las disponibles para ese puesto. Si el
  // cargo ya trae especialidad, el campo queda readonly (no se pisa lo del
  // cargo). El flag se fija al aplicar el cargo (no depende del valor actual
  // de `especialidad`), para que el campo siga editable después de elegir.
  const [especialidadVinoDelCargo, setEspecialidadVinoDelCargo] = useState(false)
  const especialidadesDisponibles = puesto ? getEspecialidadOptions(puesto) : []
  const especialidadEditable = !especialidadVinoDelCargo && !!puesto && especialidadesDisponibles.length > 0

  // ── campos editables ──
  // Origen puede venir fijado por el modal "Gestión de Cargos" (query ?origen=...).
  // Si viene, se inicializa con ese valor y el dropdown queda bloqueado.
  const origenFijado = searchParams.get('origen') ?? ''
  const [origen, setOrigen] = useState(origenFijado)
  const [borradorId, setBorradorId] = useState<string | null>(null)
  const [exBaja, setExBaja] = useState('')
  const [partida, setPartida] = useState('')
  const [fechaBaja, setFechaBaja] = useState('')   // siempre ISO yyyy-mm-dd en el input
  const [cargaHoraria, setCargaHoraria] = useState('')
  const [motivo, setMotivo] = useState('')
  const [docRespaldatoria, setDocRespaldatoria] = useState('')
  // Retención de Cargo (B-16): período del remplazante, obligatorio solo si el cargo es de conducción.
  const [periodoDesde, setPeriodoDesde] = useState('')
  const [periodoHasta, setPeriodoHasta] = useState('')
  const [fechaPaseParalelo, setFechaPaseParalelo] = useState('')  // ISO
  const [observaciones, setObservaciones] = useState('')

  // ── paso 2 eliminado: siempre genera concurso ──
  const generaConcurso = true

  // ── UI ──
  const [guardando, setGuardando] = useState(false)
  const [guardadoOk, setGuardadoOk] = useState(false)
  const [error, setError] = useState('')

  // Campos diferidos: Doc. respaldatoria y Fecha pase paralelo/GT pueden quedar
  // pendientes. Si al avanzar/guardar alguno está vacío, se pide confirmación
  // previa y, si el usuario acepta, se ejecuta la acción diferida guardada acá.
  const [avisoDiferidos, setAvisoDiferidos] = useState<null | (() => void)>(null)
  const hayCamposDiferidosPendientes = !docRespaldatoria || !fechaPaseParalelo
  function conAvisoDiferidos(accion: () => void) {
    if (hayCamposDiferidosPendientes) setAvisoDiferidos(() => accion)
    else accion()
  }

  useEffect(() => {
    if (origenFijado) handleOrigenChange(origenFijado)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const codigoNum = Number(codigoRegistro)
  const esCeetps = CEETPS_CODIGOS.includes(codigoNum)
  const esRetencion = origen === 'Retención de Cargo'
  // Cobertura de dotación: no hay baja ni persona; es un cargo vacante que se va a ocupar.
  const esCoberturaDotacion = origen === 'Cobertura Dotación'
  const cargoSel = cargoDim
    ? {
        codigo: cargoDim.codigoCargo,
        sigla: cargoDim.efector ?? '',
        puesto: cargoDim.puesto ?? '',
        especialidad: cargoDim.especialidad ?? '',
        enValidacion: (cargoDim.estado ?? '').toLowerCase().startsWith('en validaci'),
        persona: cargoDim.ocupante
          ? { apellidoNombre: cargoDim.ocupante.apellidoNombre ?? '', cuil: cargoDim.ocupante.cuil ?? '' }
          : null,
        escalafon: cargoDim.carrera ?? '',
      }
    : null

  function aplicarCargoDim(c: CargoDim) {
    const d = derivarDesdeCargoDim(c)
    setCargoDim(c)
    setCuil(d.cuil)
    setNombreApellido(d.nombreApellido)
    setCodigoRegistro(d.codigoRegistro)
    setEscalfon(d.escalafon)
    setPuesto(d.puesto)
    setEspecialidad(d.especialidad)
    if (c.docRespBaja && !exBaja) setExBaja(c.docRespBaja)
    setEspecialidadVinoDelCargo(true)
  }

  function seleccionarCargoDim(c: CargoDim) {
    setModalAbierto(false)
    setError('')
    aplicarCargoDim(c)
  }

  function handleOrigenChange(v: string) {
    setOrigen(v)
    // El motivo elegido puede no existir en el nuevo origen (ej. Reubicación en Alta por Baja).
    if (motivo && !motivosBajaPara(v).includes(motivo) && !['Cobertura Dotación', 'Retención de Cargo'].includes(v)) setMotivo('')
    if (v === 'Cobertura Dotación') {
      setNombreApellido('')
      setCuil('')
      setPartida('')
      setDocRespaldatoria('')
      setMotivo('Cobertura Dotación')
    }
    // Retención de Cargo: el motivo queda fijo y bloqueado en 'Retención de
    // Cargo' (mismo patrón que Cobertura Dotación, pero solo fija el motivo).
    if (v === 'Retención de Cargo') {
      setMotivo('Retención de Cargo')
    }
  }

  const paso1Valido = !!(cargoSel && fechaBaja && motivo && origen)
  function avanzar() {
    setPaso(3)
  }

  const mutCrear = useMutation({
    mutationFn: () =>
      crearAltaPorBajaDim({
        codigoCargo: cargoDim!.codigoCargo,
        ...(origen === 'Cobertura Dotación' && cargoDim!.suplenteDeGuardia && { crearSuplenteGuardia: true }),
        motivoConcurso: (origenToMotivoConcurso(origen) as 'alta_por_baja' | 'cobertura_dotacion' | 'retencion_de_cargo' | undefined) ?? 'alta_por_baja',
        ...(esRetencion && { periodoDesde: periodoDesde || undefined, periodoHasta: periodoHasta || undefined }),
        fechaBaja,
        eeBaja: exBaja || undefined,
        docRespaldatoria: docRespaldatoria || undefined,
        fechaPaseParalelo: fechaPaseParalelo || undefined,
        partida: partida || undefined,
        cargaHoraria: cargaHoraria ? Number(cargaHoraria) : undefined,
        tipoBaja: motivo || undefined,
        motivo: motivo || undefined,
        observaciones: observaciones || undefined,
      }),
  })

  async function guardarBorrador() {
    if (!cargoDim) return
    setGuardando(true); setError(''); setGuardadoOk(false)
    try {
      const result = await guardarBorradorDim({
        codigoCargo: cargoDim.codigoCargo,
        motivoConcurso: (origenToMotivoConcurso(origen) as 'alta_por_baja' | 'cobertura_dotacion' | 'retencion_de_cargo' | undefined) ?? 'alta_por_baja',
        fechaBaja: fechaBaja || undefined,
        eeBaja: exBaja || undefined,
        docRespaldatoria: docRespaldatoria || undefined,
        fechaPaseParalelo: fechaPaseParalelo || undefined,
        partida: partida || undefined,
        cargaHoraria: cargaHoraria ? Number(cargaHoraria) : undefined,
        tipoBaja: motivo || undefined,
        motivo: motivo || undefined,
        observaciones: observaciones || undefined,
      }, borradorId ?? undefined)
      setBorradorId(result.id)
      setGuardadoOk(true)
      setTimeout(() => setGuardadoOk(false), 3000)
    } catch {
      setError('No se pudo guardar el borrador.')
    } finally {
      setGuardando(false)
    }
  }

  async function confirmar() {
    if (!cargoSel) return
    setGuardando(true); setError('')
    try {
      // Al terminar la baja se sigue en el concurso que se creó, para completar su información.
      const concurso = await mutCrear.mutateAsync()
      navigate(concurso?.id && concurso.tipo ? rutaWizardGestion(concurso.tipo, concurso.id) : '/cargos/alta-por-baja')
    } catch (e: any) {
      const status = e?.response?.status
      const data = e?.response?.data
      const detalle = data?.error?.details
        ? Object.values<string[]>(data.error.details).flat().join(' · ')
        : ''
      const msg = detalle || data?.message || data?.error?.message || e?.message || ''
      if (status === 409) {
        navigate('/cargos/alta-por-baja')
        return
      }
      setError(msg || 'No se pudo registrar la baja. Intentá de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  const volverUrl = '/cargos/alta-por-baja'

  return (
    <>
      {modalAbierto && (
        <ModalBuscarCargo
          origen={origen}
          onSeleccionarDim={seleccionarCargoDim}
          onCerrar={() => setModalAbierto(false)}
        />
      )}

      {/* Aviso previo — campos diferidos pendientes (Doc. respaldatoria / Fecha
          pase paralelo). Al confirmar se ejecuta la acción diferida guardada. */}
      {avisoDiferidos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAvisoDiferidos(null)} />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-100 flex items-start gap-3">
              <span className="text-xl">⚠️</span>
              <h2 className="font-primary text-base font-bold text-gray-900">Datos pendientes de completar</h2>
            </div>
            <div className="px-6 py-4">
              <p className="text-sm text-gray-600">
                Doc. respaldatoria y/o Fecha pase paralelo quedarán pendientes de completar. Podés
                cargarlos después desde la lista de bajas. ¿Continuar?
              </p>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-2">
              <button className="btn-outline" onClick={() => setAvisoDiferidos(null)}>Cancelar</button>
              <button
                className="btn-primary"
                onClick={() => {
                  const accion = avisoDiferidos
                  setAvisoDiferidos(null)
                  accion()
                }}
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-3xl mx-auto space-y-6">
        {/* breadcrumb */}
        <div className="flex items-center gap-2 text-sm">
          <Link to={volverUrl} className="text-secondary hover:underline">
            ← Gestión de Cargos
          </Link>
          <span className="text-gray-300">/</span>
          <span className="text-gray-500">{esCoberturaDotacion ? 'Cobertura de dotación' : 'Nueva Baja'}</span>
        </div>

        {/* stepper */}
        <div className="flex items-center">
          {([esCoberturaDotacion ? 'Datos del cargo a ocupar' : 'Datos de la baja', 'Confirmación']).map((label, i, arr) => {
            const pasoReal: Paso = ([1, 3] as Paso[])[i]
            const activo = paso === pasoReal
            const completo = paso > pasoReal
            return (
              <div key={label} className="flex items-center flex-1">
                <div className="flex flex-col items-center flex-1">
                  <div className={[
                    'w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors',
                    activo ? 'bg-navy text-white border-navy' : completo ? 'bg-green-500 text-white border-green-500' : 'bg-white text-gray-400 border-gray-300',
                  ].join(' ')}>
                    {completo ? '✓' : i + 1}
                  </div>
                  <span className={`text-xs mt-1 text-center leading-tight ${activo ? 'font-bold text-navy' : 'text-gray-400'}`}>{label}</span>
                </div>
                {i < arr.length - 1 && <div className={`h-0.5 flex-1 mb-5 ${completo ? 'bg-green-400' : 'bg-gray-200'}`} />}
              </div>
            )
          })}
        </div>

        {/* ── PASO 1 ── */}
        {paso === 1 && (
          <div className="bg-white rounded-lg shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h1 className="font-primary text-lg font-bold text-gray-900">{esCoberturaDotacion ? 'Datos del cargo a ocupar' : 'Datos de la baja'}</h1>
              <p className="text-sm text-gray-500 mt-0.5">Completá todos los campos del formulario</p>
            </div>

            <div className="p-6 space-y-6">
              {/* Identificación */}
              <Section title="Identificación">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Origen" required>
                    <select
                      value={origen}
                      onChange={(e) => handleOrigenChange(e.target.value)}
                      disabled={!!origenFijado}
                      className="input h-10 w-full disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                    >
                      <option value="">Seleccioná...</option>
                      {OPCIONES_ORIGEN.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Field>
                  <Field label={esCoberturaDotacion ? 'EX de cobertura' : 'EX Baja'}>
                    <input
                      type="text"
                      value={exBaja}
                      onChange={(e) => setExBaja(e.target.value)}
                      placeholder="EX-2026-12345678-GCABA-HGAP"
                      className="input h-10 w-full font-mono text-sm"
                    />
                  </Field>
                </div>
              </Section>

              {/* Cargo */}
              <Section title="Cargo">
                {cargandoCargo ? (
                  <div className="h-10 border border-gray-200 rounded-lg px-4 flex items-center text-sm text-gray-400">
                    Cargando datos del cargo...
                  </div>
                ) : cargoSel ? (
                  <div className="flex items-start gap-3 border border-gray-200 rounded-lg px-4 py-3 bg-gray-50">
                    <div className="flex-1">
                      <span className="font-mono text-sm font-bold text-gray-800">{cargoSel.codigo}</span>
                      <span className="text-gray-400 mx-2">·</span>
                      <span className="text-sm text-gray-600">
                        {cargoSel.sigla} — {cargoSel.puesto}
                        {cargoSel.especialidad ? ` · ${cargoSel.especialidad}` : ''}
                      </span>
                      {(() => {
                        const p = esCoberturaDotacion ? null : cargoSel.persona
                        return p ? (
                          <p className="text-xs text-gray-400 mt-1">
                            {cargoSel.enValidacion && (
                              <span className="badge-warning text-[10px] mr-1">En validación</span>
                            )}
                            Último ocupante: <span className="font-medium text-gray-600">{p.apellidoNombre}</span> · {p.cuil}
                          </p>
                        ) : null
                      })()}
                    </div>
                    <button onClick={() => setModalAbierto(true)} className="text-xs text-secondary hover:underline shrink-0 mt-0.5">
                      Cambiar
                    </button>
                  </div>
                ) : null}

                {/* Etiquetas eliminadas: dim_cargos no tiene etiquetas en este flujo */}

                {!cargandoCargo && !cargoSel && (
                  <button
                    type="button"
                    onClick={() => setModalAbierto(true)}
                    className="w-full h-10 border-2 border-dashed border-gray-300 rounded-lg text-sm text-gray-400 hover:border-secondary hover:text-secondary transition-colors"
                  >
                    {esCoberturaDotacion ? '+ Asignar cargo a ocupar' : '+ Asignar cargo de baja'}
                  </button>
                )}
              </Section>

              {/* Datos funcionales */}
              <Section title="Datos funcionales">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {!esCoberturaDotacion && (
                    <>
                      <Field label="CUIL">
                        <input
                          type="text"
                          value={cuil}
                          readOnly
                          placeholder="Se completa al seleccionar cargo"
                          className="input h-10 w-full bg-gray-50 text-gray-600"
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <Field label="Apellido y Nombre">
                          <input
                            type="text"
                            value={nombreApellido}
                            readOnly
                            placeholder="Se completa al seleccionar cargo"
                            className="input h-10 w-full bg-gray-50 text-gray-600"
                          />
                        </Field>
                      </div>
                    </>
                  )}
                  <Field label="Código de registro">
                    <ReadonlyInput value={codigoRegistro} />
                  </Field>
                  <Field label="Carrera">
                    <ReadonlyInput value={escalafon} />
                  </Field>
                  <Field label="Puesto">
                    <ReadonlyInput value={puesto} />
                  </Field>
                  <Field label="Especialidad">
                    {/* Si el cargo trae la especialidad cargada → readonly (se
                        respeta lo que vino del cargo). Si viene VACÍA y hay
                        puesto, el usuario puede elegir entre las especialidades
                        disponibles para ese puesto. */}
                    {especialidadEditable ? (
                      <ComboBuscable
                        modo="unico"
                        label=""
                        options={especialidadesDisponibles.map((x) => ({ value: x, label: x }))}
                        selected={especialidad ? [especialidad] : []}
                        onChange={(v) => setEspecialidad(v[0] ?? '')}
                        placeholder="Elegí una especialidad"
                      />
                    ) : (
                      <ReadonlyInput value={especialidad} />
                    )}
                  </Field>
                  <Field label="Partida presupuestaria">
                    <input
                      type="text"
                      value={partida}
                      onChange={(e) => setPartida(e.target.value)}
                      disabled={['Ampliación', 'Cobertura Dotación'].includes(origen)}
                      className="input h-10 w-full"
                    />
                  </Field>
                </div>
              </Section>

              {/* Fechas */}
              <Section title="Fechas y expediente">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Field label={esRetencion ? 'Fecha de retención' : esCoberturaDotacion ? 'Fecha de cobertura' : 'Fecha de baja'} required>
                    <input
                      type="date"
                      value={fechaBaja}
                      onChange={(e) => setFechaBaja(e.target.value)}
                      className="input h-10 w-full"
                    />
                  </Field>
                  {esRetencion && (
                    <>
                      <Field label="Período desde (solo conducción)">
                        <input type="date" value={periodoDesde} onChange={(e) => setPeriodoDesde(e.target.value)} className="input h-10 w-full" />
                      </Field>
                      <Field label="Período hasta (solo conducción)">
                        <input type="date" value={periodoHasta} onChange={(e) => setPeriodoHasta(e.target.value)} className="input h-10 w-full" />
                      </Field>
                    </>
                  )}
                  <Field label="Carga horaria">
                    <input
                      type="text"
                      value={cargaHoraria}
                      onChange={(e) => setCargaHoraria(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      placeholder="30"
                      className="input h-10 w-full"
                    />
                  </Field>
                  <Field label="Motivo" required>
                    <select
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      disabled={esRetencion || ['Cobertura Dotación', 'Ampliación', 'POU a POF'].includes(origen)}
                      className="input h-10 w-full disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                    >
                      <option value="">Seleccioná...</option>
                      {[...motivosBajaPara(origen), ...(motivo && !motivosBajaPara(origen).includes(motivo) ? [motivo] : [])].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Field>
                  {origen !== 'Cobertura Dotación' && (
                    <Field label="Doc. respaldatoria">
                      <input
                        type="text"
                        value={docRespaldatoria}
                        onChange={(e) => setDocRespaldatoria(e.target.value.replace(/\s/g, ''))}
                        className="input h-10 w-full"
                      />
                    </Field>
                  )}
                  <Field label="Fecha pase paralelo / GT">
                    <input
                      type="date"
                      value={fechaPaseParalelo}
                      onChange={(e) => setFechaPaseParalelo(e.target.value)}
                      className="input h-10 w-full"
                    />
                  </Field>
                </div>
              </Section>

              {/* Observaciones */}
              <Field label="Observaciones">
                <textarea
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  rows={2}
                  placeholder="Notas adicionales..."
                  className="input w-full py-2"
                />
              </Field>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <p className="text-xs text-gray-400">
                  {[!cargoSel && 'Asigná un cargo', !fechaBaja && 'Completá la fecha', !motivo && 'Seleccioná un motivo'].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {guardadoOk && <span className="text-sm text-green-600 font-medium">✓ Guardado</span>}
                {error && <span className="text-sm text-danger">{error}</span>}
                <button className="btn-outline" disabled={!cargoDim || guardando} onClick={() => conAvisoDiferidos(guardarBorrador)}>
                  {guardando ? 'Guardando...' : 'Guardar borrador'}
                </button>
                <button className="btn-primary" disabled={!paso1Valido} onClick={() => conAvisoDiferidos(avanzar)}>
                  Continuar →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── PASO 3 ── */}
        {paso === 3 && cargoSel && (
          <div className="bg-white rounded-lg shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="font-primary text-lg font-bold text-gray-900">Confirmación</h2>
              <p className="text-sm text-gray-500 mt-0.5">Revisá los datos antes de registrar</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-navy text-white rounded-lg px-4 py-3 flex items-center gap-3">
                <span className="text-2xl">📋</span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide opacity-70">Cargo</p>
                  <p className="font-mono text-lg font-bold tracking-wider">{cargoSel.codigo}</p>
                  <p className="text-xs opacity-60 mt-0.5">
                    {cargoSel.sigla} · {cargoSel.puesto}
                    {cargoSel.especialidad ? ` · ${cargoSel.especialidad}` : ''} · {cargoSel.escalafon}
                  </p>
                </div>
              </div>
              <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                <Row label="Origen"           value={origen} />
                {cargoDim?.suplenteDeGuardia && <Row label="Suplente de guardia" value={`Se crea un cargo SG (carrera 23) como suplente de ${cargoDim.codigoCargo}`} />}
                <Row label={esCoberturaDotacion ? 'EX de cobertura' : 'EX Baja'} value={exBaja} />
                <Row label="Partida presup."  value={partida} />
                {!esCoberturaDotacion && <Row label="Agente"           value={nombreApellido} />}
                {!esCoberturaDotacion && <Row label="CUIL"             value={cuil} />}
                <Row label="Código registro"  value={codigoRegistro} />
                <Row label="Carrera"          value={escalafon} />
                <Row label="Puesto"           value={puesto} />
                <Row label="Especialidad"     value={especialidad} />
                <Row label={esRetencion ? 'Fecha de retención' : esCoberturaDotacion ? 'Fecha de cobertura' : 'Fecha de baja'} value={fechaCorta(fechaBaja)} />
                <Row label="Carga horaria"    value={cargaHoraria ? `${cargaHoraria} hs` : ''} />
                <Row label="Motivo"           value={motivo} />
                {docRespaldatoria && <Row label="Doc. respaldatoria" value={docRespaldatoria} />}
                {fechaPaseParalelo && <Row label="F. pase paralelo"  value={fechaCorta(fechaPaseParalelo)} />}
                {observaciones     && <Row label="Observaciones"     value={observaciones} />}
              </div>

              {/* S18-8: alerta de cascada — cadena de retención activa sobre este cargo */}
              {cadenaRetencion && cadenaRetencion.nodos.length > 1 && (
                <div className="rounded-lg p-4 bg-amber-50 border border-amber-200">
                  <p className="font-semibold text-sm text-amber-800 flex items-center gap-2">
                    <span className="text-xl">⚠️</span>
                    Este cargo tiene una cadena de retención activa
                  </p>
                  <p className="text-xs text-amber-700 mt-1 mb-3">
                    Al confirmar la baja, los siguientes cargos quedan afectados. La cascada se
                    ejecuta paso a paso, con documentación en cada nivel — esta baja solo
                    registra el nivel actual.
                  </p>
                  <CadenaRetencionTree nodos={cadenaRetencion.nodos} />
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
              <button className="btn-outline" disabled={guardando} onClick={() => setPaso(1)}>
                ← Volver
              </button>
              <div className="flex items-center gap-3">
                {error && <span className="text-sm text-danger">{error}</span>}
                <button className="btn-primary" disabled={guardando} onClick={confirmar}>
                  {guardando ? 'Registrando...' : 'Registrar baja e iniciar concurso →'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
