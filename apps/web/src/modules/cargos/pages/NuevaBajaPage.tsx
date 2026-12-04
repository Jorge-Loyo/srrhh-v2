import { useState, useEffect } from 'react'
import { useNavigate, Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import { escalafonLabel } from '@/shared/lib/escalafonLabel'
import { hospitalLabel } from '@/shared/lib/hospitalLabel'
import type { Baja, Cargo, CargoDetail, CodigoRegistro, Hospital, PaginatedResponse } from '@srrhh/types'
import { useDimEfectores, useDimCarreras } from '@/modules/dotacion/hooks/useDimDotacion'
import { buscarCargosDim, crearAltaPorBajaDim, type CargoDim } from '@/modules/dim-incidencias/hooks/useDimIncidencias'
import {
  OPCIONES_ORIGEN, OPCIONES_MOTIVO_BAJA,
  CEETPS_CODIGOS, origenToMotivoConcurso,
  getPuestoOptions, getEspecialidadOptions,
} from '../lib/bajasHelpers'
import { useCadenaRetencion } from '@/modules/retenciones/hooks/useCadenaRetencion'
import { CadenaRetencionTree } from '@/modules/retenciones/components/CadenaRetencionTree'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { ComboBuscable } from '@/shared/components/selectores/ComboBuscable'
import { EtiquetasControl } from '@/shared/components/EtiquetasControl'

type Paso = 1 | 2 | 3

// B-17: el flujo con concurso (Alta por Baja / Cobertura Dotación) busca en dim_cargos. Las bajas sin
// concurso y la edición de borradores siguen con el buscador legacy (deuda: destino de la tabla `bajas`).
// Retención de Cargo (B-16) también va por dim: crea el remplazante R- y el concurso sobre él. El modal y el formulario trabajan sobre esta vista común.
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
  legacy?: Cargo
  dim?: CargoDim
}

function filaLegacy(c: Cargo): FilaCargo {
  const sub = c.subEstado ?? (c.ocupado ? 'ocupado' : 'vacante')
  return {
    key: c.id,
    codigo: c.codigo ?? '',
    idSial: c.idSial ?? null,
    sigla: c.hospital?.sigla ?? '',
    puesto: c.literalPuesto ?? '',
    especialidad: c.especialidadPuesto?.nombre ?? c.especialidadLegacy ?? c.especialidad ?? '',
    persona: c.personaOcupante?.apellidoNombre ?? '',
    personaDeBaja: false,
    enValidacion: c.estado === 'validacion_vacante',
    subEstado: sub === 'ocupado' ? 'ocupado' : sub === 'concurso' ? 'concurso' : 'vacante',
    legacy: c,
  }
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
  modoDim,
  onSeleccionar,
  onSeleccionarDim,
  onCerrar,
}: {
  origen: string
  modoDim: boolean
  onSeleccionar: (c: Cargo) => void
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
  const [estadoFiltro, setEstadoFiltro] = useState('')
  const [situacionRevista, setSituacionRevista] = useState(esRetencion ? 'retencion de cargo' : '')
  const [busqueda, setBusqueda] = useState('')
  const [personaBusq, setPersonaBusq] = useState('')
  // Cobertura Dotación: puesto (POU) y especialidad en cascada.
  const [puestoCob, setPuestoCob] = useState('')
  const [especialidadCob, setEspecialidadCob] = useState('')
  // Cobertura Dotación: la carrera se elige entre los códigos válidos para
  // estos concursos (37 y 23). Default = 37.
  const [codigoCobertura, setCodigoCobertura] = useState('37')
  // Catálogos: en modo dim salen de dim_efectores / dim_carreras (id = sigla / código de registro);
  // en modo legacy, de los catálogos de siempre (solo se piden en ese modo).
  const { data: hospitalesLegacy } = useQuery({
    queryKey: ['hospitales'],
    enabled: !modoDim,
    queryFn: async () => (await apiClient.get<{ data: Hospital[] }>('/api/v1/hospitales')).data.data,
  })
  const { data: codigosLegacy } = useQuery({
    queryKey: ['codigos-registro'],
    enabled: !modoDim,
    queryFn: async () => (await apiClient.get<{ data: CodigoRegistro[] }>('/api/v1/codigos-registro')).data.data,
  })
  const { data: efectoresDim } = useDimEfectores()
  const { data: carrerasDim } = useDimCarreras()
  const hospitales: { id: string; sigla: string; nombre: string }[] | undefined = modoDim
    ? efectoresDim?.map((e) => ({ id: e.sigla, sigla: e.sigla, nombre: e.nombre ?? e.sigla }))
    : hospitalesLegacy?.map((h) => ({ id: h.id, sigla: h.sigla, nombre: h.nombre }))
  const codigosRegistro: { id: string; codigo: string; literal: string }[] | undefined = modoDim
    ? carrerasDim?.map((c) => ({ id: c.codigoRegistro, codigo: c.codigoRegistro, literal: c.litCodReg ?? '' }))
    : codigosLegacy?.map((c) => ({ id: c.id, codigo: c.codigo, literal: c.literal }))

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
  const activoDefault = !!(hospitalId || codigoRegistroId || estadoFiltro || situacionRevista || busqueda.length >= 2 || personaBusq.length >= 2)
  const activo = esCobertura ? activoCobertura : activoDefault

  const { data, isLoading, isError } = useQuery({
    queryKey: esCobertura
      ? ['cargo-modal-baja-cobertura', hospitalId, codigoRegCoberturaSel?.id, puestoCob, especialidadCob]
      : ['cargo-modal-baja', hospitalId, codigoRegistroId, estadoFiltro, situacionRevista, busqueda, personaBusq],
    enabled: activo && !modoDim,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      if (esCobertura) {
        // Vacante = cargo vigente SIN ocupante (ocupado=false). Siempre POU +
        // código de registro elegido (37 o 23). Puesto/especialidad filtran
        // server-side.
        const res = await apiClient.get<PaginatedResponse<Cargo>>('/api/v1/cargos', {
          params: {
            limit: 40,
            estado: 'vigente',
            ocupado: 'false',
            ...(codigoRegCoberturaSel && { codigoRegistroId: codigoRegCoberturaSel.id }),
            ...(hospitalId && { hospitalId }),
            ...(puestoCob && { literalPuesto: puestoCob }),
            ...(especialidadCob && { especialidad: especialidadCob }),
          },
        })
        return res.data.data
      }
      const comunes = {
        ...(hospitalId && { hospitalId }),
        ...(codigoRegistroId && { codigoRegistroId }),
        ...(situacionRevista && { situacionRevista }),
        ...(busqueda.length >= 2 && { search: busqueda }),
        ...(personaBusq.length >= 2 && { personaSearch: personaBusq }),
      }
      // Retención de Cargo: el filtro de estado del cargo no se muestra; siempre
      // se traen cargos vigentes (es donde la persona retiene el cargo).
      if (esRetencion) {
        const res = await apiClient.get<PaginatedResponse<Cargo>>('/api/v1/cargos', {
          params: { limit: 40, estado: 'vigente', ...comunes },
        })
        return res.data.data
      }
      // Si el usuario eligió un estado, se consulta solo ese. Si no, se mantiene
      // el comportamiento por defecto: vigentes + en validación.
      if (estadoFiltro) {
        const res = await apiClient.get<PaginatedResponse<Cargo>>('/api/v1/cargos', {
          params: { limit: 40, estado: estadoFiltro, ...comunes },
        })
        return res.data.data
      }
      const [r1, r2] = await Promise.all([
        apiClient.get<PaginatedResponse<Cargo>>('/api/v1/cargos', {
          params: { limit: 30, estado: 'vigente', ...comunes },
        }),
        apiClient.get<PaginatedResponse<Cargo>>('/api/v1/cargos', {
          params: { limit: 10, estado: 'validacion_vacante', ...comunes },
        }),
      ])
      return [...r1.data.data, ...r2.data.data]
    },
  })

  // Modo dim: mismos filtros que el buscador legacy, contra GET /api/v1/dim-incidencias/cargos.
  const dimQ = useQuery({
    queryKey: ['cargo-modal-baja-dim', esCobertura, hospitalId, codigoRegistroId, codigoCobertura, estadoFiltro, situacionRevista, busqueda, personaBusq, puestoCob, especialidadCob],
    enabled: activo && modoDim,
    placeholderData: (prev) => prev,
    queryFn: () =>
      buscarCargosDim(
        esCobertura
          ? {
              limit: 40,
              estado: 'vigente',
              soloVacantes: true,
              codigoRegistro: codigoCobertura,
              ...(hospitalId && { efector: hospitalId }),
              ...(puestoCob && { puesto: puestoCob }),
              ...(especialidadCob && { especialidad: especialidadCob }),
            }
          : {
              limit: 40,
              ...(hospitalId && { efector: hospitalId }),
              ...(codigoRegistroId && { codigoRegistro: codigoRegistroId }),
              ...(estadoFiltro && { estado: estadoFiltro }),
              ...(situacionRevista && { situacionRevista }),
              ...(busqueda.length >= 2 && { search: busqueda }),
              ...(personaBusq.length >= 2 && { personaSearch: personaBusq }),
            },
      ),
  })
  const filas: FilaCargo[] = modoDim ? (dimQ.data ?? []).map(filaDim) : (data ?? []).map(filaLegacy)
  const cargando = modoDim ? dimQ.isLoading : isLoading
  const fallo = modoDim ? dimQ.isError : isError
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onCerrar} />
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="font-primary text-base font-bold text-gray-900">Buscar cargo</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {esCobertura
                ? 'Cargos vacantes POU (CPH 37 o 23) — filtrá por carrera, sigla, puesto y especialidad'
                : 'Filtrá por sigla, código, puesto, especialidad o persona'}
            </p>
          </div>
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
              <div className="grid grid-cols-2 gap-3">
                {/* En Retención de Cargo el estado del cargo no se elige: siempre vigente. */}
                {!esRetencion && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Estado del cargo</label>
                    <select value={estadoFiltro} onChange={(e) => setEstadoFiltro(e.target.value)} className="input h-9 w-full text-sm">
                      <option value="">Vigentes + en validación</option>
                      <option value="vigente">Vigente</option>
                      <option value="validacion_vacante">En validación</option>
                      <option value="no_vigente">No vigente</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Estado de la persona en el puesto</label>
                  {/* En Retención de Cargo queda fija en "retención de cargo" (única opción posible). */}
                  <select
                    value={situacionRevista}
                    onChange={(e) => setSituacionRevista(e.target.value)}
                    disabled={esRetencion}
                    className="input h-9 w-full text-sm disabled:bg-gray-50 disabled:text-gray-600 disabled:cursor-not-allowed"
                  >
                    {!esRetencion && <option value="">Todos</option>}
                    {!esRetencion && <option value="activo">Activo</option>}
                    {!esRetencion && <option value="comision">Comisión</option>}
                    <option value="retencion de cargo">Retención de cargo</option>
                  </select>
                </div>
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
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filas.map((c) => (
                  <tr key={c.key} onClick={() => (c.dim ? onSeleccionarDim(c.dim) : onSeleccionar(c.legacy!))} className="cursor-pointer hover:bg-blue-50 transition-colors">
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

// ── Derivar campos desde CargoDetail ─────────────────────────────────────────
function derivarDesdeCargo(det: CargoDetail) {
  const persona = det.ocupacionActual?.persona ?? det.historial?.[0]?.persona ?? null
  const escalafon = det.codigoRegistro?.literal ?? det.escalafon?.nombre ?? ''
  const codigo = (det.codigo ?? '').toUpperCase()
  const uni = (det.unificadorPuesto ?? '').toLowerCase()
  const pouPof = codigo.includes('POF') ? 'POF'
    : codigo.includes('POU') ? 'POU'
    : uni.includes('planta') ? 'POF'
    : uni.includes('guardia') ? 'POU'
    : ''
  return {
    cuil: persona?.cuil ?? '',
    nombreApellido: persona?.apellidoNombre ?? '',
    codigoRegistro: det.codigoRegistro?.codigo ?? '37',
    escalafon,
    pouPof,
    puesto: det.literalPuesto ?? '',
    especialidad: det.especialidadPuesto?.nombre ?? det.especialidadLegacy ?? det.especialidad ?? '',
  }
}

function derivarDesdeCargoDim(c: CargoDim) {
  const codigo = c.codigoCargo.toUpperCase()
  return {
    cuil: c.ocupante?.cuil ?? '',
    nombreApellido: c.ocupante?.apellidoNombre ?? '',
    codigoRegistro: c.codigoRegistro ?? '37',
    escalafon: c.carrera ?? '',
    pouPof: codigo.includes('POF') ? 'POF' : codigo.includes('POU') ? 'POU' : '',
    puesto: c.puesto ?? '',
    especialidad: c.especialidad ?? '',
  }
}

// ── Página principal ──────────────────────────────────────────────────────────
export function NuevaBajaPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const { bajaId } = useParams<{ bajaId?: string }>()
  const modoEdicion = !!bajaId
  const sinConcurso = searchParams.get('sinConcurso') === '1'

  // ── wizard ──
  const [paso, setPaso] = useState<Paso>(1)

  // ── cargo seleccionado ──
  const [cargo, setCargo] = useState<CargoDetail | null>(null)
  // B-17: cargo elegido en el flujo con concurso (dim_cargos). `cargo` queda null en ese modo.
  const [cargoDim, setCargoDim] = useState<CargoDim | null>(null)
  const [cargandoCargo, setCargandoCargo] = useState(false)
  const [modalAbierto, setModalAbierto] = useState(false)

  // S18-8: alerta de cascada — si el cargo forma parte de una cadena de
  // retención activa, avisar antes de confirmar la baja
  const { data: cadenaRetencion } = useCadenaRetencion(cargoDim?.codigoCargo ?? cargo?.codigo ?? undefined, paso === 3)

  // ── campos derivados del cargo (readonly) ──
  const [cuil, setCuil] = useState('')
  const [nombreApellido, setNombreApellido] = useState('')
  const [codigoRegistro, setCodigoRegistro] = useState('37')
  const [escalafon, setEscalfon] = useState('')
  const [pouPof, setPouPof] = useState('')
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
  // Flujo con concurso sobre dim_cargos. Quedan en legacy: bajas sin concurso (?sinConcurso=1) y edición de
  // borradores.
  const modoDim = !modoEdicion && !sinConcurso
  const codigoCargoPre = searchParams.get('codigoCargo') ?? ''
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

  // ── paso 2 ──
  const [generaConcurso, setGeneraConcurso] = useState<boolean | null>(null)
  // Cuando no genera concurso: destino del cargo
  const [destinoCargo, setDestinoCargo] = useState<'vigente_vacante' | 'no_vigente'>('no_vigente')

  // ── UI ──
  const [guardando, setGuardando] = useState(false)
  const [guardadoOk, setGuardadoOk] = useState(false)
  const [error, setError] = useState('')

  // Campos diferidos: Doc. respaldatoria y Fecha pase paralelo/GT pueden quedar
  // pendientes. Si al avanzar/guardar alguno está vacío, se pide confirmación
  // previa y, si el usuario acepta, se ejecuta la acción diferida guardada acá.
  const [avisoDiferidos, setAvisoDiferidos] = useState<null | (() => void)>(null)
  const hayCamposDiferidosPendientes = !docRespaldatoria || !fechaPaseParalelo
  // Ejecuta `accion` directo si no hay pendientes; si los hay, muestra el aviso.
  function conAvisoDiferidos(accion: () => void) {
    if (hayCamposDiferidosPendientes) {
      setAvisoDiferidos(() => accion)
    } else {
      accion()
    }
  }

  // ── cargar baja existente (modo edición) ──
  const { data: bajaExistente } = useQuery({
    queryKey: ['baja-editar', bajaId],
    enabled: modoEdicion,
    queryFn: async () => {
      const res = await apiClient.get<{ data: Baja }>(`/api/v1/bajas/${bajaId}`)
      return res.data.data
    },
  })

  useEffect(() => {
    if (!bajaExistente) return
    setOrigen(bajaExistente.tipificadorOrigen ?? '')
    setExBaja(bajaExistente.eeBaja ?? '')
    setPartida(bajaExistente.partidaPresupuestaria ?? '')
    setDocRespaldatoria(bajaExistente.docRespaldatoria ?? '')
    setMotivo(bajaExistente.motivo ?? '')
    setObservaciones(bajaExistente.observaciones ?? '')
    if (bajaExistente.fechaBaja) {
      // fechaBaja viene como ISO string desde la API
      setFechaBaja(bajaExistente.fechaBaja.slice(0, 10))
    }
    if (bajaExistente.fechaPaseParalelo) {
      setFechaPaseParalelo(bajaExistente.fechaPaseParalelo.slice(0, 10))
    }
    if ((bajaExistente as any).cargaHoraria) {
      setCargaHoraria(String((bajaExistente as any).cargaHoraria))
    }
    // Restaurar decisión genera_concurso del borrador
    if (typeof bajaExistente.generaConcurso === 'boolean') {
      setGeneraConcurso(bajaExistente.generaConcurso)
    }
    if (bajaExistente.cargoId) {
      setCargandoCargo(true)
      apiClient.get<{ data: CargoDetail }>(`/api/v1/cargos/${bajaExistente.cargoId}`)
        .then((res) => {
          const det = res.data.data
          aplicarCargo(det)
          // Si la baja ya tenía especialidad guardada y el cargo la trae VACÍA,
          // preseleccionarla en el campo editable (aplicarCargo dejó el estado
          // en editable porque el cargo no la trae). Si el cargo sí la trae,
          // aplicarCargo ya la mostró readonly y no se pisa.
          const delCargo = det.especialidadPuesto?.nombre ?? det.especialidadLegacy ?? det.especialidad ?? ''
          if (!delCargo && bajaExistente.especialidad) {
            setEspecialidad(bajaExistente.especialidad)
          }
        })
        .finally(() => setCargandoCargo(false))
    }
  }, [bajaExistente])

  // Si el origen vino fijado por el modal "Gestión de Cargos", aplicar su lógica
  // (ej. "Cobertura Dotación" fuerza el motivo) una sola vez al montar.
  useEffect(() => {
    if (origenFijado) handleOrigenChange(origenFijado)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const codigoNum = Number(codigoRegistro)
  const esCeetps = CEETPS_CODIGOS.includes(codigoNum)
  // Origen "Retención de Cargo": label de fecha y motivo fijo/bloqueado.
  const esRetencion = origen === 'Retención de Cargo'
  // Vista común del cargo elegido (dim o legacy) para el encabezado, el paso 3 y las validaciones.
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
    : cargo
      ? {
          codigo: cargo.codigo ?? '',
          sigla: cargo.hospital?.sigla ?? '',
          puesto: cargo.literalPuesto ?? '',
          especialidad: cargo.especialidad ?? '',
          enValidacion: cargo.estado === 'validacion_vacante',
          persona: cargo.ocupacionActual?.persona ?? cargo.historial?.[0]?.persona ?? null,
          escalafon: escalafonLabel(cargo.escalafon?.nombre ?? ''),
        }
      : null

  // Refresca solo las etiquetas del cargo tras asignar/quitar una, sin pisar los
  // campos derivados (algunos editables como CUIL/nombre en alta manual).
  async function refrescarEtiquetasCargo() {
    if (!cargo) return
    try {
      const res = await apiClient.get<{ data: CargoDetail }>(`/api/v1/cargos/${cargo.id}`)
      const det = res.data.data
      setCargo((prev) => (prev ? { ...prev, etiquetas: det.etiquetas ?? [] } : prev))
    } catch {
      // Silencioso: el EtiquetasControl ya muestra su propio toast en error de
      // asignación/quita; un fallo de refresco no debe bloquear el formulario.
    }
  }

  function aplicarCargo(det: CargoDetail) {
    const d = derivarDesdeCargo(det)
    setCargo(det)
    setCuil(d.cuil)
    setNombreApellido(d.nombreApellido)
    setCodigoRegistro(d.codigoRegistro)
    setEscalfon(d.escalafon)
    setPouPof(d.pouPof)
    setPuesto(d.puesto)
    setEspecialidad(d.especialidad)
    // Si el cargo trajo especialidad, el campo queda readonly; si vino vacía,
    // habilitamos la edición (elegir entre las especialidades del puesto).
    setEspecialidadVinoDelCargo(!!d.especialidad)
  }

  function aplicarCargoDim(c: CargoDim) {
    const d = derivarDesdeCargoDim(c)
    setCargo(null)
    setCargoDim(c)
    setCuil(d.cuil)
    setNombreApellido(d.nombreApellido)
    setCodigoRegistro(d.codigoRegistro)
    setEscalfon(d.escalafon)
    setPouPof(d.pouPof)
    setPuesto(d.puesto)
    setEspecialidad(d.especialidad)
    // Autocompletar EX Baja desde el expediente de baja del puesto anterior (si no hay uno ya cargado)
    if (c.docRespBaja && !exBaja) setExBaja(c.docRespBaja)
    // En dim la especialidad es la del cargo (queda en el concurso): no se edita.
    setEspecialidadVinoDelCargo(true)
  }

  function seleccionarCargoDim(c: CargoDim) {
    setModalAbierto(false)
    setError('')
    aplicarCargoDim(c)
  }

  // Baja preseleccionada desde Cobertura de vacantes: ?codigoCargo=... precarga el cargo.
  useEffect(() => {
    if (!modoDim || !codigoCargoPre) return
    setCargandoCargo(true)
    buscarCargosDim({ codigoCargo: codigoCargoPre, limit: 1 })
      .then((rows) => { if (rows[0]) aplicarCargoDim(rows[0]) })
      .catch(() => setError('No se pudo precargar el cargo de la baja. Buscalo manualmente.'))
      .finally(() => setCargandoCargo(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function seleccionarCargo(c: Cargo) {
    setModalAbierto(false)
    setCargandoCargo(true)
    setError('')
    try {
      const res = await apiClient.get<{ data: CargoDetail }>(`/api/v1/cargos/${c.id}`)
      const det = res.data.data
      if (!det || !det.id) {
        setError(`Respuesta inesperada del servidor al cargar cargo ${c.id}`)
        return
      }
      setCargoDim(null)
      aplicarCargo(det)
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'Error desconocido'
      setError(`No se pudo cargar el cargo: ${msg}`)
    } finally {
      setCargandoCargo(false)
    }
  }

  function handleOrigenChange(v: string) {
    setOrigen(v)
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
    if (modoDim) {
      // En el flujo dim siempre se genera concurso: no hay paso 2.
      setGeneraConcurso(true)
      setPaso(3)
    } else if (sinConcurso) {
      setGeneraConcurso(false)
      setPaso(3)
    } else {
      setPaso(2)
    }
  }

  // ── body compartido para POST/PATCH ──
  function buildBody(conConcurso: boolean): Record<string, unknown> {
    return {
      cargoId: cargo!.id,
      hospitalId: cargo!.hospitalId,
      personaId: cargo!.ocupacionActual?.personaId ?? cargo!.historial?.[0]?.personaId ?? undefined,
      fechaBaja: fechaBaja || undefined,
      motivo: motivo || undefined,
      tipoBaja: motivo || undefined,
      tipificadorOrigen: origen || undefined,
      eeBaja: exBaja || undefined,
      partida: partida || undefined,
      docRespaldatoria: docRespaldatoria || undefined,
      fechaPaseParalelo: fechaPaseParalelo || undefined,
      cargaHoraria: cargaHoraria ? Number(cargaHoraria) : undefined,
      observaciones: observaciones || undefined,
      especialidad: especialidad || undefined,
      generaConcurso: conConcurso,
      ...(conConcurso && {
        // Propaga el tipo elegido en "Origen" al concurso que se genera.
        // tipoConcurso NO se manda: se define en Etapa 1 del concurso.
        motivoConcurso: origenToMotivoConcurso(origen),
      }),
      ...(!conConcurso && { destinoCargo }),
    }
  }

  const mutCrear = useMutation({
    mutationFn: async (conConcurso: boolean) => {
      if (modoDim && cargoDim) {
        // B-17: el concurso se crea en dim_concurso (+ cph/ceetps), sin tocar bajas/cargos legacy.
        return crearAltaPorBajaDim({
          codigoCargo: cargoDim.codigoCargo,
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
        }) as unknown as Baja
      }
      const body = buildBody(conConcurso)
      if (modoEdicion) {
        // Sale del borrador → confirmada directamente
        const res = await apiClient.patch<{ data: Baja }>(`/api/v1/bajas/${bajaId}`, { ...body, estado: 'confirmada' })
        return res.data.data
      }
      const res = await apiClient.post<{ data: Baja }>('/api/v1/bajas', body)
      return res.data.data
    },
  })

  const mutBorrador = useMutation({
    mutationFn: async () => {
      // Borrador: solo datos del paso 1, sin tocar generaConcurso ni tipoConcurso
      // El usuario todavía no decidió si genera concurso (eso es paso 2)
      const body: Record<string, unknown> = {
        cargoId: cargo!.id,
        hospitalId: cargo!.hospitalId,
        personaId: cargo!.ocupacionActual?.personaId ?? cargo!.historial?.[0]?.personaId ?? undefined,
        fechaBaja: fechaBaja || undefined,
        motivo: motivo || undefined,
        tipoBaja: motivo || undefined,
        tipificadorOrigen: origen || undefined,
        eeBaja: exBaja || undefined,
        partida: partida || undefined,
        docRespaldatoria: docRespaldatoria || undefined,
        fechaPaseParalelo: fechaPaseParalelo || undefined,
        cargaHoraria: cargaHoraria ? Number(cargaHoraria) : undefined,
        observaciones: observaciones || undefined,
        especialidad: especialidad || undefined,
        estado: 'resolucion_a_la_firma',
        // Si ya pasó por paso 2 y decidió, preservar la decisión
        ...(generaConcurso !== null && {
          generaConcurso,
          ...(generaConcurso && { motivoConcurso: origenToMotivoConcurso(origen) }),
          ...(!generaConcurso && { destinoCargo }),
        }),
      }
      if (modoEdicion) {
        const res = await apiClient.patch<{ data: Baja }>(`/api/v1/bajas/${bajaId}`, body)
        return res.data.data
      }
      const res = await apiClient.post<{ data: Baja }>('/api/v1/bajas', body)
      return res.data.data
    },
  })

  async function guardarBorrador() {
    if (!cargo) return
    setGuardando(true); setError(''); setGuardadoOk(false)
    try {
      const baja = await mutBorrador.mutateAsync()
      setGuardadoOk(true)
      setTimeout(() => setGuardadoOk(false), 3000)
      if (!modoEdicion) {
        const qs = sinConcurso ? '?sinConcurso=1' : ''
        navigate(`/cargos/baja/${baja.id}/editar${qs}`)
      }
    } catch {
      setError('No se pudo guardar el borrador.')
    } finally {
      setGuardando(false)
    }
  }

  // Anular borrador: solo disponible en modo edición sobre una baja en
  // 'resolucion_a_la_firma'. Lleva la baja a 'anulada' sin tocar el cargo.
  const puedeAnular = modoEdicion && (bajaExistente?.estado as string | undefined) === 'resolucion_a_la_firma'

  const mutAnular = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ data: Baja }>(`/api/v1/bajas/${bajaId}/anular`)
      return res.data.data
    },
  })

  async function anular() {
    if (!bajaId) return
    if (!window.confirm('¿Anular esta baja? El borrador quedará anulado y el cargo no se modifica.')) return
    setGuardando(true); setError('')
    try {
      await mutAnular.mutateAsync()
      queryClient.invalidateQueries({ queryKey: ['bajas'] })
      navigate('/cargos/alta-por-baja')
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? ''
      setError(msg || 'No se pudo anular la baja. Intentá de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  async function confirmar(conConcurso: boolean) {
    if (!cargoSel) return
    setGuardando(true); setError('')
    try {
      await mutCrear.mutateAsync(conConcurso)
      if (conConcurso) {
        // El concurso nace sin tipo (se define en Etapa 1): ir a la bandeja
        navigate('/cargos/concurso')
      } else {
        navigate(sinConcurso ? '/cargos/baja' : '/cargos/alta-por-baja')
      }
    } catch (e: any) {
      const status = e?.response?.status
      const data = e?.response?.data
      const detalle = data?.error?.details
        ? Object.values<string[]>(data.error.details).flat().join(' · ')
        : ''
      const msg = detalle || data?.message || data?.error?.message || e?.message || ''
      // 409: ya existe concurso abierto para este cargo
      if (status === 409 && conConcurso) {
        navigate('/cargos/concurso')
        return
      }
      setError(msg || 'No se pudo registrar la baja. Intentá de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  const volverUrl = sinConcurso ? '/cargos/baja' : '/cargos/alta-por-baja'

  return (
    <>
      {modalAbierto && (
        <ModalBuscarCargo
          origen={origen}
          modoDim={modoDim}
          onSeleccionar={seleccionarCargo}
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
            ← {sinConcurso ? 'Baja de Cargos' : 'Gestión de Cargos'}
          </Link>
          <span className="text-gray-300">/</span>
          <span className="text-gray-500">{modoEdicion ? 'Editar Baja' : 'Nueva Baja'}</span>
        </div>

        {/* stepper */}
        <div className="flex items-center">
          {(sinConcurso || modoDim
            ? ['Datos de la baja', 'Confirmación']
            : ['Datos de la baja', '¿Genera concurso?', 'Confirmación']
          ).map((label, i, arr) => {
            // mapear índice visual al paso real
            const pasoReal: Paso = sinConcurso || modoDim
              ? ([1, 3] as Paso[])[i]
              : ([1, 2, 3] as Paso[])[i]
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
              <h1 className="font-primary text-lg font-bold text-gray-900">
                {modoEdicion ? 'Editar baja' : 'Datos de la baja'}
              </h1>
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
                      disabled={!!origenFijado || modoEdicion}
                      className="input h-10 w-full disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                    >
                      <option value="">Seleccioná...</option>
                      {OPCIONES_ORIGEN.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Field>
                  <Field label="EX Baja">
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
                        const p = cargoSel.persona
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

                {/* Etiquetas del cargo — disponibles en cualquier formulario que
                    gestione un cargo. Solo se muestran cuando hay un cargo
                    seleccionado. */}
                {cargo && !cargandoCargo && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500">Etiquetas:</span>
                    <EtiquetasControl
                      entidad="cargo"
                      entidadId={cargo.id}
                      asignadas={cargo.etiquetas ?? []}
                      onCambio={refrescarEtiquetasCargo}
                    />
                  </div>
                )}

                {!cargandoCargo && !cargoSel && (
                  <button
                    type="button"
                    onClick={() => setModalAbierto(true)}
                    className="w-full h-10 border-2 border-dashed border-gray-300 rounded-lg text-sm text-gray-400 hover:border-secondary hover:text-secondary transition-colors"
                  >
                    + Asignar cargo de baja
                  </button>
                )}
              </Section>

              {/* Datos funcionales */}
              <Section title="Datos funcionales">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Field label="CUIL">
                    <input
                      type="text"
                      value={cuil}
                      readOnly={!!cargoSel}
                      onChange={(e) => setCuil(e.target.value.replace(/\D/g, '').slice(0, 11))}
                      placeholder="20123456789"
                      className={`input h-10 w-full ${cargoSel ? 'bg-gray-50 text-gray-600' : ''}`}
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Apellido y Nombre">
                      <input
                        type="text"
                        value={nombreApellido}
                        readOnly={!!cargoSel}
                        onChange={(e) => setNombreApellido(e.target.value)}
                        className={`input h-10 w-full ${cargoSel ? 'bg-gray-50 text-gray-600' : ''}`}
                      />
                    </Field>
                  </div>
                  <Field label="Código de registro">
                    <ReadonlyInput value={codigoRegistro} />
                  </Field>
                  <Field label="Carrera">
                    <ReadonlyInput value={escalafon} />
                  </Field>
                  <Field label="POU/POF">
                    <ReadonlyInput value={pouPof} />
                  </Field>
                  <Field label="Puesto" required>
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
                  <Field label={esRetencion ? 'Fecha de retención' : 'Fecha de baja'} required>
                    <input
                      type="date"
                      value={fechaBaja}
                      onChange={(e) => setFechaBaja(e.target.value)}
                      className="input h-10 w-full"
                    />
                  </Field>
                  {esRetencion && modoDim && (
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
                      {OPCIONES_MOTIVO_BAJA.map((m) => <option key={m} value={m}>{m}</option>)}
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
                {puedeAnular && (
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={anular}
                    className="px-4 h-10 rounded-lg border-2 border-danger text-danger text-sm font-semibold hover:bg-danger hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Anular baja
                  </button>
                )}
                <p className="text-xs text-gray-400">
                  {[!cargoSel && 'Asigná un cargo', !fechaBaja && 'Completá la fecha', !motivo && 'Seleccioná un motivo'].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {guardadoOk && <span className="text-sm text-green-600 font-medium">✓ Guardado</span>}
                {error && <span className="text-sm text-danger">{error}</span>}
                {modoEdicion && (
                  <button className="btn-outline" onClick={() => navigate(volverUrl)}>← Volver</button>
                )}
                {/* Alta por Baja con concurso (dim): sin borrador, no se crea la baja legacy. */}
                {!modoDim && (
                  <button className="btn-outline" disabled={!cargo || guardando} onClick={() => conAvisoDiferidos(guardarBorrador)}>
                    {guardando ? 'Guardando...' : 'Guardar borrador'}
                  </button>
                )}
                <button className="btn-primary" disabled={!paso1Valido} onClick={() => conAvisoDiferidos(avanzar)}>
                  Continuar →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── PASO 2 ── */}
        {paso === 2 && (
          <div className="bg-white rounded-lg shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="font-primary text-lg font-bold text-gray-900">¿Esta baja genera concurso?</h2>
              {cargo && (
                <p className="text-sm text-gray-500 mt-0.5">
                  Cargo <strong className="font-mono">{cargo.codigo}</strong> — {cargo.hospital?.sigla} · {cargo.literalPuesto}
                </p>
              )}
            </div>
            <div className="p-6 space-y-3">
              {[
                { val: true,  titulo: 'Sí, genera concurso', desc: `Se registra la baja y se abre el seguimiento del concurso para el cargo ${cargo?.codigo ?? ''}. El tipo (CPH o CEETPS) se define en la Etapa 1 del concurso.` },
                { val: false, titulo: 'No, solo registrar la baja', desc: 'La baja queda registrada sin generar concurso.' },
              ].map(({ val, titulo, desc }) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setGeneraConcurso(val)}
                  className={[
                    'w-full text-left p-4 rounded-lg border-2 transition-colors',
                    generaConcurso === val
                      ? val ? 'border-secondary bg-blue-50' : 'border-gray-500 bg-gray-50'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50',
                  ].join(' ')}
                >
                  <div className="flex items-start gap-3">
                    <span className={[
                      'w-5 h-5 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center',
                      generaConcurso === val
                        ? val ? 'border-secondary bg-secondary' : 'border-gray-600 bg-gray-600'
                        : 'border-gray-300',
                    ].join(' ')}>
                      {generaConcurso === val && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                    <div>
                      <p className="font-semibold text-gray-900">{titulo}</p>
                      <p className="text-sm text-gray-500 mt-0.5">{desc}</p>
                    </div>
                  </div>
                </button>
              ))}
              {generaConcurso === false && (
                <div className="mt-2 pl-2 space-y-2">
                  <p className="text-xs font-semibold text-gray-600">¿Cómo queda el cargo?</p>
                  {[
                    { val: 'no_vigente' as const, titulo: 'No vigente', desc: 'El cargo se da de baja definitivamente.' },
                    { val: 'vigente_vacante' as const, titulo: 'Vigente vacante', desc: 'El cargo sigue activo pero sin ocupante (ej. se cubrirá por designación directa).' },
                  ].map(({ val, titulo, desc }) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDestinoCargo(val)}
                      className={[
                        'w-full text-left p-3 rounded-lg border-2 transition-colors',
                        destinoCargo === val ? 'border-navy bg-navy/5' : 'border-gray-200 hover:border-gray-300',
                      ].join(' ')}
                    >
                      <div className="flex items-start gap-3">
                        <span className={[
                          'w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center',
                          destinoCargo === val ? 'border-navy bg-navy' : 'border-gray-300',
                        ].join(' ')}>
                          {destinoCargo === val && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                        <div>
                          <p className="font-semibold text-sm text-gray-900">{titulo}</p>
                          <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
              <button className="btn-outline" onClick={() => setPaso(1)}>← Volver</button>
              <button className="btn-primary" disabled={generaConcurso === null} onClick={() => setPaso(3)}>
                Continuar →
              </button>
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
                <Row label="EX Baja"          value={exBaja} />
                <Row label="Partida presup."  value={partida} />
                <Row label="Agente"           value={nombreApellido} />
                <Row label="CUIL"             value={cuil} />
                <Row label="Código registro"  value={codigoRegistro} />
                <Row label="Carrera"          value={escalafon} />
                <Row label="POU/POF"          value={pouPof} />
                <Row label="Puesto"           value={puesto} />
                <Row label="Especialidad"     value={especialidad} />
                <Row label={esRetencion ? 'Fecha de retención' : 'Fecha de baja'} value={fechaBaja} />
                <Row label="Carga horaria"    value={cargaHoraria ? `${cargaHoraria} hs` : ''} />
                <Row label="Motivo"           value={motivo} />
                {docRespaldatoria && <Row label="Doc. respaldatoria" value={docRespaldatoria} />}
                {fechaPaseParalelo && <Row label="F. pase paralelo"  value={fechaPaseParalelo} />}
                {observaciones     && <Row label="Observaciones"     value={observaciones} />}
              </div>
              <div className={[
                'rounded-lg p-4 flex items-start gap-3',
                generaConcurso ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50 border border-gray-200',
              ].join(' ')}>
                <span className="text-xl">{generaConcurso ? '⚖️' : '📋'}</span>
                <p className={`font-semibold text-sm ${generaConcurso ? 'text-blue-800' : 'text-gray-700'}`}>
                  {generaConcurso
                    ? 'Se registrará la baja y se abrirá el seguimiento del concurso. El tipo (CPH o CEETPS) se define en la Etapa 1.'
                    : destinoCargo === 'vigente_vacante'
                      ? 'Se registrará la baja sin generar concurso. El cargo quedará vigente vacante.'
                      : 'Se registrará la baja sin generar concurso. El cargo pasará a no vigente.'}
                </p>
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
              <button className="btn-outline" disabled={guardando} onClick={() => setPaso(sinConcurso || modoDim ? 1 : 2)}>
                ← Volver
              </button>
              <div className="flex items-center gap-3">
                {error && <span className="text-sm text-danger">{error}</span>}
                <button className="btn-primary" disabled={guardando} onClick={() => confirmar(generaConcurso === true)}>
                  {guardando ? 'Registrando...' : generaConcurso ? 'Registrar baja e iniciar concurso →' : 'Registrar baja'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
