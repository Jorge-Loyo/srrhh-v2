import { useEffect, useState } from 'react'
import type { Usuario } from '@srrhh/types'
import { useConfirm } from '@/shared/components/ui/useConfirm'
import { useToast } from '@/shared/components/ui/useToast'
import {
  mensajeDeError, useCancelarSorteoDim, useCatalogosEtapa1, useConfirmarSorteoDim, useDesignarDesdeOmDim, useGenerarSorteoDim,
  useJuradoDim, useJuradosVigentesDim, useOmDisponiblesDim, usePatchConcursoDim, useReutilizarJuradoDim, useRevertirSorteoDim,
} from '../hooks/useConcursoDim'
import type { ConcursoDimDetalle } from '../lib/etapa1'
import {
  conSaltoOm, etapa2Completa, etiquetaOm, fechaCorta, juradosCompatibles, puedeOperarOm, textoNoHabilitado,
  type OmDisponible, type OmDisponibleIntegrante,
} from '../lib/etapas2a5'

const CLS = 'h-10 px-3 border border-gray-300 rounded w-full min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary disabled:bg-gray-100'
const aInput = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')

interface Props {
  concurso: ConcursoDimDetalle
  user: Usuario | null | undefined
  /** null = editable; si no, el motivo por el que la etapa se muestra en solo lectura. */
  motivoLectura: string | null
  /** Tras designar desde una orden de mérito el wizard pasa a la etapa 4. */
  onDesignadoOm?: () => void
}

/** Etapa 2 del wizard CPH sobre dim_*: tipo de gestión, orden de mérito, sorteo de jurado, fecha de autorización y disposición. */
export function Etapa2Jurado({ concurso, user, motivoLectura, onDesignadoOm }: Props) {
  const soloLectura = motivoLectura !== null
  const id = concurso.id
  const cph = (concurso.cph ?? {}) as Record<string, unknown>
  const tipoGestion = (cph.tipoGestion as string | null) ?? null
  const { toast, ToastUI } = useToast()
  const { confirm, ConfirmUI } = useConfirm()
  const { data: jurado } = useJuradoDim('cph', id)
  const patch = usePatchConcursoDim('cph', id)
  const generar = useGenerarSorteoDim('cph', id)
  const confirmar = useConfirmarSorteoDim('cph', id)
  const revertir = useRevertirSorteoDim('cph', id)
  const cancelar = useCancelarSorteoDim('cph', id)
  const reutilizar = useReutilizarJuradoDim('cph', id)
  const { data: vigentes = [] } = useJuradosVigentesDim('cph', !soloLectura && !!tipoGestion)
  const [gestion, setGestion] = useState(tipoGestion ?? '')
  const [fechaAut, setFechaAut] = useState(aInput(cph.fechaAutorizacion))
  const [dispo, setDispo] = useState((cph.disposicion as string | null) ?? '')
  const [modalSorteo, setModalSorteo] = useState(false)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  useEffect(() => { setGestion(tipoGestion ?? '') }, [tipoGestion])
  useEffect(() => { setFechaAut(aInput(cph.fechaAutorizacion)) }, [cph.fechaAutorizacion])
  useEffect(() => { setDispo((cph.disposicion as string | null) ?? '') }, [cph.disposicion])

  const especialidad = (cph.especialidadSolicitada as string | null) ?? concurso.especialidadConcurso?.nombre ?? concurso.cargo?.especialidad ?? null
  const compatibles = juradosCompatibles(vigentes, { concursoId: id, tipoGestion, especialidad, efector: concurso.efector })
  const ocupado = generar.isPending || confirmar.isPending || revertir.isPending || cancelar.isPending || reutilizar.isPending
  const completa = etapa2Completa(cph, !!jurado?.confirmado)
  const salto = conSaltoOm(cph)

  async function ejecutar(fn: () => Promise<unknown>, ok: string) {
    setErrorAccion(null)
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      setErrorAccion(mensajeDeError(e))
    }
  }
  const guardarCampo = (body: Record<string, unknown>, ok: string) => ejecutar(() => patch.mutateAsync(body), ok)

  return (
    <div className="space-y-5">
      {ToastUI}
      {ConfirmUI}
      {motivoLectura && <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">{motivoLectura}</p>}
      {completa && <p className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">✓ Etapa 2 completa: la inscripción y el examen ya se pueden cargar.</p>}
      {errorAccion && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorAccion}</p>}

      {/* Tipo de gestión: hay que guardarlo antes de sortear o usar una orden de mérito. */}
      <div className={`rounded-lg border px-4 py-4 ${tipoGestion ? 'border-gray-200 bg-white' : 'border-amber-300 bg-amber-50'}`}>
        <label className="mb-1 block text-sm font-semibold text-gray-700">Tipo de gestión <span className="text-danger">*</span></label>
        <div className="flex items-center gap-2">
          <select className={`${CLS} sm:w-72`} value={gestion} disabled={soloLectura} onChange={(e) => setGestion(e.target.value)}>
            <option value="">Sin definir</option>
            <option value="centralizado">Centralizado</option>
            <option value="descentralizado">Descentralizado</option>
          </select>
          {!soloLectura && (
            <button type="button" className="btn-outline shrink-0 text-sm" disabled={patch.isPending || !gestion || gestion === tipoGestion}
              onClick={() => guardarCampo({ tipoGestion: gestion }, 'Tipo de gestión guardado.')}>
              {patch.isPending ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </div>
        <p className="mt-1 text-[11px] text-gray-400">Centralizado: interviene SGOCDCPS y su equipo en la etapa 3. Descentralizado: interviene un tercero.</p>
        {!tipoGestion && <p className="mt-2 text-xs font-medium text-amber-700">⚠ Elegí el tipo de gestión y tocá "Guardar" antes de poder generar el sorteo de jurado.</p>}
      </div>

      {salto ? (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-4">
          <p className="text-sm font-semibold text-green-800">Designado desde orden de mérito</p>
          <p className="mt-1 text-xs text-gray-700">
            El {fechaCorta(cph.saltoOmAt as string)} se designó a una persona de una orden de mérito existente. Sorteo de jurado, inscripción, examen y
            orden de mérito propio quedan resueltos y el concurso sigue en la etapa 4 (IFACS / INSAL).
          </p>
        </div>
      ) : (
        !soloLectura && puedeOperarOm(user) && tipoGestion && <PanelOmDisponibles concursoId={id} onDesignado={onDesignadoOm} />
      )}

      {/* Sorteo de jurado */}
      <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/60 px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-indigo-900">Sorteo de jurado</p>
            <p className="mt-0.5 text-xs text-indigo-800">
              Sortea titulares y suplentes entre profesionales de la misma profesión con cargo activo, priorizando el mismo hospital y ampliando al sistema de salud si es necesario.
            </p>
          </div>
          {!soloLectura && (
            <div className="flex shrink-0 gap-2">
              {jurado?.confirmado ? (
                <>
                  <span className="flex items-center gap-1.5 rounded-lg bg-green-100 px-3 py-1.5 text-sm font-semibold text-green-800">🔒 Jurado confirmado</span>
                  <button className="btn-outline text-sm" disabled={ocupado} onClick={async () => {
                    if (await confirm({ titulo: 'Revertir confirmación', mensaje: 'El jurado volverá a estado borrador y podrás re-sortearlo. ¿Continuar?' }))
                      await ejecutar(() => revertir.mutateAsync(), 'Confirmación revertida.')
                  }}>{revertir.isPending ? 'Revirtiendo…' : '↩ Revertir confirmación'}</button>
                </>
              ) : jurado ? (
                <>
                  <button className="btn-outline text-sm" disabled={ocupado || !tipoGestion} onClick={() => setModalSorteo(true)}>🔄 Re-sortear</button>
                  <button className="btn-outline border-red-200 text-sm text-danger hover:bg-red-50" disabled={ocupado} onClick={async () => {
                    if (await confirm({ titulo: 'Descartar sorteo', mensaje: '¿Descartar el sorteo actual?', peligro: true, confirmLabel: 'Descartar' }))
                      await ejecutar(() => cancelar.mutateAsync(), 'Sorteo descartado.')
                  }}>{cancelar.isPending ? 'Cancelando…' : '✕ Cancelar'}</button>
                  <button className="btn-primary text-sm" disabled={ocupado} onClick={async () => {
                    if (await confirm({ titulo: 'Confirmar jurado', mensaje: 'Una vez confirmado no podrás re-sortearlo (deberás revertir primero). ¿Confirmar el jurado?' }))
                      await ejecutar(() => confirmar.mutateAsync(), 'Jurado confirmado.')
                  }}>{confirmar.isPending ? 'Confirmando…' : '✓ Confirmar'}</button>
                </>
              ) : (
                <button className="btn-primary text-sm" disabled={ocupado || !tipoGestion} onClick={() => setModalSorteo(true)}
                  title={!tipoGestion ? 'Completá el tipo de gestión primero' : undefined}>🎲 Generar sorteo</button>
              )}
            </div>
          )}
        </div>

        {!soloLectura && !jurado?.confirmado && compatibles.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2">
            <p className="text-xs text-green-800">♻ Hay <strong>{compatibles.length}</strong> jurado(s) vigente(s) compatible(s) que podés reutilizar en vez de sortear uno nuevo.</p>
            <button className="btn-outline border-green-300 px-3 py-1 text-xs" onClick={() => setModalSorteo(true)}>Ver jurados compatibles</button>
          </div>
        )}

        {jurado ? <ResultadoSorteo jurado={jurado} /> : <p className="text-xs text-gray-400">Aún no se generó el sorteo de jurado para este concurso.</p>}
      </div>

      {/* Fecha de autorización y disposición de llamado */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha de autorización <span className="text-danger">*</span></label>
          <div className="flex items-center gap-2">
            <input type="date" className={CLS} value={fechaAut} disabled={soloLectura} onChange={(e) => setFechaAut(e.target.value)} />
            {!soloLectura && (
              <button type="button" className="btn-outline shrink-0 text-sm" disabled={patch.isPending || !fechaAut || fechaAut === aInput(cph.fechaAutorizacion)}
                onClick={() => guardarCampo({ fechaAutorizacion: fechaAut }, 'Fecha de autorización guardada.')}>Guardar</button>
            )}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Disposición de llamado <span className="text-danger">*</span></label>
          <div className="flex items-center gap-2">
            <input className={CLS} value={dispo} maxLength={100} disabled={soloLectura} onChange={(e) => setDispo(e.target.value)} />
            {!soloLectura && (
              <button type="button" className="btn-outline shrink-0 text-sm" disabled={patch.isPending || !dispo.trim() || dispo.trim() === ((cph.disposicion as string | null) ?? '')}
                onClick={() => guardarCampo({ disposicion: dispo.trim() }, 'Disposición guardada.')}>Guardar</button>
            )}
          </div>
        </div>
      </div>

      {modalSorteo && (
        <ModalSorteo
          concurso={concurso}
          especialidad={especialidad}
          tipoGestion={tipoGestion}
          compatibles={compatibles}
          generando={generar.isPending}
          reutilizando={reutilizar.isPending}
          onCerrar={() => setModalSorteo(false)}
          onGenerar={async (body) => { setModalSorteo(false); await ejecutar(() => generar.mutateAsync(body), 'Sorteo generado como borrador.') }}
          onReutilizar={async (origenId) => { setModalSorteo(false); await ejecutar(() => reutilizar.mutateAsync(origenId), 'Jurado copiado como borrador.') }}
        />
      )}
    </div>
  )
}

type Jurado = NonNullable<ReturnType<typeof useJuradoDim>['data']>

function ResultadoSorteo({ jurado }: { jurado: Jurado }) {
  const c = jurado.criterios
  const ambitoCls = jurado.ambito === 'hospital' ? 'bg-green-100 text-green-800' : jurado.ambito === 'sistema' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
  const ambitoTxt = jurado.ambito === 'hospital' ? 'Misma unidad organizativa' : jurado.ambito === 'sistema' ? 'Sistema de salud' : 'Mixto (hospital + sistema)'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">Sorteo del {fechaCorta(jurado.fechaSorteo)}</span>
        {jurado.confirmado
          ? <span className="rounded-full bg-green-100 px-2 py-0.5 font-semibold text-green-800">✓ Confirmado</span>
          : <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">Borrador — sin confirmar</span>}
        <span className={`rounded-full px-2 py-0.5 font-semibold ${ambitoCls}`}>Ámbito: {ambitoTxt}</span>
        {c.totalCandidatos != null && <span className="text-gray-500">{c.totalCandidatos} candidatos elegibles · {c.candidatosMismoHospital ?? 0} en el hospital</span>}
        {c.reglaUsada != null && <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">Cascada hasta Regla {c.reglaUsada}</span>}
      </div>
      {jurado.observaciones && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">⚠ {jurado.observaciones}</div>}
      {(['titular', 'suplente'] as const).map((rol) => {
        const miembros = jurado.miembros.filter((m) => m.rol === rol)
        if (miembros.length === 0) return null
        return (
          <div key={rol}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{rol === 'titular' ? 'Titulares' : 'Suplentes'}</p>
            <div className="space-y-1.5">
              {miembros.map((m, i) => (
                <div key={m.id} className="rounded-lg border border-gray-200 bg-white px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-bold text-gray-700">{rol === 'titular' ? 'T' : 'S'}{i + 1}</span>
                    <span className="text-sm font-semibold text-gray-900">{m.apellidoNombre}</span>
                    <span className="font-mono text-xs text-gray-400">{m.cuil}</span>
                    <span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold ${m.ambito === 'hospital' ? 'border border-green-200 bg-green-50 text-green-700' : 'border border-amber-200 bg-amber-50 text-amber-700'}`}>
                      {m.ambito === 'hospital' ? 'Mismo hospital' : 'Sistema de salud'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500">
                    {m.reglaAplicada != null && <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700">Regla {m.reglaAplicada}</span>}
                    {m.hospitalNombre && <span>🏥 {m.hospitalNombre}</span>}
                    {m.puesto && <span>💼 {m.puesto}</span>}
                    {m.reparticion && <span>🏛 {m.reparticion}</span>}
                    {m.especialidad && <span className={m.cumpleEspecialidad ? 'text-green-600' : ''}>🩺 {m.especialidad}{m.cumpleEspecialidad ? ' ✓' : ''}</span>}
                    {m.esConduccion && <span className="text-indigo-800">👔 Cargo de conducción</span>}
                    {m.antiguedadAnios != null && <span>📅 {m.antiguedadAnios} años de antigüedad</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

interface ModalProps {
  concurso: ConcursoDimDetalle
  especialidad: string | null
  tipoGestion: string | null
  compatibles: ReturnType<typeof juradosCompatibles>
  generando: boolean
  reutilizando: boolean
  onCerrar: () => void
  onGenerar: (body: import('../lib/etapas2a5').BodyGenerarSorteo) => void
  onReutilizar: (origenId: string) => void
}

function ModalSorteo({ concurso, especialidad, tipoGestion, compatibles, generando, reutilizando, onCerrar, onGenerar, onReutilizar }: ModalProps) {
  const { data: catalogos } = useCatalogosEtapa1('cph')
  const [titulares, setTitulares] = useState(3)
  const [suplentes, setSuplentes] = useState(3)
  const [antiguedad, setAntiguedad] = useState(15)
  const [extras, setExtras] = useState<string[]>(['', '', ''])
  const [expediente, setExpediente] = useState('')
  const [semilla, setSemilla] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const adicionales = extras.map((e) => e.trim()).filter(Boolean)
  const falta = adicionales.length > 0 && !expediente.trim()
  const centralizado = tipoGestion === 'centralizado'
  const cant = (v: string) => Math.max(1, Math.min(10, Number(v) || 1))
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="mx-auto flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center gap-3 border-b border-gray-100 px-6 py-4">
          <span className="text-xl text-indigo-700">⚙</span>
          <div>
            <h3 className="font-primary font-bold text-gray-900">Criterios del sorteo de jurado</h3>
            <p className="mt-0.5 text-xs text-gray-500">Configurá cómo se compone y sortea el jurado.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 overflow-y-auto md:grid-cols-2">
          <div className="space-y-4 border-gray-100 bg-gray-50 px-6 py-5 md:border-r">
            <div>
              <p className="mb-2 text-sm font-semibold text-gray-700">Se va a sortear</p>
              <div className="space-y-1.5 rounded-lg border border-gray-200 bg-white p-3 text-xs">
                <div className="flex justify-between gap-2"><span className="text-gray-500">Cargo</span><span className="font-medium text-gray-800">{concurso.codigoCargo ?? '-'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Efector</span><span className="text-right font-medium text-gray-800">{concurso.efector}{concurso.efectorRel?.nombre ? ` — ${concurso.efectorRel.nombre}` : ''}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Puesto</span><span className="text-right font-medium text-gray-800">{concurso.puesto?.nombre ?? '-'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Especialidad</span><span className="text-right font-medium text-gray-800">{especialidad ?? '-'}</span></div>
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-gray-500">Reglas de elegibilidad</p>
              {centralizado ? (
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-gray-600">
                  <li><strong>Regla única</strong> — cargo de conducción (Jefe de Sección o superior) + especialidad, en <strong>cualquier hospital de toda la base</strong>.</li>
                </ul>
              ) : (
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-gray-600">
                  <li><strong>Regla 1</strong> — mismo hospital + cargo de conducción + especialidad (cargo de guardia: jefe de guardia, luego jefe de planta).</li>
                  <li><strong>Regla 2</strong> — mismo hospital + antigüedad mínima de <strong>{antiguedad} años</strong> (en planta la especialidad es opcional acá).</li>
                  <li><strong>Regla 3</strong> — todo el sistema de salud + conducción (o antigüedad, en guardia) + misma especialidad.</li>
                </ul>
              )}
              <p className="mt-2 text-xs text-gray-500">
                Se exige la misma profesión (carrera) y ocupación activa. Director y Subdirector quedan excluidos. Si el cargo a concursar es de conducción se usa la regla única de todo el sistema.
                El sorteo es aleatorio con semilla (auditable) y queda como borrador hasta que se confirme.
              </p>
            </div>
            {compatibles.length > 0 && (
              <div className="rounded-lg border border-green-200 bg-green-50 p-3">
                <p className="mb-2 text-sm font-semibold text-gray-700">Jurados vigentes compatibles ({compatibles.length})</p>
                <p className="mb-3 text-xs text-gray-500">Podés reutilizar un jurado ya confirmado en lugar de sortear uno nuevo.</p>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {compatibles.map((j) => (
                    <div key={j.id} className="flex items-center justify-between gap-2 rounded border border-gray-200 bg-white px-3 py-2">
                      <div className="text-xs">
                        <p className="font-medium text-gray-800">{j.concurso?.concurso?.codigoCargo ?? 'Concurso'} · {j.miembros.length} miembros</p>
                        <p className="text-gray-400">Sorteo {fechaCorta(j.fechaSorteo)} · vence {fechaCorta(j.fechaVencimiento)}</p>
                      </div>
                      <button className="btn-outline shrink-0 px-2 py-1 text-xs" disabled={reutilizando} onClick={() => onReutilizar(j.id)}>Usar este jurado</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-4 px-6 py-5">
            <div className="grid grid-cols-3 gap-3">
              <label className="block"><span className="mb-1 block text-sm font-semibold text-gray-700">Titulares</span>
                <input type="number" min={1} max={10} className={CLS} value={titulares} onChange={(e) => setTitulares(cant(e.target.value))} /></label>
              <label className="block"><span className="mb-1 block text-sm font-semibold text-gray-700">Suplentes</span>
                <input type="number" min={1} max={10} className={CLS} value={suplentes} onChange={(e) => setSuplentes(cant(e.target.value))} /></label>
              <label className="block"><span className="mb-1 block text-sm font-semibold text-gray-700">Antigüedad</span>
                <input type="number" min={0} max={60} className={CLS} value={antiguedad} onChange={(e) => setAntiguedad(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} /></label>
            </div>
            <div>
              <p className="mb-1 text-sm font-semibold text-gray-700">Especialidades adicionales (opcional, hasta 3)</p>
              <p className="mb-2 text-xs text-gray-500">Además de <strong>{especialidad ?? 'la especialidad del concurso'}</strong>, también cuentan como "cumple especialidad" y amplían el pool.</p>
              <datalist id="dim-especialidades-jurado">
                {(catalogos?.especialidades ?? []).map((e) => <option key={e.id} value={e.nombre} />)}
              </datalist>
              <div className="grid grid-cols-1 gap-2">
                {extras.map((v, i) => (
                  <input key={i} list="dim-especialidades-jurado" className={CLS} value={v} maxLength={200} placeholder={`Especialidad extra ${i + 1}...`}
                    onChange={(e) => setExtras((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))} />
                ))}
              </div>
              {adicionales.length > 0 && (
                <div className="mt-3">
                  <label className="mb-1 block text-sm font-semibold text-gray-700">Expediente que respalda las especialidades adicionales <span className="text-danger">*</span></label>
                  <input className={`${CLS} ${falta ? 'border-amber-300' : ''}`} value={expediente} maxLength={200} placeholder="Ej: EX-2026-12345678-GCABA-..." onChange={(e) => setExpediente(e.target.value)} />
                  {falta && <p className="mt-1 text-[11px] text-amber-600">Obligatorio: indicá el expediente que autoriza ampliar el jurado a estas especialidades.</p>}
                </div>
              )}
              {!especialidad && adicionales.length === 0 && (
                <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-700">El concurso no tiene especialidad. Cargá al menos una especialidad adicional para poder buscar el jurado.</p>
              )}
            </div>
            <label className="block"><span className="mb-1 block text-sm font-semibold text-gray-700">Semilla (opcional)</span>
              <input className={CLS} value={semilla} maxLength={64} placeholder="Se genera sola si la dejás vacía" onChange={(e) => setSemilla(e.target.value)} /></label>
            <label className="block"><span className="mb-1 block text-sm font-semibold text-gray-700">Observaciones (opcional)</span>
              <textarea rows={3} className="input w-full py-2" value={observaciones} maxLength={2000} placeholder="Notas para el acta del sorteo..." onChange={(e) => setObservaciones(e.target.value)} /></label>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button className="btn-outline" onClick={onCerrar}>Cerrar</button>
          <button className="btn-primary" disabled={generando || falta || (!especialidad && adicionales.length === 0)}
            onClick={() => onGenerar({
              cantTitulares: titulares, cantSuplentes: suplentes, antiguedadMinimaAnios: antiguedad,
              especialidadesAdicionales: adicionales.length ? adicionales : undefined,
              expedienteEspecialidades: adicionales.length ? expediente.trim() : undefined,
              semilla: semilla.trim() || undefined,
              observaciones: observaciones.trim() || undefined,
            })}>
            {generando ? 'Sorteando…' : '✅ Aceptar y sortear'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Órdenes de mérito vigentes y compatibles: designar a una persona salta las etapas 2 y 3 (concurso de cargo nuevo). */
function PanelOmDisponibles({ concursoId, onDesignado }: { concursoId: string; onDesignado?: () => void }) {
  const { data, isLoading } = useOmDisponiblesDim('cph', concursoId)
  const designar = useDesignarDesdeOmDim('cph', concursoId)
  const { toast, ToastUI } = useToast()
  const [descartado, setDescartado] = useState(false)
  const [elegido, setElegido] = useState<{ orden: OmDisponible; integrante: OmDisponibleIntegrante } | null>(null)
  const [motivo, setMotivo] = useState('')
  const [errorModal, setErrorModal] = useState<string | null>(null)

  if (descartado || isLoading || !data) return null
  // Los concursos que no son de cargo nuevo no tienen esta opción: no se muestra nada.
  if (!data.habilitado) {
    if (data.motivoNoHabilitado === 'solo_nuevo_cargo') return null
    return <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">{textoNoHabilitado(data.motivoNoHabilitado)}</p>
  }
  if (data.ordenes.length === 0) {
    return <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">No hay órdenes de mérito disponibles para este concurso. Continuá con el concurso normal.</p>
  }

  async function confirmarDesignacion() {
    if (!elegido || designar.isPending) return
    setErrorModal(null)
    try {
      await designar.mutateAsync({ integranteId: elegido.integrante.id, motivo: motivo.trim() || undefined })
      toast.success(`${elegido.integrante.apellidoNombre} designado desde la orden de mérito`)
      setElegido(null)
      setMotivo('')
      onDesignado?.()
    } catch (e) {
      setErrorModal(mensajeDeError(e, 'No se pudo designar desde la orden de mérito'))
    }
  }

  return (
    <div className="rounded-lg border border-secondary/30 bg-secondary/5 px-4 py-4" aria-label="Órdenes de mérito disponibles">
      {ToastUI}
      <p className="text-sm font-semibold text-gray-800">Órdenes de mérito disponibles</p>
      <p className="mt-1 text-xs text-gray-600">Si designás a una persona de una orden de mérito vigente, el concurso pasa directo a la etapa 4 (IFACS). Si preferís, seguí con el concurso normal.</p>
      <div className="mt-3 space-y-3">
        {data.ordenes.map((o) => (
          <div key={o.id} className="rounded border border-gray-200 bg-white p-3">
            <p className="text-xs font-medium text-gray-700">{etiquetaOm(o)}</p>
            <p className="mt-0.5 text-[11px] text-gray-500">
              Origen: {o.concursoOrigen.hospital.sigla ?? o.concursoOrigen.hospital.nombre ?? '—'} · {o.concursoOrigen.tipoGestion ?? 'tipo de gestión sin definir'}{o.expediente ? ` · Exp. ${o.expediente}` : ''}
            </p>
            {o.advertencias.map((a) => <p key={a} className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">⚠ {a}</p>)}
            <ul className="mt-2 space-y-1">
              {o.integrantes.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 text-xs">
                  <span><span className="font-mono text-gray-400">{i.posicion}.</span> {i.apellidoNombre}</span>
                  <button type="button" className="btn-outline px-2 py-1 text-xs" disabled={designar.isPending}
                    onClick={() => { setErrorModal(null); setElegido({ orden: o, integrante: i }) }}>Designar desde esta orden de mérito</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-3"><button type="button" className="btn-outline px-3 py-1 text-xs" onClick={() => setDescartado(true)}>Seguir con el concurso</button></div>
      {elegido && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
          <div role="dialog" aria-modal="true" className="mx-4 w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4"><h3 className="font-primary font-bold text-gray-900">Designar desde orden de mérito</h3></div>
            <div className="space-y-3 px-6 py-5 text-sm text-gray-600">
              <p>Se designará a <strong>{elegido.integrante.apellidoNombre}</strong> (posición {elegido.integrante.posicion}) de la orden de mérito <strong>{elegido.orden.concursoOrigen.codigo ?? 'seleccionada'}</strong>.</p>
              <div>
                <p>Se saltan estas etapas y el concurso pasa a IFACS:</p>
                <ul className="mt-1 list-disc pl-5 text-xs"><li>Sorteo de jurado</li><li>Inscripción</li><li>Examen</li><li>Orden de mérito propio</li></ul>
              </div>
              <label className="block text-xs text-gray-500">Motivo (opcional)
                <textarea className="input mt-1 w-full py-2 text-sm" rows={2} maxLength={300} value={motivo} disabled={designar.isPending} onChange={(e) => setMotivo(e.target.value)} />
              </label>
              {errorModal && <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{errorModal}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
              <button type="button" className="btn-outline" disabled={designar.isPending} onClick={() => { setElegido(null); setMotivo(''); setErrorModal(null) }}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={designar.isPending} onClick={confirmarDesignacion}>{designar.isPending ? 'Designando…' : 'Confirmar designación'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
