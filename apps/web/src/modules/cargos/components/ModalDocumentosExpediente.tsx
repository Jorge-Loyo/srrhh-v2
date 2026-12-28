// Documentos (Informe GEDO) de solicitud de cargos de un expediente. Se puede dividir el expediente en varios
// documentos (p. ej. de 10 enfermeros, uno con 5 y otro con el resto) y editar el texto de cada uno, como los
// documentos de concursos: la versión editada queda guardada y es la que se descarga.
import { useEffect, useMemo, useState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { getApiErrorMessage } from '@/shared/lib/utils'
import {
  useActualizarDocumentoAlta, useBorrarDocumentoAlta, useCrearDocumentoAlta, useDocumentosExpediente, type DocumentoAlta,
} from '../hooks/useDocumentosAlta'
import {
  contenidoGenerado, letraItem, nombreArchivoDocAlta, totalCargosDoc, type ContenidoDocAlta, type ItemDoc, type SolicitudDoc,
} from '../lib/documentoAltaCargos'
import { exportarDocumentoAltaPdf } from '../lib/exportarDocumentoAlta'

const capitalizar = (s: string | null | undefined) => (s ? s.charAt(0).toLocaleUpperCase('es') + s.slice(1).toLocaleLowerCase('es') : '')
const etiquetaSolicitud = (s: SolicitudDoc) => `${s.hospital.sigla} · ${capitalizar(s.literalPuesto)}${s.especialidad ? ` · ${capitalizar(s.especialidad)}` : ''}`

// ── Elegir qué solicitudes (y cuántos cargos de cada una) toma el documento ──
function SelectorItems({ solicitudes, inicial, maximo, onGuardar, onCancelar, guardando, textoBoton }: {
  solicitudes: SolicitudDoc[]
  inicial: ItemDoc[]
  /** Cantidad máxima por solicitud para este documento (lo que queda + lo que ya tiene). */
  maximo: (s: SolicitudDoc) => number
  onGuardar: (items: ItemDoc[]) => void
  onCancelar: () => void
  guardando: boolean
  textoBoton: string
}) {
  const [cant, setCant] = useState<Record<string, number>>(() => Object.fromEntries(inicial.map((i) => [i.solicitudId, i.cantidad])))
  const items = solicitudes.map((s) => ({ solicitudId: s.id, cantidad: cant[s.id] ?? 0 })).filter((i) => i.cantidad > 0)
  return (
    <div className="space-y-3">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="px-2 py-1.5 text-left">Solicitud</th>
            <th className="px-2 py-1.5 text-left">Carrera</th>
            <th className="px-2 py-1.5 text-center">Del expediente</th>
            <th className="px-2 py-1.5 text-center">Disponibles</th>
            <th className="px-2 py-1.5 text-center">En este documento</th>
          </tr>
        </thead>
        <tbody>
          {solicitudes.map((s) => {
            const max = maximo(s)
            return (
              <tr key={s.id} className="border-b border-gray-100">
                <td className="px-2 py-1.5">{etiquetaSolicitud(s)}</td>
                <td className="px-2 py-1.5 text-gray-500">{s.escalafon.nombre}</td>
                <td className="px-2 py-1.5 text-center tabular-nums">{s.cantidad}</td>
                <td className="px-2 py-1.5 text-center tabular-nums">{max}</td>
                <td className="px-2 py-1.5 text-center">
                  <input type="number" min={0} max={max} value={cant[s.id] ?? 0} disabled={max === 0}
                    onChange={(e) => setCant((c) => ({ ...c, [s.id]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) }))}
                    className="w-16 h-7 text-center rounded border border-gray-300 disabled:bg-gray-50" />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="flex items-center justify-end gap-2">
        <span className="text-xs text-gray-600 mr-auto">{totalCargosDoc(items)} cargos en el documento</span>
        <button type="button" onClick={onCancelar} className="btn-outline text-xs">Cancelar</button>
        <button type="button" disabled={items.length === 0 || guardando} onClick={() => onGuardar(items)} className="btn-primary text-xs disabled:opacity-40">
          {guardando ? 'Guardando...' : textoBoton}
        </button>
      </div>
    </div>
  )
}

// ── Editor del texto del documento ───────────────────────────────────────────
function EditorContenido({ doc, solicitudes, expediente, onVolver }: {
  doc: DocumentoAlta
  solicitudes: SolicitudDoc[]
  expediente: string
  onVolver: () => void
}) {
  const generado = useMemo(() => contenidoGenerado(solicitudes, doc.items), [solicitudes, doc.items])
  const [c, setC] = useState<ContenidoDocAlta>(doc.contenido ?? generado)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const actualizar = useActualizarDocumentoAlta(expediente)
  useEffect(() => { setC(doc.contenido ?? generado) }, [doc.id, doc.contenido, generado])
  const cambiar = (p: Partial<ContenidoDocAlta>) => { setAviso(''); setC((x) => ({ ...x, ...p })) }
  const setGrupo = (bi: number, gi: number, p: Partial<ContenidoDocAlta['bloques'][number]['grupos'][number]>) =>
    cambiar({ bloques: c.bloques.map((b, i) => (i !== bi ? b : { ...b, grupos: b.grupos.map((g, j) => (j !== gi ? g : { ...g, ...p })) })) })

  async function guardar() {
    setError('')
    try { await actualizar.mutateAsync({ id: doc.id, contenido: c }); setAviso('Documento guardado. Las próximas descargas usan esta versión.') }
    catch (e) { setError(getApiErrorMessage(e)) }
  }
  async function restablecer() {
    setError('')
    try { await actualizar.mutateAsync({ id: doc.id, contenido: null }); setC(generado); setAviso('Se volvió al documento generado con los datos.') }
    catch (e) { setError(getApiErrorMessage(e)) }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onVolver} className="text-xs text-secondary font-semibold underline">← Documentos</button>
        <span className="text-sm font-bold text-gray-900">Documento {doc.numero}</span>
        <span className="text-xs text-gray-500">{totalCargosDoc(doc.items)} cargos · {doc.contenido ? 'versión editada' : 'generado con los datos (sin editar)'}</span>
      </div>
      <div>
        <label className="label">Destinatario</label>
        <input className="input text-sm" value={c.destinatario} onChange={(e) => cambiar({ destinatario: e.target.value })} />
      </div>
      <div>
        <label className="label">Fundamentación</label>
        <textarea className="input text-sm" rows={6} value={c.parrafos} onChange={(e) => cambiar({ parrafos: e.target.value })} />
        <p className="mt-1 text-[11px] text-gray-500">Una línea en blanco separa párrafos.</p>
      </div>
      <div>
        <label className="label">Texto previo al detalle</label>
        <input className="input text-sm" value={c.solicita} onChange={(e) => cambiar({ solicita: e.target.value })} />
      </div>
      <div className="rounded-lg border border-gray-200 divide-y divide-gray-100">
        {c.bloques.map((b, bi) => (
          <div key={bi} className="p-3 space-y-2">
            <input className="input text-sm font-bold" value={b.titulo}
              onChange={(e) => cambiar({ bloques: c.bloques.map((x, i) => (i === bi ? { ...x, titulo: e.target.value } : x)) })} />
            {b.grupos.map((g, gi) => (
              <div key={gi} className="pl-3 space-y-1">
                <input className="input text-xs" value={g.titulo} onChange={(e) => setGrupo(bi, gi, { titulo: e.target.value })} />
                {g.items.map((t, ti) => (
                  <div key={ti} className="flex items-center gap-2 pl-3">
                    <span className="text-xs text-gray-500 w-5">{letraItem(ti)}</span>
                    <input className="input flex-1 text-xs" value={t}
                      onChange={(e) => setGrupo(bi, gi, { items: g.items.map((x, k) => (k === ti ? e.target.value : x)) })} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div>
        <label className="label">Observaciones</label>
        <textarea className="input text-sm" rows={3} value={c.observaciones} onChange={(e) => cambiar({ observaciones: e.target.value })}
          placeholder="Se agregan al final del documento con el título «Observaciones:»" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-sm min-h-[1.25rem]">{error ? <span className="text-red-700">{error}</span> : aviso && <span className="text-green-700">{aviso}</span>}</div>
        <div className="flex gap-2">
          <button type="button" onClick={restablecer} disabled={actualizar.isPending} className="btn-outline text-xs" title="Descarta la edición y vuelve al texto generado">Volver al generado</button>
          <button type="button" onClick={() => exportarDocumentoAltaPdf(c, nombreArchivoDocAlta(expediente, doc.numero))} className="btn-outline text-xs">Descargar PDF</button>
          <button type="button" onClick={guardar} disabled={actualizar.isPending} className="btn-primary text-xs">{actualizar.isPending ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// ── Modal ────────────────────────────────────────────────────────────────────
export function ModalDocumentosExpediente({ expediente, onClose }: { expediente: string; onClose: () => void }) {
  const { data, isLoading, error } = useDocumentosExpediente(expediente)
  const crear = useCrearDocumentoAlta(expediente)
  const actualizar = useActualizarDocumentoAlta(expediente)
  const borrar = useBorrarDocumentoAlta(expediente)
  const [vista, setVista] = useState<{ tipo: 'lista' } | { tipo: 'nuevo' } | { tipo: 'items'; id: string } | { tipo: 'editar'; id: string }>({ tipo: 'lista' })
  const [err, setErr] = useState('')

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])

  const solicitudes = data?.solicitudes ?? []
  const documentos = data?.documentos ?? []
  const restanteTotal = solicitudes.reduce((s, x) => s + x.restante, 0)
  const docActual = 'id' in vista ? documentos.find((d) => d.id === vista.id) : undefined

  async function onCrear(items: ItemDoc[]) {
    setErr('')
    try { const d = await crear.mutateAsync(items); setVista({ tipo: 'editar', id: d.id }) } catch (e) { setErr(getApiErrorMessage(e)) }
  }
  async function onCambiarItems(id: string, items: ItemDoc[]) {
    setErr('')
    // Al cambiar los cargos del documento, el texto editado ya no corresponde: vuelve al generado.
    try { await actualizar.mutateAsync({ id, items, contenido: null }); setVista({ tipo: 'editar', id }) } catch (e) { setErr(getApiErrorMessage(e)) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div>
            <h2 className="font-primary text-lg font-bold text-gray-900">Documentos de solicitud de cargos</h2>
            <p className="text-xs text-gray-500">Expediente <span className="font-mono">{expediente}</span> · el número, la fecha y la firma los agrega GEDO</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600"><XMarkIcon className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {isLoading && <p className="text-sm text-gray-500">Cargando...</p>}
          {error && <p className="text-sm text-danger">{getApiErrorMessage(error)}</p>}
          {err && <p className="text-sm text-danger">{err}</p>}

          {data && vista.tipo === 'lista' && (
            <>
              {documentos.length === 0 ? (
                <p className="text-sm text-gray-500">Todavía no hay documentos. Creá uno con todos los cargos o dividí el expediente en varios.</p>
              ) : (
                <div className="space-y-2">
                  {documentos.map((d) => {
                    const contenido = d.contenido ?? contenidoGenerado(solicitudes, d.items)
                    return (
                      <div key={d.id} className="rounded-lg border border-gray-200 p-3 flex flex-wrap items-start gap-3">
                        <div className="flex-1 min-w-[16rem]">
                          <p className="text-sm font-bold text-gray-900">Documento {d.numero} <span className="font-normal text-xs text-gray-500">· {totalCargosDoc(d.items)} cargos{d.contenido ? ' · editado' : ''}</span></p>
                          <ul className="mt-1 text-xs text-gray-600">
                            {d.items.map((i) => {
                              const s = solicitudes.find((x) => x.id === i.solicitudId)
                              return <li key={i.solicitudId}>{i.cantidad} × {s ? etiquetaSolicitud(s) : i.solicitudId}</li>
                            })}
                          </ul>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => setVista({ tipo: 'editar', id: d.id })} className="btn-outline text-xs px-2.5 py-1">Editar texto</button>
                          <button type="button" onClick={() => setVista({ tipo: 'items', id: d.id })} className="btn-outline text-xs px-2.5 py-1">Cambiar cargos</button>
                          <button type="button" onClick={() => exportarDocumentoAltaPdf(contenido, nombreArchivoDocAlta(expediente, d.numero))} className="btn-primary text-xs px-2.5 py-1">PDF</button>
                          <button type="button" disabled={borrar.isPending}
                            onClick={() => { if (confirm(`¿Borrar el documento ${d.numero}?`)) borrar.mutate(d.id) }}
                            className="text-xs px-2.5 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50">Borrar</button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-gray-600">{restanteTotal > 0 ? `${restanteTotal} cargos del expediente todavía sin documento` : 'Todos los cargos del expediente tienen documento'}</span>
                <button type="button" disabled={restanteTotal === 0} onClick={() => setVista({ tipo: 'nuevo' })} className="btn-secondary text-xs disabled:opacity-40">+ Nuevo documento</button>
              </div>
            </>
          )}

          {data && vista.tipo === 'nuevo' && (
            <>
              <p className="text-sm font-bold text-gray-900">Nuevo documento</p>
              <p className="text-xs text-gray-600">Elegí cuántos cargos de cada solicitud van en este documento. Lo que quede se puede poner en otro.</p>
              <SelectorItems solicitudes={solicitudes} inicial={solicitudes.map((s) => ({ solicitudId: s.id, cantidad: s.restante }))}
                maximo={(s) => s.restante} onGuardar={onCrear} onCancelar={() => setVista({ tipo: 'lista' })} guardando={crear.isPending} textoBoton="Crear documento" />
            </>
          )}

          {data && vista.tipo === 'items' && docActual && (
            <>
              <p className="text-sm font-bold text-gray-900">Cargos del documento {docActual.numero}</p>
              <p className="text-xs text-amber-700">Si cambiás los cargos, el texto vuelve al generado con los datos nuevos.</p>
              <SelectorItems solicitudes={solicitudes} inicial={docActual.items}
                maximo={(s) => s.restante + (docActual.items.find((i) => i.solicitudId === s.id)?.cantidad ?? 0)}
                onGuardar={(items) => onCambiarItems(docActual.id, items)} onCancelar={() => setVista({ tipo: 'lista' })}
                guardando={actualizar.isPending} textoBoton="Guardar cargos" />
            </>
          )}

          {data && vista.tipo === 'editar' && docActual && (
            <EditorContenido doc={docActual} solicitudes={solicitudes} expediente={expediente} onVolver={() => setVista({ tipo: 'lista' })} />
          )}
        </div>
      </div>
    </div>
  )
}
