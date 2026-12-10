import { useEffect, useRef, useState } from 'react'
import { useConfirm } from '@/shared/components/ui/useConfirm'
import { useToast } from '@/shared/components/ui/useToast'
import {
  mensajeDeError, useActualizarInscriptoDim, useCerrarInscripcionDim, useConfirmarOrdenMeritoDim, useConfirmarPresentadosDim,
  useCrearInscriptoDim, useDeclararDesiertoDim, useDespublicarExamenDim, useImportarInscriptosDim, useInscriptosDim, useJuradoDim,
  usePublicarExamenDim, useReabrirInscripcionDim, useRevertirOrdenMeritoDim, useRevertirPresentadosDim,
} from '../hooks/useConcursoDim'
import type { ConcursoDimDetalle } from '../lib/etapa1'
import { calcularOrdenMerito, etapa3Habilitada, faltantesOrdenMerito, fechaCorta } from '../lib/etapas2a5'
const CLS = 'h-10 px-3 border border-gray-300 rounded w-full min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary disabled:bg-gray-100'
const aInput = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')
const FORM_VACIO = { apellido: '', nombre: '', dni: '', cuil: '', email: '' }
interface Props {
  concurso: ConcursoDimDetalle
  /** null = editable; si no, el motivo por el que la etapa se muestra en solo lectura. */
  motivoLectura: string | null
  /** Tras declarar desierto el concurso vuelve a la etapa 1. */
  onDesierto?: () => void
}
/** Etapa 3 del wizard CPH sobre dim_*: fechas de inscripción, inscriptos, examen, presentados, orden de mérito y declarar desierto. */
export function Etapa3Inscripcion({ concurso, motivoLectura, onDesierto }: Props) {
  const id = concurso.id
  const cph = (concurso.cph ?? {}) as Record<string, unknown>
  const { toast, ToastUI } = useToast()
  const { confirm, ConfirmUI } = useConfirm()
  const { data: jurado } = useJuradoDim('cph', id)
  const { data: inscriptos = [] } = useInscriptosDim('cph', id)
  const actualizar = useActualizarInscriptoDim('cph', id)
  const crear = useCrearInscriptoDim('cph', id)
  const importar = useImportarInscriptosDim('cph', id)
  const cerrar = useCerrarInscripcionDim('cph', id)
  const reabrir = useReabrirInscripcionDim('cph', id)
  const publicar = usePublicarExamenDim('cph', id)
  const despublicar = useDespublicarExamenDim('cph', id)
  const confirmarPres = useConfirmarPresentadosDim('cph', id)
  const revertirPres = useRevertirPresentadosDim('cph', id)
  const confirmarOm = useConfirmarOrdenMeritoDim('cph', id)
  const revertirOm = useRevertirOrdenMeritoDim('cph', id)
  const desierto = useDeclararDesiertoDim('cph', id)
  const [desde, setDesde] = useState(aInput(cph.fechaInscDesde))
  const [hasta, setHasta] = useState(aInput(cph.fechaInscHasta))
  const [fechaExamen, setFechaExamen] = useState(aInput(cph.fechaExamen))
  const [modalInscripto, setModalInscripto] = useState(false)
  const [form, setForm] = useState(FORM_VACIO)
  const [modalDesierto, setModalDesierto] = useState(false)
  const [desiertoDisp, setDesiertoDisp] = useState('')
  const [desiertoFecha, setDesiertoFecha] = useState('')
  const [desiertoObs, setDesiertoObs] = useState('')
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const archivoRef = useRef<HTMLInputElement>(null)
  useEffect(() => { setDesde(aInput(cph.fechaInscDesde)) }, [cph.fechaInscDesde])
  useEffect(() => { setHasta(aInput(cph.fechaInscHasta)) }, [cph.fechaInscHasta])
  useEffect(() => { setFechaExamen(aInput(cph.fechaExamen)) }, [cph.fechaExamen])

  const habilitada = etapa3Habilitada(cph, !!jurado?.confirmado)
  const deshab = motivoLectura !== null || !habilitada
  const cerrada = !!cph.inscripcionCerrada || !!cph.fechaExamen
  const examenPublicado = !!cph.fechaExamen
  const presentadosConfirmados = !!cph.presentadosConfirmados
  const omConfirmado = !!cph.ordenMeritoConfirmado
  const ocupado = [cerrar, reabrir, publicar, despublicar, confirmarPres, revertirPres, confirmarOm, revertirOm].some((m) => m.isPending)
  const ordenados = [...inscriptos].sort((a, b) => (a.ordenMerito ?? Infinity) - (b.ordenMerito ?? Infinity) || a.apellido.localeCompare(b.apellido) || a.nombre.localeCompare(b.nombre))
  const { hayRepetidas, presentadosSinPos } = faltantesOrdenMerito(inscriptos)

  async function ejecutar(fn: () => Promise<unknown>, ok?: string) {
    setErrorAccion(null)
    try {
      await fn()
      if (ok) toast.success(ok)
      return true
    } catch (e) {
      setErrorAccion(mensajeDeError(e))
      return false
    }
  }
  async function calcularOrden() {
    const ranking = calcularOrdenMerito(inscriptos)
    const cambios = inscriptos.filter((i) => (ranking.get(i.id) ?? null) !== (i.ordenMerito ?? null))
    const ok = await ejecutar(async () => {
      for (const i of cambios) await actualizar.mutateAsync({ inscriptoId: i.id, body: { ordenMerito: ranking.get(i.id) ?? null } })
    })
    if (ok) toast.success(cambios.length > 0 ? `Orden de mérito recalculado: ${cambios.length} posición(es) actualizada(s).` : 'El orden de mérito ya está al día con las notas cargadas.')
  }
  function cerrarModalDesierto() {
    setModalDesierto(false)
    setDesiertoDisp('')
    setDesiertoFecha('')
    setDesiertoObs('')
  }

  return (
    <div className="space-y-5">
      {ToastUI}
      {ConfirmUI}
      {motivoLectura && <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">{motivoLectura}</p>}
      {!habilitada && (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Completá la etapa 2 (fecha de autorización, jurado confirmado, disposición y tipo de gestión) para cargar la inscripción y el examen.
        </p>
      )}
      {errorAccion && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorAccion}</p>}

      {/* Fechas de inscripción + publicar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Inscripción desde</label>
          <input type="date" className={CLS} value={desde} onChange={(e) => setDesde(e.target.value)} disabled={deshab || cerrada} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Inscripción hasta</label>
          <input type="date" className={CLS} value={hasta} onChange={(e) => setHasta(e.target.value)} disabled={deshab || cerrada} />
        </div>
      </div>
      {!deshab && (
        !cerrada ? (
          <button className="btn-primary whitespace-nowrap text-sm" disabled={cerrar.isPending} onClick={async () => {
            if (!desde || !hasta) { toast.error('Cargá las fechas de inscripción (desde y hasta).'); return }
            if (await confirm({ titulo: 'Publicar fechas de inscripción', mensaje: 'El sub-estado avanza a “Publicación Examen” y no se podrán agregar más inscriptos. ¿Publicar?' }))
              await ejecutar(() => cerrar.mutateAsync({ fechaInscDesde: desde, fechaInscHasta: hasta }), 'Fechas de inscripción publicadas.')
          }}>{cerrar.isPending ? 'Publicando…' : '📢 Publicar fechas de inscripción'}</button>
        ) : (
          <button className="btn-outline whitespace-nowrap text-xs" disabled={reabrir.isPending || examenPublicado}
            title={examenPublicado ? 'Despublicá primero el examen' : undefined} onClick={async () => {
              if (await confirm({ titulo: 'Reabrir inscripciones', mensaje: 'El sub-estado vuelve a “Inscripción de exámenes”. ¿Reabrir?' }))
                await ejecutar(() => reabrir.mutateAsync(undefined))
            }}>↩ Reabrir inscripciones</button>
        )
      )}

      {/* Fecha de examen / fecha de orden de mérito (se completa al confirmar) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha de examen</label>
          <input type="date" className={`${CLS} ${examenPublicado ? 'bg-gray-50 text-gray-500' : ''}`} value={fechaExamen}
            onChange={(e) => setFechaExamen(e.target.value)} readOnly={examenPublicado} disabled={deshab} />
          {!deshab && (
            !examenPublicado ? (
              <button className="btn-primary mt-2 whitespace-nowrap text-xs" disabled={publicar.isPending || !cph.inscripcionCerrada}
                title={!cph.inscripcionCerrada ? 'Publicá primero las fechas de inscripción' : undefined} onClick={async () => {
                  if (!fechaExamen) { toast.error('Cargá la fecha de examen.'); return }
                  if (await confirm({ titulo: 'Publicar examen', mensaje: 'Se publicará la fecha de examen. ¿Continuar?' }))
                    await ejecutar(() => publicar.mutateAsync({ fechaExamen }), 'Examen publicado.')
                }}>{publicar.isPending ? 'Publicando…' : '📢 Publicar examen'}</button>
            ) : (
              <button className="btn-outline mt-2 whitespace-nowrap text-xs" disabled={despublicar.isPending || presentadosConfirmados}
                title={presentadosConfirmados ? 'Revertí primero los presentados' : undefined} onClick={async () => {
                  if (await confirm({ titulo: 'Despublicar examen', mensaje: 'Se quitará la fecha de examen publicada. ¿Continuar?' }))
                    await ejecutar(() => despublicar.mutateAsync(undefined))
                }}>↩ Despublicar examen</button>
            )
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha orden de mérito</label>
          <input type="date" className={`${CLS} bg-gray-50 text-gray-500`} value={aInput(cph.fechaOrdenMerito)} readOnly
            title="Se completa automáticamente al confirmar el orden de mérito" />
        </div>
      </div>

      {/* Inscriptos */}
      <div className="rounded-lg border border-gray-200 bg-white px-4 py-4">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-2 text-sm font-semibold text-gray-800">Inscriptos</p>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">Inscriptos: <strong>{inscriptos.length}</strong></span>
              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">Presentados: <strong>{inscriptos.filter((i) => i.presentoExamen).length}</strong></span>
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">En orden de mérito: <strong>{inscriptos.filter((i) => i.ordenMerito != null).length}</strong></span>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {cph.inscripcionCerrada
                ? `Inscripciones cerradas${cph.fechaCierreInscripcion ? ` el ${fechaCorta(cph.fechaCierreInscripcion as string)}` : ''}.`
                : 'Cargá inscriptos uno por uno o importá un Excel/CSV. La cantidad se calcula sola.'}
            </p>
          </div>
          {!deshab && (
            <div className="flex w-56 shrink-0 flex-col gap-2">
              <button className="btn-outline w-full whitespace-nowrap text-sm" onClick={() => archivoRef.current?.click()} disabled={importar.isPending || !!cph.inscripcionCerrada}>
                {importar.isPending ? 'Importando…' : '⬆ Importar Excel/CSV'}
              </button>
              <input ref={archivoRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setErrorAccion(null)
                try {
                  const r = await importar.mutateAsync(file)
                  toast.success(`Importados ${r.creados} inscriptos. Ignorados: ${r.ignorados}. Total: ${r.total}.`)
                } catch (err) {
                  setErrorAccion(mensajeDeError(err, 'No se pudo importar el archivo.'))
                } finally {
                  if (archivoRef.current) archivoRef.current.value = ''
                }
              }} />
              <button className="btn-primary w-full whitespace-nowrap text-sm" disabled={!!cph.inscripcionCerrada} onClick={() => { setForm(FORM_VACIO); setModalInscripto(true) }}>
                + Agregar inscripto
              </button>
            </div>
          )}
        </div>
        {(hayRepetidas || presentadosSinPos > 0) && (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            ⚠ Orden de mérito:{hayRepetidas && ' hay posiciones repetidas.'}{presentadosSinPos > 0 && ` faltan asignar ${presentadosSinPos} posición(es) de presentados.`}
          </div>
        )}
        {inscriptos.length === 0 ? (
          <p className="text-sm text-gray-400">Sin inscriptos cargados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[11px] uppercase tracking-wide text-gray-400">
                  <th className="py-2 pr-3">Apellido y nombre</th>
                  <th className="py-2 pr-3">DNI</th>
                  <th className="py-2 pr-3">CUIL</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3 text-center">Presentó</th>
                  <th className="py-2 pr-3 text-center">Nota</th>
                  <th className="py-2 pr-3 text-center">Orden mérito</th>
                </tr>
              </thead>
              <tbody>
                {ordenados.map((ins) => (
                  <tr key={ins.id} className="border-b border-gray-50">
                    <td className="py-2 pr-3 font-medium text-gray-800">{ins.apellido}, {ins.nombre}</td>
                    <td className="py-2 pr-3 text-gray-500">{ins.dni ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono text-gray-500">{ins.cuil ?? '—'}</td>
                    <td className="py-2 pr-3 text-gray-500">{ins.email ?? '—'}</td>
                    <td className="py-2 pr-3 text-center">
                      <input type="checkbox" className="checkbox" checked={ins.presentoExamen} disabled={deshab || actualizar.isPending || presentadosConfirmados}
                        title="Marcar si se presentó al examen. El orden de mérito se recalcula con el botón «Cargar notas / calcular orden»."
                        onChange={(e) => ejecutar(() => actualizar.mutateAsync({ inscriptoId: ins.id, body: { presentoExamen: e.target.checked } }))} />
                    </td>
                    <td className="py-2 pr-3 text-center">
                      {ins.presentoExamen ? (
                        <input type="number" min={0} max={10} step={0.01} className="h-8 w-16 rounded border border-gray-300 px-1 text-center disabled:bg-gray-100"
                          defaultValue={ins.nota ?? ''} disabled={deshab || actualizar.isPending || omConfirmado}
                          title="Nota del examen (0-10). El orden de mérito se calcula con el botón «Cargar notas / calcular orden»."
                          onBlur={(e) => {
                            const raw = e.target.value
                            let val = raw === '' ? null : Number(raw)
                            if (val != null) val = Math.min(10, Math.max(0, val))
                            if (val === (ins.nota ?? null)) return
                            void ejecutar(() => actualizar.mutateAsync({ inscriptoId: ins.id, body: { nota: val } }))
                          }} />
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="py-2 pr-3 text-center">
                      {ins.presentoExamen
                        ? <span className={`font-semibold ${ins.ordenMerito != null ? 'text-gray-800' : 'text-gray-300'}`}>{ins.ordenMerito ?? '—'}</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Presentados y orden de mérito */}
      <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/60 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-indigo-900">Presentados al examen</p>
            <p className="mt-0.5 text-xs text-indigo-800">
              {presentadosConfirmados ? 'Confirmado: la marca de presentes quedó fija.' : 'Marcá en la tabla quién se presentó y confirmá para congelar la lista.'}
            </p>
          </div>
          {!deshab && (presentadosConfirmados ? (
            <button className="btn-outline text-sm" disabled={ocupado || omConfirmado} onClick={async () => {
              if (await confirm({ titulo: 'Revertir presentados', mensaje: 'Vas a poder volver a editar quién se presentó. ¿Continuar?' }))
                await ejecutar(() => revertirPres.mutateAsync(undefined))
            }}>↩ Revertir presentados</button>
          ) : (
            <button className="btn-primary text-sm" disabled={ocupado} onClick={async () => {
              if (await confirm({ titulo: 'Confirmar presentados', mensaje: 'Se congelará quién se presentó al examen (no se podrá editar luego). ¿Confirmar?' }))
                await ejecutar(() => confirmarPres.mutateAsync(undefined))
            }}>✓ Confirmar presentados</button>
          ))}
        </div>
        <div className="h-px bg-indigo-100" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-indigo-900">Orden de mérito</p>
            <p className="mt-0.5 text-xs text-indigo-800">
              {omConfirmado ? 'Confirmado: el ranking quedó fijo y se generó el acta.' : 'Asigná la posición a cada presentado y confirmá (la fecha se toma de hoy).'}
            </p>
          </div>
          {!deshab && (omConfirmado ? (
            <button className="btn-outline text-sm" disabled={ocupado} onClick={async () => {
              if (await confirm({ titulo: 'Revertir orden de mérito', mensaje: 'El ranking volverá a ser editable y se quitará la fecha de orden de mérito. ¿Continuar?' }))
                await ejecutar(() => revertirOm.mutateAsync(undefined))
            }}>↩ Revertir orden de mérito</button>
          ) : (
            <div className="flex items-center gap-2">
              <button className="btn-outline text-sm" disabled={actualizar.isPending}
                title="Recalcula la posición de todos a partir de las notas cargadas" onClick={calcularOrden}>📊 Cargar notas / calcular orden</button>
              <button className="btn-primary text-sm" disabled={ocupado || !presentadosConfirmados}
                title={!presentadosConfirmados ? 'Confirmá primero los presentados' : undefined} onClick={async () => {
                  if (await confirm({ titulo: 'Confirmar orden de mérito', mensaje: 'Se fijará el ranking, la fecha de orden de mérito será hoy y se habilitará el acta. ¿Confirmar?' }))
                    await ejecutar(() => confirmarOm.mutateAsync(undefined))
                }}>✓ Confirmar orden de mérito</button>
            </div>
          ))}
        </div>
      </div>

      {/* Declarar ronda desierta: relanza el concurso desde la etapa 1 */}
      {motivoLectura === null && concurso.estado !== 'finalizado' && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-red-800">Declarar ronda desierta</p>
            <p className="mt-0.5 text-xs text-red-600">Registra la ronda como desierta, guarda el historial y relanza el concurso desde la Etapa 1.</p>
          </div>
          <button className="btn-danger shrink-0 text-sm" onClick={() => { setErrorAccion(null); setModalDesierto(true) }}>Declarar desierto</button>
        </div>
      )}

      {modalInscripto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="mx-4 w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4">
              <h3 className="font-primary font-bold text-gray-900">Agregar inscripto</h3>
              <p className="mt-0.5 text-xs text-gray-500">Apellido y nombre son obligatorios. El resto es opcional. El CUIL (11 dígitos) hace falta para armar el orden de mérito.</p>
            </div>
            <div className="grid grid-cols-2 gap-4 px-6 py-5">
              {([['apellido', 'Apellido', true], ['nombre', 'Nombre', true], ['dni', 'DNI', false], ['cuil', 'CUIL', false]] as const).map(([k, label, req]) => (
                <div key={k}>
                  <label className="mb-1 block text-sm font-semibold text-gray-700">{label}{req && <span className="text-danger"> *</span>}</label>
                  <input type="text" className={CLS} value={form[k]} autoFocus={k === 'apellido'} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
                </div>
              ))}
              <div className="col-span-2">
                <label className="mb-1 block text-sm font-semibold text-gray-700">Email</label>
                <input type="email" className={CLS} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </div>
            </div>
            {errorAccion && <p role="alert" className="mx-6 mb-3 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">{errorAccion}</p>}
            <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
              <button className="btn-outline" onClick={() => setModalInscripto(false)} disabled={crear.isPending}>Cancelar</button>
              <button className="btn-primary" disabled={!form.apellido.trim() || !form.nombre.trim() || crear.isPending} onClick={async () => {
                const ok = await ejecutar(() => crear.mutateAsync({
                  apellido: form.apellido.trim(), nombre: form.nombre.trim(),
                  dni: form.dni.trim() || undefined, cuil: form.cuil.trim() || undefined, email: form.email.trim() || undefined,
                }), 'Inscripto agregado.')
                if (ok) setModalInscripto(false)
              }}>{crear.isPending ? 'Guardando…' : 'Agregar'}</button>
            </div>
          </div>
        </div>
      )}

      {modalDesierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="mx-4 w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4">
              <h3 className="font-primary font-bold text-gray-900">Declarar desierto</h3>
              <p className="mt-0.5 text-xs text-gray-500">Se guardará un snapshot de la ronda y se limpiarán los campos para el relanzamiento.</p>
            </div>
            <div className="space-y-4 px-6 py-4">
              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">Disposición de desierto <span className="text-danger">*</span></label>
                <input type="text" className={CLS} value={desiertoDisp} onChange={(e) => setDesiertoDisp(e.target.value)} placeholder="Ej: DISP-123/MSGC/26" autoFocus />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">Fecha de disposición <span className="text-danger">*</span></label>
                <input type="date" className={CLS} value={desiertoFecha} onChange={(e) => setDesiertoFecha(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">Observaciones</label>
                <textarea rows={2} className="w-full rounded border border-gray-300 px-3 py-2 focus:border-secondary focus:outline-none focus:ring-1 focus:ring-secondary"
                  value={desiertoObs} onChange={(e) => setDesiertoObs(e.target.value)} placeholder="Motivo del desierto..." />
              </div>
            </div>
            {errorAccion && <p role="alert" className="mx-6 mb-3 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">{errorAccion}</p>}
            <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
              <button className="btn-outline" onClick={cerrarModalDesierto} disabled={desierto.isPending}>Cancelar</button>
              <button className="btn-danger" disabled={!desiertoDisp.trim() || !desiertoFecha || desierto.isPending} onClick={async () => {
                const ok = await ejecutar(() => desierto.mutateAsync({ dispoDesierta: desiertoDisp.trim(), fechaDispoDesierta: desiertoFecha, observaciones: desiertoObs.trim() || undefined }))
                if (ok) {
                  cerrarModalDesierto()
                  onDesierto?.()
                }
              }}>{desierto.isPending ? 'Guardando…' : 'Confirmar desierto'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
