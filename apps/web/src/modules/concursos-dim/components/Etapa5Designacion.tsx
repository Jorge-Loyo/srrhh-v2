import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import { useToast } from '@/shared/components/ui/useToast'
import {
  mensajeDeError, useAsignarDesignadoDim, useDesignacionEstadoDim, useDesignarDim, usePatchConcursoDim,
} from '../hooks/useConcursoDim'
import type { ConcursoDimDetalle } from '../lib/etapa1'
import { etapa5Habilitada } from '../lib/etapas2a5'
const CLS = 'h-10 px-3 border border-gray-300 rounded w-full min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary disabled:bg-gray-100'
const TARJETA = 'rounded-lg border border-gray-200 bg-white px-4 py-3 flex flex-wrap items-end gap-3'
const aInput = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')
const aTexto = (v: unknown) => (typeof v === 'string' ? v : '')
interface PersonaBusqueda { id: string; apellidoNombre: string; cuil: string; numeroDoc?: string | null; especialidadCph?: string | null }
interface RolSial { idSialRol: string; codigoCargo: string | null; literalPuesto: string | null; hospitalSigla: string | null }
type Modo = 'designar' | 'asignar' | 'manual'
interface Props {
  concurso: ConcursoDimDetalle
  /** null = editable; si no, el motivo por el que la etapa se muestra en solo lectura. */
  motivoLectura: string | null
}
/** Etapa 5 del wizard CPH sobre dim_*: pasos de la designación, designar / asignar designado y validación contra el padrón. */
export function Etapa5Designacion({ concurso, motivoLectura }: Props) {
  const id = concurso.id
  const cph = (concurso.cph ?? {}) as Record<string, unknown>
  const { toast, ToastUI } = useToast()
  const patch = usePatchConcursoDim('cph', id)
  const designar = useDesignarDim('cph', id)
  const asignar = useAsignarDesignadoDim('cph', id)
  const habilitada = etapa5Habilitada(cph)
  const deshab = motivoLectura !== null || !habilitada
  const { data: v } = useDesignacionEstadoDim('cph', id, habilitada)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const guardado = {
    eeDesignacion: aTexto(cph.eeDesignacion), cargaDocumentacion: cph.cargaDocumentacion === true, fechaAptoMedico: aInput(cph.fechaAptoMedico),
    fechaIte: aInput(cph.fechaIte), proyectoResolucion: cph.proyectoResolucion === true, resoALaFirma: cph.resoALaFirma === true,
    resolucionDesignacion: aTexto(cph.resolucionDesignacion), fechaResolucion: aInput(cph.fechaResolucion), cargoSial: aTexto(cph.cargoSial),
  }
  const [form, setForm] = useState(guardado)
  const firma = JSON.stringify(guardado)
  useEffect(() => { setForm(guardado) }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps
  async function registrar(campos: Record<string, unknown>, ok: string) {
    setErrorAccion(null)
    try {
      await patch.mutateAsync(campos)
      toast.success(ok)
    } catch (e) {
      setErrorAccion(mensajeDeError(e))
    }
  }
  // ── Modal de designación ──
  const [modo, setModo] = useState<Modo | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [persona, setPersona] = useState<PersonaBusqueda | null>(null)
  const [fechaDesde, setFechaDesde] = useState('')
  const [idSialRol, setIdSialRol] = useState('')
  const [manual, setManual] = useState({ cuil: '', nombre: '', idSial: '' })
  const [errorModal, setErrorModal] = useState<string | null>(null)
  const cuilManual = manual.cuil.replace(/\D/g, '')
  function abrir(m: Modo) {
    setModo(m); setPersona(null); setFechaDesde(''); setIdSialRol(''); setManual({ cuil: '', nombre: '', idSial: '' }); setErrorModal(null)
    // Con un candidato reservado en la etapa 4 se precarga su CUIL en el buscador.
    setBusqueda(m !== 'manual' ? (v?.inscripto?.cuil ?? '').replace(/\D/g, '') : '')
  }
  const { data: encontradas = [] } = useQuery({
    queryKey: ['personas-busqueda', busqueda.trim()],
    enabled: (modo === 'designar' || modo === 'asignar') && busqueda.trim().length >= 2,
    queryFn: async () => (await apiClient.get<{ data: PersonaBusqueda[] }>('/api/v1/personas', { params: { search: busqueda.trim(), limit: 10 } })).data.data,
  })
  const { data: roles = [] } = useQuery({
    queryKey: ['persona-sial-roles', persona?.id],
    enabled: modo === 'designar' && !!persona,
    queryFn: async () => (await apiClient.get<{ data: RolSial[] }>(`/api/v1/personas/${persona!.id}/sial-roles`)).data.data,
  })
  const { data: coincidenciaManual = null } = useQuery({
    queryKey: ['personas-busqueda-manual', cuilManual],
    enabled: modo === 'manual' && cuilManual.length === 11,
    queryFn: async () => {
      const r = (await apiClient.get<{ data: PersonaBusqueda[] }>('/api/v1/personas', { params: { search: cuilManual, limit: 5 } })).data.data
      return r.find((p) => p.cuil.replace(/\D/g, '') === cuilManual) ?? null
    },
  })
  async function confirmarModal() {
    setErrorModal(null)
    try {
      if (modo === 'designar' && persona) {
        await designar.mutateAsync({ personaId: persona.id, fechaDesde, ...(idSialRol ? { idSialRol } : {}) })
        toast.success('Designación registrada.')
      } else if (modo === 'asignar' && persona) {
        await asignar.mutateAsync({ personaId: persona.id })
        toast.success('Persona designada vinculada. El cargo se ocupa cuando aparezca en el padrón.')
      } else if (modo === 'manual') {
        await asignar.mutateAsync({ refCuil: cuilManual, refNombre: manual.nombre.trim(), ...(manual.idSial.trim() ? { idSialRol: manual.idSial.trim() } : {}) })
        toast.success('Referencia guardada.')
      }
      setModo(null)
    } catch (e) {
      setErrorModal(mensajeDeError(e))
    }
  }
  const pendiente = designar.isPending || asignar.isPending
  const puedeConfirmar =
    modo === 'designar' ? !!persona && !!fechaDesde
    : modo === 'asignar' ? !!persona
    : cuilManual.length === 11 && manual.nombre.trim().length > 0
  const val = v?.validacion
  const cfg =
    val?.estado === 'validado' ? { cls: 'bg-green-50 border-green-200 text-green-800', icon: '✅', t: 'Asignación validada' }
    : val?.estado === 'rol_no_coincide' ? { cls: 'bg-amber-50 border-amber-200 text-amber-800', icon: '⚠', t: 'Rol del padrón no coincide' }
    : val?.estado === 'esperando_padron' ? { cls: 'bg-blue-50 border-blue-200 text-blue-800', icon: '⏳', t: 'A la espera del padrón' }
    : { cls: 'bg-blue-50 border-blue-200 text-blue-800', icon: '⏳', t: 'Persona no encontrada en el padrón' }
  const ocup = v?.ocupacionVigente ?? v?.ultimaOcupacion ?? null
  const sinDesignado = !cph.personaDesignadaId && !cph.designadoRefCuil && !cph.designadoRefNombre
  const conReferencia = !cph.personaDesignadaId && !!(cph.designadoRefCuil || cph.designadoRefNombre)
  const finalizado = concurso.estado === 'finalizado'
  const paso = (label: string, nombre: string, campos: Record<string, unknown>, ok: string, tipo: 'text' | 'date') => (
    <div className={TARJETA}>
      <div className="flex-1 min-w-[200px]">
        <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
        <input type={tipo} className={CLS} value={(form as Record<string, unknown>)[nombre] as string} disabled={deshab}
          onChange={(e) => setForm((f) => ({ ...f, [nombre]: e.target.value }))} />
      </div>
      {!deshab && <button className="btn-primary text-sm shrink-0" disabled={patch.isPending} onClick={() => registrar(campos, ok)}>Registrar</button>}
    </div>
  )
  const pasoCheck = (label: string, nombre: 'cargaDocumentacion' | 'proyectoResolucion' | 'resoALaFirma', ok: string) => (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3 flex items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" className="checkbox" checked={form[nombre]} disabled={deshab} onChange={(e) => setForm((f) => ({ ...f, [nombre]: e.target.checked }))} />
        {label}
      </label>
      {!deshab && <button className="btn-primary text-sm shrink-0" disabled={patch.isPending} onClick={() => registrar({ [nombre]: form[nombre] }, ok)}>Registrar</button>}
    </div>
  )
  return (
    <div className="space-y-5">
      {ToastUI}
      {motivoLectura && <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">{motivoLectura}</p>}
      {!habilitada && (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">Esta etapa se habilita cuando la etapa 4 tiene la fecha de IFACS cargada.</p>
      )}
      {errorAccion && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorAccion}</p>}
      {/* Designar (oficial) o asignar al designado sin ocupar el cargo */}
      {habilitada && sinDesignado && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-blue-800">Designar persona</p>
            <p className="mt-0.5 text-xs text-blue-600">
              «Designar» registra a la persona en el concurso y lo marca finalizado; no crea la ocupación del cargo, que llega con el padrón.
              «Asignar designado» solo vincula a la persona, sin cambiar el estado del concurso.
            </p>
          </div>
          {!deshab && (
            <div className="flex shrink-0 flex-col gap-2">
              {!finalizado && <button className="btn-primary text-sm" onClick={() => abrir('designar')}>👤 Designar</button>}
              <button className="btn-secondary text-sm" onClick={() => abrir('asignar')}>👤 Asignar designado</button>
              <button className="btn-secondary text-sm" onClick={() => abrir('manual')}>✍ Carga manual por referencia</button>
            </div>
          )}
        </div>
      )}
      {habilitada && conReferencia && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-blue-800">✍ Designado cargado por referencia</p>
            <p className="mt-1 text-sm font-bold text-gray-900">{aTexto(cph.designadoRefNombre) || '—'}</p>
            <p className="text-xs text-gray-600">
              {!!cph.designadoRefCuil && <>CUIL <span className="font-mono">{aTexto(cph.designadoRefCuil)}</span></>}
              {!!cph.designadoRefIdSialRol && <> · ID SIAL rol <span className="font-mono">{aTexto(cph.designadoRefIdSialRol)}</span></>}
            </p>
            <p className="mt-0.5 text-xs text-blue-600">A la espera del padrón. Cuando la persona aparezca con este CUIL se valida la asignación.</p>
          </div>
          {!deshab && <button className="btn-secondary shrink-0 text-sm" onClick={() => abrir('manual')}>✏ Editar referencia</button>}
        </div>
      )}
      {/* Panel de validación contra el padrón */}
      {habilitada && v && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <div className={`border-b px-4 py-3 ${cfg.cls}`}>
            <div className="flex items-center gap-2"><span>{cfg.icon}</span><span className="text-sm font-semibold">{cfg.t}</span></div>
            {val?.mensaje && <p className="mt-1 text-xs">{val.mensaje}</p>}
            {val?.idSialRolValidado && <p className="mt-1 text-xs">ID SIAL Rol validado: <span className="font-mono font-semibold">{val.idSialRolValidado}</span></p>}
          </div>
          {v.persona ? (
            <div className="space-y-2 px-4 py-3">
              <p className="text-sm font-bold text-gray-900">{v.persona.apellidoNombre}</p>
              <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-gray-600 sm:grid-cols-2">
                <p>CUIL: <span className="font-mono text-gray-800">{v.persona.cuil}</span></p>
                {v.persona.numeroDoc && <p>{v.persona.tipoDoc ?? 'DNI'}: <span className="text-gray-800">{v.persona.numeroDoc}</span></p>}
                {v.persona.especialidadCph && <p>Especialidad CPH: <span className="text-gray-800">{v.persona.especialidadCph}</span></p>}
                {v.persona.mailLaboral && <p>Mail laboral: <span className="text-gray-800">{v.persona.mailLaboral}</span></p>}
                {v.persona.telefono && <p>Tel: <span className="text-gray-800">{v.persona.telefono}</span></p>}
                {(v.persona.domicilio || v.persona.localidad || v.persona.provincia) && (
                  <p className="sm:col-span-2">Domicilio: <span className="text-gray-800">{[v.persona.domicilio, v.persona.localidad, v.persona.provincia].filter(Boolean).join(', ')}</span></p>
                )}
                <p>Estado: <span className="text-gray-800">{v.persona.activo ? 'Activo' : 'Inactivo'}</span></p>
              </div>
              {ocup && (
                <div className="space-y-1 border-t border-gray-100 pt-2">
                  <p className="text-xs font-semibold text-gray-700">
                    {v.ocupacionVigente ? 'Cargo actual' : 'Último cargo'}
                    {!v.ocupacionVigente && ocup.hasta && <span className="font-normal text-gray-400"> (hasta {ocup.hasta.slice(0, 10)})</span>}
                  </p>
                  <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-gray-600 sm:grid-cols-2">
                    <p>ID SIAL Rol: <span className="font-mono text-gray-800">{ocup.idSialRol}</span></p>
                    <p>Cargo: <span className="text-gray-800">{ocup.cargoCodigo ?? ocup.cargoIdSial}</span></p>
                    {ocup.literalPuesto && <p>Puesto: <span className="text-gray-800">{ocup.literalPuesto}</span></p>}
                    {ocup.escalafonNombre && <p>Carrera: <span className="text-gray-800">{ocup.escalafonNombre}</span></p>}
                    {(ocup.especialidad ?? ocup.especialidadLegacy) && <p>Especialidad: <span className="text-gray-800">{ocup.especialidad ?? ocup.especialidadLegacy}</span></p>}
                    {ocup.hospitalSigla && <p>Hospital: <span className="text-gray-800">{ocup.hospitalSigla}</span></p>}
                    <p>Estado del cargo: <span className="text-gray-800">{ocup.cargoEstado}</span></p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(ocup.situacionRevista ?? '').toLowerCase().includes('reten') && (
                      <span className="rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">🔶 Retención de cargo</span>
                    )}
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${ocup.carreraCoincide ? 'border-green-200 bg-green-100 text-green-800' : 'border-gray-200 bg-gray-100 text-gray-600'}`}>
                      Carrera {ocup.carreraCoincide ? '✓' : '✗'}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${ocup.especialidadCoincide ? 'border-green-200 bg-green-100 text-green-800' : 'border-gray-200 bg-gray-100 text-gray-600'}`}>
                      Especialidad {ocup.especialidadCoincide ? '✓' : '✗'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : v.inscripto ? (
            <div className="space-y-2 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Datos del orden de mérito</p>
              <p className="text-sm font-bold text-gray-900">{v.inscripto.apellido}, {v.inscripto.nombre}</p>
              <p className="text-xs text-gray-600">CUIL: <span className="font-mono text-gray-800">{v.inscripto.cuil ?? '—'}</span></p>
              <p className="text-xs text-gray-400">Todavía no figura en el padrón. A la espera del archivo semanal.</p>
            </div>
          ) : (
            <div className="px-4 py-3 text-xs text-gray-500">
              {v.cuil
                ? <>CUIL del ganador: <span className="font-mono text-gray-700">{v.cuil}</span>. Todavía no figura en el padrón.</>
                : 'Todavía no hay un candidato reservado ni designado para este concurso.'}
            </div>
          )}
        </div>
      )}
      {/* Pasos de la designación */}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-gray-800">Pasos de la designación</p>
        {paso('EE de designación (TAD)', 'eeDesignacion', { eeDesignacion: form.eeDesignacion || null }, 'EE de designación registrado.', 'text')}
        {pasoCheck('Carga de documentación', 'cargaDocumentacion', 'Carga de documentación registrada.')}
        {paso('Fecha apto médico', 'fechaAptoMedico', { fechaAptoMedico: form.fechaAptoMedico || null }, 'Fecha de apto médico registrada.', 'date')}
        {paso('Fecha ITE', 'fechaIte', { fechaIte: form.fechaIte || null }, 'Fecha ITE registrada.', 'date')}
        {pasoCheck('Proyecto de resolución', 'proyectoResolucion', 'Proyecto de resolución registrado.')}
        {pasoCheck('Reso a la firma', 'resoALaFirma', 'Reso a la firma registrada.')}
        <div className={TARJETA}>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Resolución de designación</label>
            <input type="text" className={CLS} value={form.resolucionDesignacion} disabled={deshab} onChange={(e) => setForm((f) => ({ ...f, resolucionDesignacion: e.target.value }))} />
          </div>
          <div className="min-w-[160px]">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Fecha de resolución</label>
            <input type="date" className={CLS} value={form.fechaResolucion} disabled={deshab} onChange={(e) => setForm((f) => ({ ...f, fechaResolucion: e.target.value }))} />
          </div>
          {!deshab && (
            <button className="btn-primary text-sm shrink-0" disabled={patch.isPending}
              onClick={() => registrar({ resolucionDesignacion: form.resolucionDesignacion || null, fechaResolucion: form.fechaResolucion || null }, 'Resolución de designación registrada.')}>
              Registrar
            </button>
          )}
        </div>
        {paso('Cargo SIAL (alta)', 'cargoSial', { cargoSial: form.cargoSial || null }, 'Cargo SIAL registrado.', 'text')}
      </div>
      {modo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="mx-4 w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4">
              <h3 className="font-primary font-bold text-gray-900">
                {modo === 'designar' ? 'Registrar designación' : modo === 'asignar' ? 'Asignar persona designada' : 'Carga manual por referencia'}
              </h3>
              <p className="mt-0.5 text-xs text-gray-500">
                {modo === 'designar'
                  ? 'Registra a la persona designada y marca el concurso como finalizado. No crea la ocupación del cargo: eso pasa cuando la persona aparece en el padrón.'
                  : modo === 'asignar'
                    ? 'Solo vincula a la persona que ganó el concurso. No ocupa el cargo ni cambia el estado del concurso.'
                    : 'Para quien no está en la base de personas. Se guarda solo la referencia (CUIL + nombre); la persona se vincula cuando el padrón la traiga.'}
              </p>
            </div>
            <div className="space-y-4 px-6 py-5">
              {modo !== 'manual' ? (
                <div>
                  <label className="mb-1 block text-sm font-semibold text-gray-700">Buscar persona (nombre, CUIL o DNI) <span className="text-danger">*</span></label>
                  <input type="text" className={CLS} value={busqueda} placeholder="Escribí al menos 2 caracteres…" onChange={(e) => { setBusqueda(e.target.value); setPersona(null) }} />
                  {busqueda.trim().length >= 2 && (
                    <div className="mt-2 max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                      {encontradas.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-gray-400">Sin resultados para «{busqueda.trim()}».</p>
                      ) : encontradas.map((p) => (
                        <button key={p.id} type="button" onClick={() => { setPersona(p); setIdSialRol('') }}
                          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-gray-50 ${persona?.id === p.id ? 'bg-green-50' : ''}`}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-gray-800">{p.apellidoNombre}</span>
                            <span className="block text-xs text-gray-400"><span className="font-mono">CUIL {p.cuil ?? '—'}</span> · DNI {p.numeroDoc ?? '—'}{p.especialidadCph ? ` · ${p.especialidadCph}` : ''}</span>
                          </span>
                          {persona?.id === p.id && <span className="shrink-0 text-green-600">✓</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700">CUIL <span className="text-danger">*</span></label>
                    <input type="text" inputMode="numeric" className={`${CLS} font-mono`} value={manual.cuil} placeholder="11 dígitos" onChange={(e) => setManual((m) => ({ ...m, cuil: e.target.value }))} />
                    {manual.cuil.trim().length > 0 && cuilManual.length !== 11 && <p className="mt-1 text-xs text-amber-600">El CUIL debe tener 11 dígitos ({cuilManual.length} hasta ahora).</p>}
                    {cuilManual.length === 11 && (
                      <p className={`mt-2 rounded-lg border px-3 py-2 text-xs ${coincidenciaManual ? 'text-emerald-700' : 'text-blue-700'}`}>
                        {coincidenciaManual
                          ? `✓ Esta persona ya está en la base: ${coincidenciaManual.apellidoNombre}. Se vincula además de guardar la referencia.`
                          : 'No está en la base: se guarda solo la referencia hasta que el padrón la traiga.'}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700">Apellido y nombre <span className="text-danger">*</span></label>
                    <input type="text" className={CLS} value={manual.nombre} placeholder="Apellido, Nombre" onChange={(e) => setManual((m) => ({ ...m, nombre: e.target.value }))} />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700">ID SIAL rol (opcional)</label>
                    <input type="text" className={`${CLS} font-mono`} value={manual.idSial} placeholder="Si lo conocés, para el match directo con el padrón" onChange={(e) => setManual((m) => ({ ...m, idSial: e.target.value }))} />
                  </div>
                </div>
              )}
              {modo === 'designar' && persona && (
                <div>
                  <label className="mb-1 block text-sm font-semibold text-gray-700">ID SIAL Rol</label>
                  {roles.length > 0 ? (
                    <div className="overflow-hidden rounded-lg border border-gray-200">
                      <button type="button" onClick={() => setIdSialRol('')} className={`w-full border-b border-gray-100 px-3 py-2 text-left text-sm italic text-gray-500 ${idSialRol === '' ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                        Sin ID SIAL: pendiente de padrón
                      </button>
                      {roles.map((r) => (
                        <button key={r.idSialRol} type="button" onClick={() => setIdSialRol(r.idSialRol)}
                          className={`w-full border-b border-gray-100 px-3 py-2 text-left text-sm last:border-0 ${idSialRol === r.idSialRol ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                          <span className="font-mono text-gray-700">{r.idSialRol}</span>
                          {r.codigoCargo && <span className="ml-2 text-xs text-gray-400">{r.codigoCargo}</span>}
                          {r.literalPuesto && <span className="ml-1 text-xs text-gray-500">· {r.literalPuesto}</span>}
                          <span className="ml-1 text-xs text-gray-400">· {r.hospitalSigla}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-500">Esta persona no tiene roles activos en el padrón actual.</p>
                  )}
                </div>
              )}
              {modo === 'designar' && (
                <div>
                  <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha de inicio <span className="text-danger">*</span></label>
                  <input type="date" className={CLS} value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} />
                </div>
              )}
              {errorModal && <p role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{errorModal}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
              <button className="btn-outline" onClick={() => setModo(null)} disabled={pendiente}>Cancelar</button>
              <button className="btn-primary" disabled={!puedeConfirmar || pendiente} onClick={confirmarModal}>
                {pendiente ? 'Guardando…' : modo === 'designar' ? 'Confirmar designación' : modo === 'asignar' ? 'Vincular persona designada' : 'Guardar referencia'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
