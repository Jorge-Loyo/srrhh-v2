import { useEffect, useState } from 'react'
import { useConfirm } from '@/shared/components/ui/useConfirm'
import { useToast } from '@/shared/components/ui/useToast'
import { mensajeDeError, useInscriptosDim, usePatchConcursoDim } from '../hooks/useConcursoDim'
import type { ConcursoDimDetalle } from '../lib/etapa1'
import { candidatosPropuestos, etapa4Habilitada } from '../lib/etapas2a5'
const CLS = 'h-10 px-3 border border-gray-300 rounded w-full min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary disabled:bg-gray-100'
const aInput = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')
const aTexto = (v: unknown) => (typeof v === 'string' ? v : '')
interface Props {
  concurso: ConcursoDimDetalle
  /** null = editable; si no, el motivo por el que la etapa se muestra en solo lectura. */
  motivoLectura: string | null
}
/** Etapa 4 del wizard CPH sobre dim_*: IFACS, candidato propuesto del orden de mérito, INSAL y aceptación del cargo. */
export function Etapa4Ifacs({ concurso, motivoLectura }: Props) {
  const id = concurso.id
  const cph = (concurso.cph ?? {}) as Record<string, unknown>
  const { toast, ToastUI } = useToast()
  const { confirm, ConfirmUI } = useConfirm()
  const { data: inscriptos = [] } = useInscriptosDim('cph', id)
  const patch = usePatchConcursoDim('cph', id)
  const guardado = { ifacs: aTexto(cph.ifacs), fechaIfacs: aInput(cph.fechaIfacs), insal: aTexto(cph.insal), fechaInsal: aInput(cph.fechaInsal) }
  const [ifacsForm, setIfacsForm] = useState({ ifacs: guardado.ifacs, fechaIfacs: guardado.fechaIfacs })
  const [insalForm, setInsalForm] = useState({ insal: guardado.insal, fechaInsal: guardado.fechaInsal })
  const [modal, setModal] = useState(false)
  const [elegidoId, setElegidoId] = useState('')
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  useEffect(() => { setIfacsForm({ ifacs: guardado.ifacs, fechaIfacs: guardado.fechaIfacs }) }, [guardado.ifacs, guardado.fechaIfacs])
  useEffect(() => { setInsalForm({ insal: guardado.insal, fechaInsal: guardado.fechaInsal }) }, [guardado.insal, guardado.fechaInsal])
  const habilitada = etapa4Habilitada(cph, inscriptos)
  const deshab = motivoLectura !== null || !habilitada
  const insalRechazados = Array.isArray(cph.insalRechazados) ? (cph.insalRechazados as string[]) : []
  const candidatos = candidatosPropuestos(inscriptos, insalRechazados)
  const reservado = inscriptos.find((i) => i.id === cph.inscriptoReservadoId) ?? null
  const ifacsVacio = !ifacsForm.ifacs.trim() && !ifacsForm.fechaIfacs
  const insalVacio = !insalForm.insal.trim() && !insalForm.fechaInsal
  const ifacsSinCambios = ifacsForm.ifacs === guardado.ifacs && ifacsForm.fechaIfacs === guardado.fechaIfacs
  const insalSinCambios = insalForm.insal === guardado.insal && insalForm.fechaInsal === guardado.fechaInsal
  async function guardar(body: Record<string, unknown>, ok?: string) {
    setErrorAccion(null)
    try {
      await patch.mutateAsync(body)
      if (ok) toast.success(ok)
      return true
    } catch (e) {
      setErrorAccion(mensajeDeError(e))
      return false
    }
  }
  return (
    <div className="space-y-5">
      {ToastUI}
      {ConfirmUI}
      {motivoLectura && <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">{motivoLectura}</p>}
      {!habilitada && (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Esta etapa se habilita cuando hay orden de mérito (etapa 3) o un salto por orden de mérito.
        </p>
      )}
      {errorAccion && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorAccion}</p>}
      {/* IFACS */}
      <div className="rounded-lg border border-gray-200 bg-white px-4 py-4">
        <p className="mb-3 text-sm font-semibold text-gray-800">IFACS</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">Expediente IFACS</label>
            <input type="text" className={CLS} value={ifacsForm.ifacs} disabled={deshab} onChange={(e) => setIfacsForm((f) => ({ ...f, ifacs: e.target.value }))} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha IFACS <span className="text-danger">*</span></label>
            <input type="date" className={CLS} value={ifacsForm.fechaIfacs} disabled={deshab} onChange={(e) => setIfacsForm((f) => ({ ...f, fechaIfacs: e.target.value }))} />
          </div>
        </div>
        {!deshab && (
          <button className="btn-primary mt-3 whitespace-nowrap text-sm" disabled={patch.isPending || ifacsVacio || ifacsSinCambios}
            onClick={() => guardar({ ifacs: ifacsForm.ifacs.trim() || null, fechaIfacs: ifacsForm.fechaIfacs || null }, 'IFACS guardado.')}>
            {ifacsSinCambios && !ifacsVacio ? '✓ IFACS guardado' : '💾 Guardar IFACS'}
          </button>
        )}
      </div>
      {/* Proponer candidato para el INSAL: no es la designación oficial (etapa 5) */}
      <div>
        <label className="mb-2 block text-sm font-semibold text-gray-700">Persona propuesta para el INSAL</label>
        {!reservado && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-blue-800">Proponer candidato</p>
              <p className="mt-0.5 text-xs text-blue-600">Elegí a quién notificar por INSAL. La designación oficial del cargo se hace en la Etapa 5, no acá.</p>
            </div>
            {!deshab && <button className="btn-primary shrink-0 text-sm" onClick={() => { setElegidoId(''); setModal(true) }}>👤 Elegir candidato</button>}
          </div>
        )}
        {reservado && (
          <div className="space-y-1 rounded-lg border border-green-200 bg-green-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-green-600">✓</span>
              <span className="text-xs font-semibold uppercase tracking-wide text-green-700">Reservado del orden de mérito</span>
            </div>
            <p className="text-sm font-bold text-gray-900">{reservado.apellido}, {reservado.nombre}</p>
            <p className="text-xs text-gray-500">CUIL: <span className="font-mono text-gray-700">{reservado.cuil ?? '—'}</span></p>
            {!deshab && (
              <div className="pt-1">
                <button className="text-xs text-gray-500 underline hover:text-gray-700 disabled:opacity-50" disabled={patch.isPending}
                  onClick={() => guardar({ inscriptoReservadoId: null, insalAceptado: null }, 'Reserva quitada. Elegí otro candidato.')}>
                  Cambiar candidato
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {/* INSAL */}
      <div className="rounded-lg border border-gray-200 bg-white px-4 py-4">
        <p className="mb-3 text-sm font-semibold text-gray-800">INSAL</p>
        {!reservado && !deshab && (
          <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-700">
            ⚠ Reservá al candidato (arriba) antes de cargar el expediente INSAL: es la notificación al ganador del concurso.
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">Expediente INSAL</label>
            <input type="text" className={CLS} value={insalForm.insal} disabled={deshab || !reservado} onChange={(e) => setInsalForm((f) => ({ ...f, insal: e.target.value }))} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha INSAL <span className="text-danger">*</span></label>
            <input type="date" className={CLS} value={insalForm.fechaInsal} disabled={deshab || !reservado} onChange={(e) => setInsalForm((f) => ({ ...f, fechaInsal: e.target.value }))} />
          </div>
        </div>
        {!deshab && (
          <button className="btn-primary mt-3 whitespace-nowrap text-sm" disabled={patch.isPending || insalVacio || insalSinCambios || !reservado}
            title={!reservado ? 'Reservá primero al candidato' : undefined}
            onClick={() => guardar({ insal: insalForm.insal.trim() || null, fechaInsal: insalForm.fechaInsal || null }, 'INSAL guardado.')}>
            {insalSinCambios && !insalVacio ? '✓ INSAL guardado' : '💾 Guardar INSAL'}
          </button>
        )}
      </div>
      {/* ¿Aceptó el cargo? Solo con reservado e INSAL cargado */}
      {reservado && !!cph.insal && (
        <div className="rounded-lg border border-gray-200 bg-white px-4 py-4">
          <p className="mb-2 text-sm font-semibold text-gray-800">¿{reservado.apellido}, {reservado.nombre} aceptó el cargo?</p>
          {cph.insalAceptado === true ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2">
              <p className="text-sm text-green-700">✓ Aceptó el cargo. Ya podés continuar a la Etapa 5 para registrar la designación oficial.</p>
              {!deshab && <button className="btn-outline shrink-0 text-xs" disabled={patch.isPending} onClick={() => guardar({ insalAceptado: null })}>Deshacer</button>}
            </div>
          ) : !deshab ? (
            <div className="flex items-center gap-2">
              <button className="btn-primary text-sm" disabled={patch.isPending} onClick={() => guardar({ insalAceptado: true }, 'Cargo aceptado.')}>✅ Cargo aceptado</button>
              <button className="btn-outline border-red-200 text-sm text-danger hover:bg-red-50" disabled={patch.isPending} onClick={async () => {
                if (!(await confirm({
                  titulo: 'No aceptó el cargo',
                  mensaje: `${reservado.apellido}, ${reservado.nombre} queda excluido/a del orden de mérito de este concurso y vas a tener que elegir a otro candidato. ¿Continuar?`,
                  peligro: true,
                  confirmLabel: 'No aceptó',
                }))) return
                // El rechazado es el reservado: se limpia la reserva y se lo agrega a insalRechazados.
                await guardar({ insalAceptado: null, inscriptoReservadoId: null, insalRechazados: [...insalRechazados, reservado.id] }, 'Registrado. Elegí a otro candidato del orden de mérito.')
              }}>❌ No aceptó</button>
            </div>
          ) : (
            <p className="text-sm text-gray-500">Todavía no se registró la respuesta.</p>
          )}
        </div>
      )}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="mx-4 w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4">
              <h3 className="font-primary font-bold text-gray-900">Elegir candidato</h3>
              <p className="mt-0.5 text-xs text-gray-500">Orden de mérito: elegí a quién proponer. Si el 1º no acepta el cargo, elegí al siguiente.</p>
            </div>
            <div className="px-6 py-5">
              {candidatos.length === 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  No hay candidatos para proponer. Calculá el orden de mérito en la Etapa 3 (notas de los presentados).
                </p>
              ) : (
                <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                  {candidatos.map((c) => (
                    <button key={c.id} type="button" onClick={() => setElegidoId(c.id)}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-gray-50 ${elegidoId === c.id ? 'bg-green-50' : ''}`}>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary/10 text-xs font-bold text-secondary">{c.ordenMerito}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-gray-800">{c.apellido}, {c.nombre}</span>
                        <span className="block font-mono text-xs text-gray-400">CUIL {c.cuil ?? '—'} · DNI {c.dni ?? '—'}</span>
                      </span>
                      {elegidoId === c.id && <span className="shrink-0 text-green-600">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
              <button className="btn-outline" onClick={() => setModal(false)} disabled={patch.isPending}>Cancelar</button>
              <button className="btn-primary" disabled={!elegidoId || patch.isPending} onClick={async () => {
                if (await guardar({ inscriptoReservadoId: elegidoId, insalAceptado: null }, 'Candidato reservado.')) setModal(false)
              }}>{patch.isPending ? 'Guardando…' : 'Proponer'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
