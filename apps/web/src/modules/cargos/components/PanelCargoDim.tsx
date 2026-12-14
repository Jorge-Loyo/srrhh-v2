// Panel lateral con el detalle de un cargo de dim_cargos: datos, historial de ocupantes y concursos.
import { rutaWizard } from '@/modules/concursos-dim/lib/rutas'
import { Link } from 'react-router-dom'
import { capitalizar, capitalizarEtiqueta, nombrePersona } from '@/shared/lib/utils'
import { useDetalleCargoDim } from '../hooks/useCargosDim'

const fecha = (d: string | null) => {
  if (!d) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d
}
const ESTADO_CONCURSO: Record<string, string> = {
  no_iniciado: 'No iniciado', activo: 'Activo', autorizado: 'Autorizado', finalizado: 'Finalizado', suspendido: 'Suspendido', borrador: 'Borrador',
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
      <div className="text-sm text-gray-900">{children || '—'}</div>
    </div>
  )
}

export function PanelCargoDim({ codigo, onClose }: { codigo: string; onClose: () => void }) {
  const { data: c, isLoading, isError } = useDetalleCargoDim(codigo)
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} aria-label={`Detalle del cargo ${codigo}`}>
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-navy px-6 py-4 text-white">
          <div className="min-w-0">
            <p className="font-mono text-lg font-bold">{codigo}</p>
            {c?.reparticion && <p className="text-sm text-white/80">{capitalizar(c.reparticion.nombre)}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded px-2 py-1 text-white/80 hover:bg-white/10" aria-label="Cerrar">✕</button>
        </header>
        {isLoading ? (
          <p className="p-6 text-sm text-gray-400">Cargando…</p>
        ) : isError || !c ? (
          <p className="p-6 text-sm text-red-600">No se pudo cargar el cargo.</p>
        ) : (
          <div className="space-y-6 p-6">
            <section className="grid grid-cols-2 gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <Dato label="Estado">{c.estado}{c.subEstado ? ` / ${c.subEstado}` : ''}</Dato>
              <Dato label="Efector">{c.efector ? `${c.efector.sigla}${c.efector.nombre && c.efector.nombre !== c.efector.sigla ? ` — ${capitalizarEtiqueta(c.efector.nombre)}` : ''}` : null}</Dato>
              <Dato label="Puesto">{capitalizar(c.puesto)}</Dato>
              <Dato label="Especialidad">{capitalizar(c.especialidad)}</Dato>
              <Dato label="Carrera">{c.codigoRegistro ? `CR ${c.codigoRegistro}${c.carrera ? ` — ${capitalizarEtiqueta(c.carrera)}` : ''}` : null}</Dato>
              <Dato label="Modalidad">{c.modalidad}</Dato>
              {c.reparticion?.codigo && <Dato label="Código de repartición">{c.reparticion.codigo}</Dato>}
              {c.cargoBaseCodigo && <Dato label="Cargo base">{c.cargoBaseCodigo}</Dato>}
              {c.cargoRetenidoCodigo && <Dato label="Cargo retenido">{c.cargoRetenidoCodigo}</Dato>}
              {(c.periodoDesde || c.periodoHasta) && <Dato label="Período">{fecha(c.periodoDesde)} al {fecha(c.periodoHasta)}</Dato>}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-bold text-gray-800">Ocupantes ({c.ocupantes.length})</h3>
              {!c.ocupantes.length ? (
                <p className="text-sm text-gray-400">Sin ocupantes registrados.</p>
              ) : (
                <ol className="space-y-2">
                  {c.ocupantes.map((o, i) => {
                    const actual = o.hasta === null
                    return (
                      <li key={`${o.idSialRol}-${i}`} className={`rounded-lg border p-3 ${actual ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-white'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-gray-900">{nombrePersona(o.apellidoNombre) || '—'}</p>
                            <p className="font-mono text-[11px] text-gray-500">{o.cuil ? `CUIL ${o.cuil} · ` : ''}{o.idSialRol}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${actual ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                            {actual ? 'Actual' : 'Anterior'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-gray-600">
                          {actual ? `En el padrón desde ${fecha(o.desde)}` : `En el padrón del ${fecha(o.desde)} al ${fecha(o.hasta)}`}{o.situacionRevista ? ` · ${capitalizar(o.situacionRevista)}` : ''}
                        </p>
                        {(o.docAlta || o.docBaja) && (
                          <p className="mt-0.5 font-mono text-[11px] text-gray-500">
                            {o.docAlta && <>Alta: {o.docAlta}</>}
                            {o.docAlta && o.docBaja && ' · '}
                            {!actual && o.docBaja && <>Baja: {o.docBaja}{o.motivoBaja ? ` (${capitalizar(o.motivoBaja)})` : ''}</>}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-bold text-gray-800">Concursos ({c.concursos.length})</h3>
              {!c.concursos.length ? (
                <p className="text-sm text-gray-400">El cargo no tiene concursos.</p>
              ) : (
                <ul className="space-y-2">
                  {c.concursos.map((k) => (
                    <li key={k.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">
                          {k.tipo.toUpperCase()} · {ESTADO_CONCURSO[k.estado] ?? k.estado}{k.etapa ? ` · etapa ${k.etapa}` : ''}
                        </p>
                        <p className="truncate font-mono text-[11px] text-gray-500">{k.eeConcurso ?? 'Sin expediente de concurso'} · {fecha(k.createdAt)}</p>
                      </div>
                      <Link to={rutaWizard(k.tipo, k.id, k.etapa)} className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-gray-900 hover:bg-primary-dark">
                        Ver →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  )
}
