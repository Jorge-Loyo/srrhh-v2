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
      <p className="text-sm text-gray-900">{valor || '—'}</p>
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
}

export function Etapa1Form({ concurso, catalogos, form, onChange, soloLectura }: Props) {
  const cambiar = (p: Partial<FormEtapa1>) => onChange(aplicarCambio(catalogos, form, p))
  const puestos = puestosDeCarrera(catalogos, form.codigoRegistro)
  const especialidades = especialidadesDePuesto(catalogos, form.tipoCargoId)
  const puestoElegido = puestos.find((p) => p.id === form.tipoCargoId)
  const puedeDividir = form.codigoRegistro === '87' && /enfermer/i.test(puestoElegido?.nombre ?? '') && !concurso.division?.esHermano && (concurso.division?.hermanos.length ?? 0) === 0
  const prefijos = puestoElegido?.prefijosPermitidos ?? []
  const esNuevoCargo = concurso.motivoOrigen === 'nuevo_cargo'
  const baja = concurso.baja
  return (
    <div className="space-y-6">
      <section className="bg-gray-50 rounded-lg p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-3">{esNuevoCargo ? 'Datos de origen' : 'Datos de la baja'}</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Dato etiqueta={esNuevoCargo ? 'Documento de creación' : 'Expediente de baja'} valor={concurso.documentoOrigen} />
          <Dato etiqueta={esNuevoCargo ? 'Fecha de alta' : 'Fecha de baja'} valor={fecha(baja.fechaBaja)} />
          <Dato etiqueta="Cargo" valor={concurso.codigoCargo} />
          <Dato etiqueta="Puesto del cargo" valor={concurso.cargo?.tipoCargo} />
          <Dato etiqueta="Persona de la baja" valor={baja.persona ? `${baja.persona.apellidoNombre ?? ''} (${baja.persona.cuil})` : null} />
          <Dato etiqueta="Especialidad del cargo" valor={concurso.cargo?.especialidad} />
          <Dato etiqueta="Tipo de baja" valor={baja.tipoBaja} />
          <Dato etiqueta="Doc. respaldatoria" valor={baja.docRespaldatoria} />
          <Dato etiqueta="Partida presupuestaria" valor={baja.partidaPresupuestaria} />
          <Dato etiqueta="Carga horaria" valor={baja.cargaHoraria != null ? String(baja.cargaHoraria) : null} />
          <Dato etiqueta="Fecha de pase paralelo" valor={fecha(baja.fechaPaseParalelo)} />
          <Dato etiqueta="Estado del cargo" valor={concurso.cargo ? `${concurso.cargo.estado ?? '—'} / ${concurso.cargo.subEstado ?? '—'}` : null} />
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Campo etiqueta="Expediente de concurso *">
          <input className={CLS} value={form.eeConcurso} maxLength={150} disabled={soloLectura}
            onChange={(e) => cambiar({ eeConcurso: e.target.value })} />
        </Campo>
        <Campo etiqueta="IF de autorización">
          <input className={CLS} value={form.ifAutorizacion} maxLength={150} disabled={soloLectura}
            onChange={(e) => cambiar({ ifAutorizacion: e.target.value })} />
        </Campo>
        <Campo etiqueta="Efector *">
          <select className={CLS} value={form.efector} disabled={soloLectura} onChange={(e) => cambiar({ efector: e.target.value })}>
            {!catalogos.efectores.some((e) => e.sigla === form.efector) && <option value={form.efector}>{form.efector}</option>}
            {catalogos.efectores.map((e) => <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Carrera *">
          <select className={CLS} value={form.codigoRegistro} disabled={soloLectura} onChange={(e) => cambiar({ codigoRegistro: e.target.value })}>
            {!catalogos.carreras.some((c) => c.codigoRegistro === form.codigoRegistro) && <option value={form.codigoRegistro}>{form.codigoRegistro}</option>}
            {catalogos.carreras.map((c) => <option key={c.codigoRegistro} value={c.codigoRegistro}>{c.codigoRegistro} — {c.litCodReg} ({c.tipoConcurso.toUpperCase()})</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Puesto *">
          <select className={CLS} value={form.tipoCargoId ?? ''} disabled={soloLectura}
            onChange={(e) => cambiar({ tipoCargoId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Elegí el puesto</option>
            {puestos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={`Especialidad del concurso${especialidades.length > 0 ? ' *' : ''}`}>
          <select className={CLS} value={form.especialidadId ?? ''} disabled={soloLectura || especialidades.length === 0}
            onChange={(e) => cambiar({ especialidadId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{especialidades.length === 0 ? 'El puesto no tiene especialidades' : 'Elegí la especialidad'}</option>
            {especialidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Campo>
      </section>

      {concurso.cargo && !soloLectura && (
        <section className="rounded-lg border border-gray-200 p-4 space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={form.transformar}
              onChange={(e) => cambiar({ dividir: false, expediente2: '', transformar: e.target.checked, prefijo: e.target.checked ? (prefijos.find((p) => p === 'ENF-ATP') ?? prefijos[0] ?? '') : '' })} />
            Transformar el cargo (el actual pasa a No vigente y se crea uno nuevo)
          </label>
          {form.transformar && (
            <Campo etiqueta="Prefijo del código del cargo nuevo">
              <select className={CLS} value={form.prefijo} onChange={(e) => cambiar({ prefijo: e.target.value })}>
                <option value="">Elegí el prefijo</option>
                {prefijos.map((p) => <option key={p} value={p}>{p}-</option>)}
              </select>
            </Campo>
          )}
          {puedeDividir && (
            <>
              <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                <input type="checkbox" checked={form.dividir}
                  onChange={(e) => cambiar({ dividir: e.target.checked, expediente2: '', ...(e.target.checked ? { transformar: false, prefijo: '' } : {}) })} />
                Dividir en 2 cargos ENF-ATP (un expediente de concurso por cargo)
              </label>
              {form.dividir && (
                <Campo etiqueta="Segundo expediente de concurso *">
                  <input className={CLS} value={form.expediente2} maxLength={150} onChange={(e) => cambiar({ expediente2: e.target.value })} />
                </Campo>
              )}
            </>
          )}
          <p className="text-xs text-gray-500">
            Cambiar el efector o la carrera transforma el cargo siempre. El cargo nuevo no hereda etiquetas ni repartición.
          </p>
        </section>
      )}
    </div>
  )
}
