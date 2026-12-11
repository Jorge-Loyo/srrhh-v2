import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@/modules/auth/hooks/useAuth'
import { can } from '@/shared/lib/can'
import { useToast } from '@/shared/components/ui/useToast'
import { capitalizar } from '@/shared/lib/utils'
import { AutorizacionBanner } from '../components/AutorizacionBanner'
import { ConfirmarCambiosModal } from '../components/ConfirmarCambiosModal'
import { DocumentosPanel } from '../components/DocumentosPanel'
import { SuspenderConcursoBoton } from '../components/SuspenderConcursoBoton'
import { Etapa1Form } from '../components/Etapa1Form'
import { Etapa2Jurado } from '../components/Etapa2Jurado'
import { Etapa3Inscripcion } from '../components/Etapa3Inscripcion'
import { Etapa4Ifacs } from '../components/Etapa4Ifacs'
import { Etapa5Designacion } from '../components/Etapa5Designacion'
import { EtapasSoloLectura } from '../components/EtapasSoloLectura'
import type { ContextoWizard } from '../lib/rutas'
import { motivoSoloLecturaEtapa } from '../lib/etapas2a5'
import { PanelSubEstadosDim, etiquetaSubEstado, subEstadoDe } from '../components/PanelSubEstadosDim'
import {
  mensajeDeError, useCatalogosEtapa1, useConcursoDim, useEvaluarEtapa1, useGuardarEtapa1,
} from '../hooks/useConcursoDim'
import {
  ETAPAS, armarBody, erroresDeCompletitud, formInicial, motivoSoloLectura,
  type EvaluacionEtapa1, type FormEtapa1, type TipoDim,
} from '../lib/etapa1'

const ETIQUETA_TIPO: Record<TipoDim, string> = { cph: 'CPH', ceetps: 'CEETPS' }
const CHIP = 'inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700'
const fecha = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : null)

/**
 * Wizard de concursos sobre dim_*: etapa 1 editable (caratulación); en CPH las etapas 2 (jurado y llamado) y 3 (inscripción, examen y orden de mérito) también son editables y las etapas 4 y 5 siguen en solo lectura.
 * Reemplaza a ConcursoCphWizard / ConcursoCeetpsWizard (que leían tablas legacy vacías).
 * Mantiene el aspecto del wizard anterior: encabezado sticky, etapas a la izquierda y sub-estados a la derecha.
 */
export function ConcursoDimWizard({ tipo, contexto }: { tipo: TipoDim; contexto: ContextoWizard }) {
  // Gestión de Cargos caratula (etapa 1); Concursos CPH / CEETPS llevan las etapas 2 a 5. Cada uno vuelve a su bandeja.
  const volverA = contexto === 'gestion' ? '/cargos/concurso' : `/concursos/${tipo}`
  const { id } = useParams<{ id: string }>()
  const user = useAuth((s) => s.user)
  const { toast, ToastUI } = useToast()
  const { data: concurso, isLoading, isError, error, refetch } = useConcursoDim(tipo, id)
  const { data: catalogos } = useCatalogosEtapa1(tipo)
  const evaluar = useEvaluarEtapa1(tipo, id ?? '')
  const guardar = useGuardarEtapa1(tipo, id ?? '')
  const [form, setForm] = useState<FormEtapa1 | null>(null)
  const [etapaVista, setEtapaVista] = useState<number | null>(null)
  const [evaluacion, setEvaluacion] = useState<EvaluacionEtapa1 | null>(null)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)
  const [errorEvaluar, setErrorEvaluar] = useState<string | null>(null)
  const [headerAbierto, setHeaderAbierto] = useState(true)

  useEffect(() => {
    if (concurso) setForm(formInicial(concurso))
  }, [concurso])

  if (isLoading) return <p className="p-6 text-gray-500">Cargando concurso…</p>
  if (isError || !concurso) {
    const status = (error as { response?: { status?: number } } | null)?.response?.status
    return (
      <div className="p-6 space-y-3">
        <p className="text-red-700">{status === 404 ? 'No se encontró el concurso.' : status === 403 ? 'No tenés permiso para ver este concurso.' : mensajeDeError(error, 'No se pudo cargar el concurso.')}</p>
        <Link to={volverA} className="btn-outline inline-block">Volver a concursos</Link>
      </div>
    )
  }

  // La etapa 1 se edita con la pestaña Concurso de Gestión de Cargos; la etapa 2 de CPH con concursos-cph/editar + la pestaña de la etapa (etapas 3 a 5: próximas).
  const permisos = { puedeEditar: can(user, 'cargos', 'tab:concurso') || can(user, 'cargos', 'concurso:etapa1'), esSgrasv: can(user, 'autorizaciones', 'resolver_sgrasv') }
  const motivoLectura = contexto === 'concursos'
    ? 'La caratulación (etapa 1) se gestiona desde Gestión de Cargos.'
    : motivoSoloLectura(concurso, permisos)
  // Las etapas 2 a 5 se editan solo desde Concursos CPH / CEETPS.
  const lecturaEtapa = (n: 2 | 3 | 4 | 5) =>
    contexto === 'gestion' ? `Las etapas 2 a 5 se gestionan desde Concursos ${tipo.toUpperCase()}.` : motivoSoloLecturaEtapa(user, concurso, n)
  const soloLectura = motivoLectura !== null
  const etapaActual = concurso.etapaActual
  const etapaMostrada = etapaVista ?? (contexto === 'gestion' && concurso.etapa1 ? 1 : etapaActual)
  const errores = form && catalogos ? erroresDeCompletitud(form, catalogos) : ['Cargando catálogos…']
  const subEstado = subEstadoDe(tipo === 'cph' ? concurso.cph : concurso.ceetps)
  const etiquetaSub = etiquetaSubEstado(tipo, subEstado)
  const pendienteAutorizacion = !!concurso.autorizacion.pendiente
  const especialidad = concurso.especialidadConcurso?.nombre ?? concurso.cargo?.especialidad ?? null
  const baja = concurso.baja

  async function pedirEvaluacion() {
    if (!form) return
    setErrorEvaluar(null)
    setErrorGuardar(null)
    try {
      setEvaluacion(await evaluar.mutateAsync(armarBody(form, concurso!)))
    } catch (e) {
      setErrorEvaluar(mensajeDeError(e))
    }
  }

  async function confirmar(motivo: string) {
    if (!form) return
    setErrorGuardar(null)
    try {
      const body = armarBody({ ...form, motivoCambioEspecialidad: motivo || form.motivoCambioEspecialidad }, concurso!)
      const r = await guardar.mutateAsync(body)
      setEvaluacion(null)
      toast.success(r.aplicado ? 'Etapa 1 guardada.' : 'Guardado. La autorización quedó pendiente.')
    } catch (e) {
      setErrorGuardar(mensajeDeError(e))
    }
  }

  return (
    <div className="p-6">
      {ToastUI}

      {/* ── Encabezado sticky ── */}
      <div className="sticky top-0 z-20 mb-6 rounded-xl border border-gray-200 bg-white shadow-sm">
        <nav className="flex items-center gap-1.5 rounded-t-xl border-b border-gray-100 bg-gray-50/60 px-6 py-2 text-xs text-gray-500">
          <Link to={volverA} className="rounded px-1.5 py-0.5 font-medium text-secondary transition-colors hover:bg-secondary/10">
            ← Atrás
          </Link>
          <span className="text-gray-300">/</span>
          <span className="truncate font-medium text-gray-700">Concurso {ETIQUETA_TIPO[tipo]} {concurso.codigoCargo ?? ''}</span>
          <button
            type="button"
            onClick={() => setHeaderAbierto((v) => !v)}
            aria-expanded={headerAbierto}
            className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-secondary transition-colors hover:bg-secondary/10"
          >
            {headerAbierto ? 'Ocultar detalle' : 'Ver detalle'}
            <span className={`inline-block transition-transform ${headerAbierto ? 'rotate-180' : ''}`} aria-hidden>▾</span>
          </button>
        </nav>
        {headerAbierto && (
          <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
            <div className="min-w-0 flex-1">
              <h1 className="font-primary text-xl font-bold leading-tight text-gray-900">
                {concurso.codigoCargo ?? 'Sin cargo'} — {capitalizar(concurso.puesto?.nombre) || 'Sin puesto'}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className={CHIP}>🏥 {concurso.efector}{concurso.efectorRel?.nombre ? ` — ${capitalizar(concurso.efectorRel.nombre)}` : ''}</span>
                {especialidad && <span className={CHIP}>🩺 {especialidad}</span>}
                <span className={CHIP}>📋 {concurso.carrera?.litCodReg ?? concurso.codigoRegistro}</span>
                {concurso.eeConcurso && <span className={`${CHIP} font-mono`}>{concurso.eeConcurso}</span>}
              </div>
              {(baja.persona || concurso.documentoOrigen || baja.fechaBaja) && (
                <div className="mt-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-gray-100 bg-gray-50 px-3 py-1.5 text-xs">
                  <span className="font-semibold uppercase tracking-wide text-gray-400">{concurso.motivoOrigen === 'nuevo_cargo' ? 'Origen' : concurso.motivoOrigen === 'ampliacion' ? 'Ampliación' : 'Baja'}</span>
                  {baja.persona?.apellidoNombre && (
                    <span className="font-medium text-gray-700">
                      {concurso.motivoOrigen === 'ampliacion' || baja.persona.fuente === 'ocupante' ? 'Último ocupante: ' : ''}{baja.persona.apellidoNombre}
                    </span>
                  )}
                  {baja.persona?.cuil && <span className="text-gray-500">CUIL {baja.persona.cuil}</span>}
                  {concurso.documentoOrigen && <span className="font-mono text-gray-500">{concurso.documentoOrigen}</span>}
                  {baja.fechaBaja && <span className="text-gray-500">{fecha(baja.fechaBaja)}</span>}
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-2 self-start">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {etiquetaSub && (
                  <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                    {etiquetaSub}
                  </span>
                )}
                {concurso.estado === 'suspendido' && (
                  <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-danger">⏸ Suspendido</span>
                )}
                {concurso.cargo && (
                  <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-600">
                    Cargo: {capitalizar(concurso.cargo.estado) || '—'} / {capitalizar(concurso.cargo.subEstado) || '—'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <DocumentosPanel tipo={tipo} id={concurso.id} tieneExpediente={!!concurso.eeConcurso} />
                {permisos.puedeEditar && concurso.estado !== 'finalizado' && (
                  <SuspenderConcursoBoton
                    tipo={tipo}
                    id={concurso.id}
                    codigoCargo={concurso.codigoCargo}
                    cargoOcupado={concurso.cargo?.subEstado === 'Ocupado'}
                    onHecho={(r) => toast.success(r.cargoNoVigente ? `Concurso suspendido. El cargo ${r.codigoCargo} pasó a No vigente.` : 'Concurso suspendido.')}
                  />
                )}
                <Link to={volverA} className="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900">Volver</Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Cuerpo: etapas a la izquierda, formulario al centro, sub-estados a la derecha ── */}
      <div className="flex gap-6 items-start">
        <div className="w-52 shrink-0 sticky top-[var(--header-offset,160px)]">
          <div className="bg-white rounded-lg shadow-sm p-3 space-y-0.5">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2 px-2">Etapas</p>
            {ETAPAS.map((nombre, i) => {
              const n = i + 1
              const activa = n === etapaMostrada
              const completada = n < etapaActual
              const enCurso = n === etapaActual
              const punto = activa ? 'bg-white' : completada ? 'bg-green-500' : enCurso ? 'bg-amber-400 animate-pulse' : 'bg-gray-300'
              return (
                <button
                  key={nombre}
                  onClick={() => setEtapaVista(n)}
                  className={[
                    'w-full text-left px-2.5 py-2 rounded flex items-center gap-2 transition-colors',
                    activa ? 'bg-navy text-white' : 'hover:bg-gray-50 text-gray-700',
                  ].join(' ')}
                >
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${punto}`} />
                  <span className="text-xs font-medium leading-tight">{n}. {nombre}</span>
                  {completada && !activa && <span className="ml-auto text-green-500 text-[10px]">✓</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex-1 min-w-0 bg-white rounded-lg shadow-sm p-6 space-y-4">
          {etapaMostrada === 1 ? (
            <>
              <AutorizacionBanner
                concurso={concurso}
                puedeResolverSgrasv={permisos.esSgrasv}
                puedeResolverDirector={can(user, 'autorizaciones', 'resolver_director')}
                onResuelta={() => { void refetch() }}
              />
              {concurso.otroConcursoAbierto && (
                <p className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  El cargo {concurso.codigoCargo} ya tiene otro concurso abierto ({concurso.otroConcursoAbierto.id}).
                </p>
              )}
              {motivoLectura && <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">{motivoLectura}</p>}
              {concurso.etapa1 && concurso.baja.sinImpactarEnSemanales && (
                <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <strong>La baja todavía no impactó en las bajas semanales.</strong> El concurso no puede pasar a la etapa 2 ni mandarse a
                  autorizar hasta que la baja{baja.persona?.cuil ? ` de ${baja.persona.apellidoNombre ?? baja.persona.cuil}` : ''} figure en la carga semanal
                  {concurso.documentoOrigen ? ` (expediente ${concurso.documentoOrigen})` : ''}.
                </p>
              )}
              {form && catalogos ? (
                <Etapa1Form concurso={concurso} catalogos={catalogos} form={form} onChange={setForm} soloLectura={soloLectura} />
              ) : (
                <p className="text-gray-500">Cargando catálogos…</p>
              )}
              {errorEvaluar && <p className="text-sm text-red-700">{errorEvaluar}</p>}
              {!soloLectura && (
                <div className="flex items-center justify-end gap-3">
                  {errores.length > 0 && <span className="text-sm text-gray-500">{errores[0]}</span>}
                  <button className="btn-primary" disabled={errores.length > 0 || evaluar.isPending || !!baja.sinImpactarEnSemanales} title={baja.sinImpactarEnSemanales ? 'La baja todavía no impactó en las bajas semanales' : undefined} onClick={pedirEvaluacion}>
                    {evaluar.isPending ? 'Evaluando…' : 'Guardar y continuar'}
                  </button>
                </div>
              )}
            </>
          ) : etapaMostrada === 2 && tipo === 'cph' ? (
            <Etapa2Jurado
              concurso={concurso}
              user={user}
              motivoLectura={lecturaEtapa(2)}
              onDesignadoOm={() => setEtapaVista(4)}
            />
          ) : etapaMostrada === 3 && tipo === 'cph' ? (
            <Etapa3Inscripcion
              concurso={concurso}
              motivoLectura={lecturaEtapa(3)}
              onDesierto={() => setEtapaVista(1)}
            />
          ) : etapaMostrada === 4 && tipo === 'cph' ? (
            <Etapa4Ifacs concurso={concurso} motivoLectura={lecturaEtapa(4)} />
          ) : etapaMostrada === 5 && tipo === 'cph' ? (
            <Etapa5Designacion concurso={concurso} motivoLectura={lecturaEtapa(5)} />
          ) : (
            <EtapasSoloLectura concurso={concurso} etapa={etapaMostrada as 2 | 3 | 4 | 5} />
          )}
        </div>

        <PanelSubEstadosDim tipo={tipo} subEstado={subEstado} pendienteAutorizacion={pendienteAutorizacion} />
      </div>

      {evaluacion && (
        <ConfirmarCambiosModal
          evaluacion={evaluacion}
          guardando={guardar.isPending}
          error={errorGuardar}
          onConfirmar={confirmar}
          onCancelar={() => setEvaluacion(null)}
        />
      )}
    </div>
  )
}

// Desde Concursos CPH / CEETPS (etapas 2 a 5).
export const ConcursoCphDimWizard = () => <ConcursoDimWizard tipo="cph" contexto="concursos" />
export const ConcursoCeetpsDimWizard = () => <ConcursoDimWizard tipo="ceetps" contexto="concursos" />
// Desde Gestión de Cargos (/cargos/concurso/:tipo/:id): caratulación.
export function ConcursoGestionDimWizard() {
  const { tipo } = useParams<{ tipo: string }>()
  if (tipo !== 'cph' && tipo !== 'ceetps') return <p className="p-6 text-red-700">Tipo de concurso inválido.</p>
  return <ConcursoDimWizard key={tipo} tipo={tipo} contexto="gestion" />
}
