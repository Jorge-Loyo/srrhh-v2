import { useState } from 'react'
import { capitalizar, getApiErrorMessage } from '@/shared/lib/utils'
import { useGuardarIfAutorizacion } from '../hooks/useConcursoDim'
import {
  aplicarCambio, especialidadesDePuesto, puestosDeCarrera,
  type CatalogosEtapa1, type ConcursoDimDetalle, type FormEtapa1,
} from '../lib/etapa1'

const CLS = 'h-10 px-3 border border-gray-300 rounded w-full min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary disabled:bg-gray-100'

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-gray-700">{etiqueta}</span>
      {children}
    </label>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-gray-500">{etiqueta}</p>
      <p className="text-sm text-gray-900">{capitalizar(valor) || '—'}</p>
    </div>
  )
}

const fecha = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : null)

interface Props {
  concurso: ConcursoDimDetalle
  catalogos: CatalogosEtapa1
  form: FormEtapa1
  onChange: (f: FormEtapa1) => void
  soloLectura: boolean
  /** Etapa 1 ya avanzada: se puede editar y guardar solo el IF de autorización. */
  puedeEditarIf?: boolean
  tipo?: 'cph' | 'ceetps'
}

/** IF de autorización editable después de la etapa 1: botón Editar → Guardar / Cancelar. */
function IfAutorizacionEditable({ tipo, concursoId, valor }: { tipo: 'cph' | 'ceetps'; concursoId: string; valor: string }) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(valor)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const guardar = useGuardarIfAutorizacion(tipo, concursoId)
  return (
    <div>
      <div className="flex gap-2">
        <input className={CLS} value={editando ? texto : valor} maxLength={150} disabled={!editando}
          onChange={(e) => setTexto(e.target.value)} placeholder={editando ? 'Ej.: IF-2026-12345678-GCABA-DGAYDRH' : ''} />
        {!editando ? (
          <button type="button" onClick={() => { setTexto(valor); setEditando(true); setAviso(null) }}
            className="shrink-0 h-10 px-3 text-sm font-semibold rounded border border-secondary text-secondary-dark hover:bg-secondary/10">Editar</button>
        ) : (
          <>
            <button type="button" disabled={guardar.isPending}
              onClick={() => guardar.mutate(texto.trim() || null, {
                onSuccess: () => { setEditando(false); setAviso({ ok: true, texto: 'IF de autorización guardado.' }) },
                onError: (e) => setAviso({ ok: false, texto: getApiErrorMessage(e) }),
              })}
              className="shrink-0 h-10 px-3 text-sm font-semibold rounded bg-secondary text-white hover:opacity-90 disabled:opacity-50">
              {guardar.isPending ? 'Guardando…' : 'Guardar'}
            </button>
            <button type="button" onClick={() => { setEditando(false); setAviso(null) }}
              className="shrink-0 h-10 px-3 text-sm rounded border border-gray-300 hover:bg-gray-50">Cancelar</button>
          </>
        )}
      </div>
      {aviso && <p className={`mt-1 text-xs ${aviso.ok ? 'text-green-700' : 'text-red-600'}`}>{aviso.texto}</p>}
    </div>
  )
}

export function Etapa1Form({ concurso, catalogos, form, onChange, soloLectura, puedeEditarIf, tipo }: Props) {
  const cambiar = (p: Partial<FormEtapa1>) => onChange(aplicarCambio(catalogos, form, p))
  const puestos = puestosDeCarrera(catalogos, form.codigoRegistro)
  const especialidades = especialidadesDePuesto(catalogos, form.tipoCargoId)
  const puestoElegido = puestos.find((p) => p.id === form.tipoCargoId)
  const puedeDividir = form.codigoRegistro === '87' && /enfermer/i.test(puestoElegido?.nombre ?? '') && !concurso.division?.esHermano && (concurso.division?.hermanos.length ?? 0) === 0
  const esNuevoCargo = concurso.motivoOrigen === 'nuevo_cargo'
  // Cargo de guardia (CPH-G): solo se concursa por uno igual, sus atributos no se cambian al caratular.
  const esGuardia = /^(R-)?CPH-G-/.test(concurso.codigoCargo ?? '')
  const fijoPuesto = esGuardia && concurso.puesto?.id != null
  const fijoEspecialidad = esGuardia && concurso.especialidadConcurso?.id != null
  // La ampliación no surge de una baja: no se muestran los datos propios de la baja y la persona es el último ocupante.
  const esAmpliacion = concurso.motivoOrigen === 'ampliacion'
  const sinBaja = esNuevoCargo || esAmpliacion
  const baja = concurso.baja
  const etiquetaPersona = esAmpliacion || baja.persona?.fuente === 'ocupante' ? 'Último ocupante del cargo' : 'Persona de la baja'
  return (
    <div className="space-y-6">
      <section className="bg-gray-50 rounded-lg p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-3">{esNuevoCargo ? 'Datos de origen' : esAmpliacion ? 'Datos de la ampliación' : 'Datos de la baja'}</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Dato etiqueta={esNuevoCargo ? 'Documento de creación' : esAmpliacion ? 'Expediente de ampliación' : 'Expediente de baja'} valor={concurso.documentoOrigen} />
          <Dato etiqueta={esNuevoCargo ? 'Fecha de alta' : esAmpliacion ? 'Fecha de ampliación' : 'Fecha de baja'} valor={fecha(baja.fechaBaja)} />
          <Dato etiqueta="Cargo" valor={concurso.codigoCargo} />
          {sinBaja && <Dato etiqueta="Puesto del cargo" valor={concurso.cargo?.tipoCargo} />}
          {!sinBaja && <Dato etiqueta="ID SIAL rol de la baja" valor={baja.idSialRol ?? null} />}
          {!sinBaja && <Dato etiqueta="Puesto (del rol de la baja)" valor={baja.puestoRol ? capitalizar(baja.puestoRol) : null} />}
          <Dato etiqueta={etiquetaPersona} valor={baja.persona ? `${baja.persona.apellidoNombre ?? ''} (${baja.persona.cuil})` : null} />
          <Dato etiqueta="Especialidad del cargo" valor={concurso.cargo?.especialidad} />
          {!sinBaja && <Dato etiqueta="Tipo de baja" valor={baja.tipoBaja} />}
          {!sinBaja && <Dato etiqueta="Doc. respaldatoria" valor={baja.docRespaldatoria} />}
          {!sinBaja && <Dato etiqueta="Partida presupuestaria" valor={baja.partidaPresupuestaria} />}
          <Dato etiqueta="Carga horaria" valor={baja.cargaHoraria != null ? `${baja.cargaHoraria} hs` : null} />
          {!sinBaja && <Dato etiqueta="Fecha de pase paralelo" valor={fecha(baja.fechaPaseParalelo)} />}
          <Dato etiqueta="Estado del cargo" valor={concurso.cargo ? `${capitalizar(concurso.cargo.estado) || '—'} / ${capitalizar(concurso.cargo.subEstado) || '—'}` : null} />
        </div>
      </section>

      {esGuardia && !soloLectura && (
        <p className="rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Cargo de guardia (CPH-G): se concursa por uno igual. Efector, carrera, puesto y especialidad no se cambian.
        </p>
      )}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Campo etiqueta="Expediente de concurso *">
          <input className={CLS} value={form.eeConcurso} maxLength={150} disabled={soloLectura}
            onChange={(e) => cambiar({ eeConcurso: e.target.value })} />
        </Campo>
        <Campo etiqueta="IF de autorización">
          {soloLectura && puedeEditarIf && tipo
            ? <IfAutorizacionEditable tipo={tipo} concursoId={concurso.id} valor={form.ifAutorizacion} />
            : <input className={CLS} value={form.ifAutorizacion} maxLength={150} disabled={soloLectura}
                onChange={(e) => cambiar({ ifAutorizacion: e.target.value })} />}
        </Campo>
        <Campo etiqueta="Efector *">
          <select className={CLS} value={form.efector} disabled={soloLectura || esGuardia} onChange={(e) => cambiar({ efector: e.target.value })}>
            {!catalogos.efectores.some((e) => e.sigla === form.efector) && <option value={form.efector}>{form.efector}</option>}
            {catalogos.efectores.map((e) => <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre ? ` — ${capitalizar(e.nombre)}` : ''}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Carrera *">
          <select className={CLS} value={form.codigoRegistro} disabled={soloLectura || esGuardia} onChange={(e) => cambiar({ codigoRegistro: e.target.value })}>
            {!catalogos.carreras.some((c) => c.codigoRegistro === form.codigoRegistro) && <option value={form.codigoRegistro}>{form.codigoRegistro}</option>}
            {catalogos.carreras.map((c) => <option key={c.codigoRegistro} value={c.codigoRegistro}>{c.codigoRegistro} — {capitalizar(c.litCodReg)} ({c.tipoConcurso.toUpperCase()})</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Puesto *">
          <select className={CLS} value={form.tipoCargoId ?? ''} disabled={soloLectura || fijoPuesto}
            onChange={(e) => cambiar({ tipoCargoId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Elegí el puesto</option>
            {puestos.map((p) => <option key={p.id} value={p.id}>{capitalizar(p.nombre)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={`Especialidad del concurso${especialidades.length > 0 ? ' *' : ''}`}>
          <select className={CLS} value={form.especialidadId ?? ''} disabled={soloLectura || especialidades.length === 0 || fijoEspecialidad}
            onChange={(e) => cambiar({ especialidadId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{especialidades.length === 0 ? 'El puesto no tiene especialidades' : 'Elegí la especialidad'}</option>
            {especialidades.map((e) => <option key={e.id} value={e.id}>{capitalizar(e.nombre)}</option>)}
          </select>
        </Campo>
      </section>

      {concurso.cargo && !soloLectura && puedeDividir && (
        <section className="rounded-lg border border-gray-200 p-4 space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={form.dividir}
              onChange={(e) => cambiar({ dividir: e.target.checked, expediente2: '', transformar: false, prefijo: '' })} />
            Dividir en 2 cargos ENF-ATP (un expediente de concurso por cargo)
          </label>
          {form.dividir && (
            <Campo etiqueta="Segundo expediente de concurso *">
              <input className={CLS} value={form.expediente2} maxLength={150} onChange={(e) => cambiar({ expediente2: e.target.value })} />
            </Campo>
          )}
        </section>
      )}
    </div>
  )
}
