// Panel lateral con el detalle de una persona (dim_personas + su actividad): datos, cargos,
// concursos donde fue designada, cadena de mando e historial de roles SIAL. Mismo formato que
// el panel de /cargos; el código de cada cargo abre el panel del cargo encima.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { OcupacionConCargo, PersonaDetail } from '@srrhh/types'
import { CadenaMandoPanel } from '@/modules/cadena-mando/CadenaMandoPanel'
import { PanelCargoDim } from '@/modules/cargos/components/PanelCargoDim'
import { rutaWizard } from '@/modules/concursos-dim/lib/rutas'
import { capitalizar, capitalizarEtiqueta, nombrePersona } from '@/shared/lib/utils'
import { usePersona, usePersonaBajasSial } from '../hooks/usePersonas'

function fecha(iso: string | null | undefined): string | null {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null
}

function anios(iso: string | null | undefined): number | null {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null
  if (!m) return null
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const hoy = new Date()
  let n = hoy.getFullYear() - y
  if (hoy.getMonth() + 1 < mes || (hoy.getMonth() + 1 === mes && hoy.getDate() < d)) n--
  return n
}

const sinAcentos = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const esRetencion = (o: OcupacionConCargo) => sinAcentos(o.situacionRevista).includes('retencion')
const esSuplenteGuardia = (o: OcupacionConCargo) => !o.hasta && /sup.*guardia/.test(sinAcentos(o.cargo.descripcionRepa))
const idSialBase = (idSialRol: string | null | undefined) => idSialRol?.split('-').slice(0, 2).join('-')

// Si en la misma repartición y puesto hay una ocupación vigente con jefatura y otra sin, se oculta la de sin jefatura.
function filtrarDuplicados(ocupaciones: OcupacionConCargo[]): OcupacionConCargo[] {
  const grupos = new Map<string, OcupacionConCargo[]>()
  // El cargo base de una jefatura nunca se oculta: el jefe muestra los dos cargos.
  for (const o of ocupaciones.filter((o) => !o.hasta && !o.cargoBaseDe)) {
    const key = `${o.cargo.codigoRepa ?? ''}|${o.cargo.literalPuesto ?? ''}`
    grupos.set(key, [...(grupos.get(key) ?? []), o])
  }
  const ocultar = new Set<string>()
  for (const g of grupos.values()) {
    if (g.some((o) => o.codigoJefaturas) && g.some((o) => !o.codigoJefaturas)) g.filter((o) => !o.codigoJefaturas).forEach((o) => ocultar.add(o.id))
  }
  return ocupaciones.filter((o) => !ocultar.has(o.id))
}

// Orden: vigente → suplente de guardia → retención → baja/histórico.
const orden = (o: OcupacionConCargo) => (o.hasta ? 3 : esRetencion(o) ? 2 : esSuplenteGuardia(o) ? 1 : 0)

const ESTADO_CONCURSO: Record<string, string> = {
  no_iniciado: 'No iniciado', activo: 'Activo', autorizado: 'Autorizado', finalizado: 'Finalizado', suspendido: 'Suspendido', borrador: 'Borrador',
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
      <div className="text-sm text-gray-900 break-words">{children || '—'}</div>
    </div>
  )
}

function Plegable({ titulo, aviso, children }: { titulo: string; aviso?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="rounded-xl border border-gray-200 overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 bg-gray-50 px-4 py-2.5 text-left hover:bg-gray-100">
        <h3 className="text-sm font-bold text-gray-800">{titulo}</h3>
        <span className="flex items-center gap-3 text-xs">
          {aviso && <span className="font-semibold text-amber-700">{aviso}</span>}
          <span className="text-gray-500">{open ? '▲ Ocultar' : '▼ Ver'}</span>
        </span>
      </button>
      {open && children}
    </section>
  )
}

export function PanelPersona({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading, isError } = usePersona(id)
  const { data: bajasSial = [] } = usePersonaBajasSial(id)
  const [cargoAbierto, setCargoAbierto] = useState<string | null>(null)
  const p = data as PersonaDetail | undefined

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="h-full w-full max-w-3xl overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} aria-label="Detalle de la persona">
        {isLoading ? (
          <Cabecera titulo="Cargando…" onClose={onClose} />
        ) : isError || !p ? (
          <>
            <Cabecera titulo="Persona" onClose={onClose} />
            <p className="p-6 text-sm text-red-600">No se pudo cargar la persona.</p>
          </>
        ) : (
          <Contenido p={p} bajasSial={bajasSial} onClose={onClose} onAbrirCargo={setCargoAbierto} />
        )}
      </aside>
      {cargoAbierto && (
        <div onClick={(e) => e.stopPropagation()}>
          <PanelCargoDim codigo={cargoAbierto} onClose={() => setCargoAbierto(null)} />
        </div>
      )}
    </div>
  )
}

function Cabecera({ titulo, subtitulo, extra, onClose }: { titulo: string; subtitulo?: React.ReactNode; extra?: React.ReactNode; onClose: () => void }) {
  return (
    <header className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-navy px-6 py-4 text-white">
      <div className="min-w-0">
        <p className="text-lg font-bold leading-tight">{titulo}</p>
        {subtitulo}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {extra}
        <button type="button" onClick={onClose} className="rounded px-2 py-1 text-white/80 hover:bg-white/10" aria-label="Cerrar">✕</button>
      </div>
    </header>
  )
}

type BajaSial = ReturnType<typeof usePersonaBajasSial>['data'] extends (infer T)[] | undefined ? T : never

function Contenido({ p, bajasSial, onClose, onAbrirCargo }: { p: PersonaDetail; bajasSial: BajaSial[]; onClose: () => void; onAbrirCargo: (codigo: string) => void }) {
  const ocupaciones = [...filtrarDuplicados(p.ocupaciones)].sort((a, b) => orden(a) - orden(b))
  const vigente = ocupaciones.find((o) => !o.hasta && !esRetencion(o)) ?? ocupaciones.find((o) => !o.hasta)
  const especialidad = vigente?.cargo.especialidad ?? p.especialidadPrincipal
  const idSial = p.ocupaciones[0]?.idSialRol?.split('-')[0] ?? null
  // Roles SIAL (sin las filas de cargo base, que repiten el rol de su jefatura).
  const roles = p.ocupaciones.filter((o) => !o.cargoBaseDe)
  const edad = anios(p.fechaNacimiento)
  const antiguedad = anios(p.antiguedadDesde)
  const bajasPorIdSial = new Map(bajasSial.map((b) => [b.cargo, b]))
  const idSialesEnSistema = new Set(roles.map((o) => idSialBase(o.idSialRol)))
  const bajasFuera = bajasSial.filter((b) => !idSialesEnSistema.has(b.cargo))
  const sinCodigo = roles.filter((o) => !o.cargo.codigo).length + bajasFuera.filter((b) => !b.codigo_cargo).length
  const concursos = [
    ...p.concursosCphDesignado.map((c) => ({ ...c, tipo: 'cph' })),
    ...(p.concursosCeetpsDesignado ?? []).map((c) => ({ ...c, tipo: 'ceetps' })),
  ]
  const domicilio = [p.domicilio, p.localidad, p.provincia].filter(Boolean).join(', ')

  return (
    <>
      <Cabecera
        titulo={nombrePersona(p.apellidoNombre) || '—'}
        onClose={onClose}
        subtitulo={
          <>
            <p className="font-mono text-xs text-white/70">CUIL {p.cuil}{idSial ? ` · ID SIAL ${idSial}` : ''}</p>
            {vigente?.cargo.literalPuesto && (
              <p className="mt-1 text-sm text-white/90">
                {vigente.codigoJefaturas ? "★ " : ""}{capitalizar(vigente.cargo.literalPuesto)}{especialidad ? ` · ${capitalizar(especialidad)}` : ''}{vigente.cargo.hospital ? ` · ${vigente.cargo.hospital.sigla}` : ''}
              </p>
            )}
          </>
        }
        extra={
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${p.activo ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-600'}`}>
            {p.activo ? 'Activo' : 'Inactivo'}
          </span>
        }
      />
      <div className="space-y-6 p-6">
        <section className="grid grid-cols-2 gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 md:grid-cols-3">
          <Dato label="Documento">{p.numeroDoc ? `${p.tipoDoc ?? ''} ${p.numeroDoc}`.trim() : null}</Dato>
          <Dato label="Fecha de nacimiento">{fecha(p.fechaNacimiento) ? `${fecha(p.fechaNacimiento)}${edad !== null ? ` (${edad} años)` : ''}` : null}</Dato>
          <Dato label="Sexo">{p.sexo}</Dato>
          <Dato label="Primer cargo en Salud">{fecha(p.antiguedadDesde) ? `${fecha(p.antiguedadDesde)}${antiguedad !== null ? ` (${antiguedad} años)` : ''}` : null}</Dato>
          <Dato label="Especialidad principal">{capitalizar(especialidad)}</Dato>
          <Dato label="Teléfono">{p.telefono}</Dato>
          <Dato label="Mail personal">{p.mailPersonal}</Dato>
          <Dato label="Mail laboral">{p.mailLaboral}</Dato>
          <Dato label="Domicilio">{domicilio}</Dato>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold text-gray-800">Cargos ({ocupaciones.length})</h3>
          {!ocupaciones.length ? (
            <p className="text-sm text-gray-400">Sin cargos registrados.</p>
          ) : (
            <ol className="space-y-2">
              {ocupaciones.map((o) => {
                const baja = bajasPorIdSial.get(idSialBase(o.idSialRol) ?? '')
                const ret = esRetencion(o)
                const sup = !baja && esSuplenteGuardia(o)
                const jefatura = !!o.codigoJefaturas && o.codigoJefaturas.trim() !== '' && o.codigoJefaturas.trim() !== '0'
                const [etiqueta, color] = baja
                  ? ['Baja', 'border-gray-200 bg-white']
                  : o.hasta
                    ? ['Histórico', 'border-gray-200 bg-white']
                    : ret
                      ? ['Retención', 'border-amber-200 bg-amber-50']
                      : sup
                        ? ['Suplente de guardia', 'border-blue-200 bg-blue-50']
                        : [sinAcentos(o.situacionRevista).startsWith('comision') ? 'Comisión' : 'Activo', 'border-green-200 bg-green-50']
                const badge = baja || o.hasta ? 'bg-gray-100 text-gray-600' : ret ? 'bg-amber-100 text-amber-800' : sup ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                return (
                  <li key={o.id} className={`rounded-lg border p-3 ${color}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">
                          {jefatura && <span className="mr-1 text-amber-500" title={o.jcat ? `Cargo de jefe (JCAT ${o.jcat})` : 'Cargo de jefe'} aria-label="Cargo de jefe">★</span>}
                          {capitalizar(o.cargo.literalPuesto) || '—'}
                          {o.cargo.especialidad && <span className="font-normal text-gray-600"> · {capitalizar(o.cargo.especialidad)}</span>}
                        </p>
                        <p className="text-xs text-gray-600">
                          {o.cargo.hospital?.sigla ?? '—'}
                          {o.cargo.descripcionRepa && ` · ${capitalizar(o.cargo.descripcionRepa)}`}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {jefatura && <span className="rounded-full bg-primary/30 px-2 py-0.5 text-[11px] font-semibold text-gray-900" title={o.jefeEscalafon ?? undefined}>Jefatura{o.jcat ? ` · ${o.jcat}` : ''}</span>}
                        {o.cargoBaseDe && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-700" title={`Cargo base de la jefatura ${o.cargoBaseDe}`}>Cargo base</span>}
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge}`}>{etiqueta}</span>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-700 md:grid-cols-3">
                      <span>
                        Cargo:{' '}
                        {o.cargo.codigo ? (
                          <button type="button" onClick={() => onAbrirCargo(o.cargo.codigo!)} className="font-mono font-semibold text-secondary hover:underline" title="Ver el detalle del cargo">
                            {o.cargo.codigo}
                          </button>
                        ) : <span className="font-semibold text-amber-700">⚠ sin código</span>}
                      </span>
                      <span>ID SIAL rol: <span className="font-mono">{o.idSialRol ?? '—'}</span></span>
                      <span>Carrera: {o.cargo.codigoRegistro ? `CR ${o.cargo.codigoRegistro.codigo}` : '—'}</span>
                      <span>
                        Situación de revista:{' '}
                        <span className={`font-semibold ${baja || o.hasta ? 'text-gray-600' : ret ? 'text-amber-800' : 'text-green-700'}`}>
                          {baja ? 'Baja' : capitalizar(o.situacionRevista) || '—'}
                        </span>
                        {o.documentacionDelRol && !baja && !o.hasta && <span className="font-mono text-[11px] text-gray-500"> · {o.documentacionDelRol}</span>}
                      </span>
                      <span>En el padrón desde: {fecha(o.cargoDesdeFecha) ?? '—'}</span>
                      {!baja && o.cargoHastaFecha && <span>Hasta: {fecha(o.cargoHastaFecha)}</span>}
                    </div>
                    {!baja && !o.hasta && o.bloqMotivo && (
                      <p className="mt-1.5 inline-flex rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                        Bloqueado: {capitalizar(o.bloqMotivo)}{o.fechaBloqueo ? ` desde ${fecha(o.fechaBloqueo)}` : ''}
                      </p>
                    )}
                    {baja && (
                      <p className="mt-1 text-xs text-gray-600">
                        Baja {fecha(baja.cargo_hasta) ?? ''}{baja.mot_baja ? ` · ${capitalizar(baja.mot_baja)}` : ''}{baja.doc_resp_baja ? ` · ${baja.doc_resp_baja}` : ''}
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold text-gray-800">Concursos donde fue designada ({concursos.length})</h3>
          {!concursos.length ? (
            <p className="text-sm text-gray-400">No figura como designada en concursos.</p>
          ) : (
            <ul className="space-y-2">
              {concursos.map((k) => (
                <li key={`${k.tipo}-${k.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">
                      {k.tipo.toUpperCase()} · {ESTADO_CONCURSO[k.estado] ?? k.estado} · {k.hospital.sigla}{k.cargo.codigo ? ` · ${k.cargo.codigo}` : ''}
                    </p>
                    <p className="truncate text-xs text-gray-500">
                      {capitalizar(k.cargo.literalPuesto) || '—'}{k.resolucionDesignacion ? ` · ${k.resolucionDesignacion}` : ''}{fecha(k.fechaResolucion) ? ` · ${fecha(k.fechaResolucion)}` : ''}
                    </p>
                  </div>
                  <Link to={rutaWizard(k.tipo, k.concurso.id, k.concurso.etapa)} className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-gray-900 hover:bg-primary-dark">
                    Ver →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="overflow-hidden rounded-xl border border-gray-200">
          <CadenaMandoPanel personaId={p.id} />
        </div>

        <Plegable
          titulo={`Historial de roles SIAL (${roles.length + bajasFuera.length})`}
          aviso={sinCodigo > 0 ? `⚠ ${sinCodigo} sin código de cargo` : undefined}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-left uppercase tracking-wide text-gray-500">
                <tr>
                  {['Id SIAL rol', 'Cargo', 'Puesto', 'CR', 'Efector', 'En el padrón desde', 'Hasta', 'Estado'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {[...roles].sort((a, b) => Number(!!a.hasta) - Number(!!b.hasta)).map((o) => {
                  const baja = bajasPorIdSial.get(idSialBase(o.idSialRol) ?? '')
                  return (
                    <tr key={o.id} className={!o.cargo.codigo ? 'bg-amber-50' : baja ? 'bg-red-50' : ''}>
                      <td className="px-3 py-2 font-mono text-gray-600">{o.idSialRol ?? '—'}</td>
                      <td className="px-3 py-2 font-mono">
                        {o.cargo.codigo
                          ? <button type="button" onClick={() => onAbrirCargo(o.cargo.codigo!)} className="font-semibold text-secondary hover:underline">{o.cargo.codigo}</button>
                          : <span className="font-semibold text-amber-700">⚠ Sin asignar</span>}
                      </td>
                      <td className="px-3 py-2 text-gray-700">{capitalizar(o.cargo.literalPuesto) || '—'}</td>
                      <td className="px-3 py-2 text-gray-700" title={o.cargo.codigoRegistro ? capitalizarEtiqueta(o.cargo.codigoRegistro.literal) : undefined}>{o.cargo.codigoRegistro?.codigo ?? '—'}</td>
                      <td className="px-3 py-2 text-gray-700">{o.cargo.hospital?.sigla ?? '—'}</td>
                      <td className="px-3 py-2 text-gray-500">{fecha(o.cargoDesdeFecha) ?? '—'}</td>
                      <td className="px-3 py-2 text-gray-500">{fecha(o.cargoHastaFecha) ?? '—'}</td>
                      <td className="px-3 py-2">{baja ? <span className="font-semibold text-red-700">Baja{baja.mot_baja ? ` · ${capitalizar(baja.mot_baja)}` : ''}</span> : o.hasta ? 'Histórico' : <span className="font-semibold text-green-700">Vigente</span>}</td>
                    </tr>
                  )
                })}
                {bajasFuera.map((b) => (
                  <tr key={b.cargo} className={b.codigo_cargo ? 'bg-red-50' : 'bg-amber-50'}>
                    <td className="px-3 py-2 font-mono text-gray-600">{b.cargo}</td>
                    <td className="px-3 py-2 font-mono">{b.codigo_cargo ?? <span className="font-semibold text-amber-700">⚠ Sin asignar</span>}</td>
                    <td className="px-3 py-2 text-gray-700">{capitalizar(b.lit_puesto) || '—'}</td>
                    <td className="px-3 py-2 text-gray-700">{b.car_codigo ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-400">—</td>
                    <td className="px-3 py-2 text-gray-500">{fecha(b.cargo_desde) ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500">{fecha(b.cargo_hasta) ?? '—'}</td>
                    <td className="px-3 py-2 font-semibold text-red-700">Baja{b.mot_baja ? ` · ${capitalizar(b.mot_baja)}` : ''}</td>
                  </tr>
                ))}
                {!roles.length && !bajasFuera.length && (
                  <tr><td colSpan={8} className="px-3 py-4 text-center text-gray-400">Sin roles registrados.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Plegable>
      </div>
    </>
  )
}
