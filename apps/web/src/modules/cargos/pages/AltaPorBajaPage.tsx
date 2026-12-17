import { rutaWizardGestion } from '@/modules/concursos-dim/lib/rutas'
import { useState } from 'react'
import { useDebounce } from '@/shared/hooks/useDebounce'
import { Link, useNavigate } from 'react-router-dom'
import { useDimEfectores, useDimCarreras } from '@/modules/dotacion/hooks/useDimDotacion'
import { exportGestionDocumento } from '@/shared/lib/exportConcursoDocs'
import { capitalizar, capitalizarEtiqueta } from '@/shared/lib/utils'
import { MenuDocumentos } from '../components/MenuDocumentos'
import {
  useGestionesConcurso,
  obtenerDocumentos,
  descargarPdfSolicitud,
  guardarDocumentoGestion,
  borrarDocumentoGestion,
} from '../hooks/useGestionesConcurso'
import { EditorDocumentoModal } from '@/modules/concursos-dim/components/EditorDocumentoModal'
import {
  LABEL_TIPO_GESTION,
  LABEL_ESTADO_GESTION,
  documentosDisponibles,
  type EstadoGestion,
  type GestionConcursoFila,
} from '../lib/gestionesConcurso'

const ORIGENES_GESTION = [
  {
    valor: 'Alta por Baja',
    titulo: 'Alta por Baja',
    desc: 'La persona se da de baja del cargo y se genera un concurso para cubrir la vacante que deja.',
  },
  {
    valor: 'Retención de Cargo',
    titulo: 'Retención de Cargo',
    desc: 'La persona deja la función pero retiene su cargo.',
  },
  {
    valor: 'Cobertura Dotación',
    titulo: 'Cobertura de Dotación',
    desc: 'Se cubre una vacante de dotación existente.',
  },
] as const

export function AltaPorBajaPage() {
  const [efector, setEfector]                 = useState('')
  const [codigoRegistro, setCodigoRegistro]   = useState('')
  const [estadoFiltro, setEstadoFiltro]       = useState<EstadoGestion | ''>('')
  const [busqueda, setBusqueda]               = useState('')
  const busquedaDeb = useDebounce(busqueda.trim(), 300)
  const [modalOrigenAbierto, setModalOrigen]  = useState(false)
  const [page, setPage]                       = useState(1)
  const [descargando, setDescargando]         = useState('')
  const [errorDescarga, setErrorDescarga]     = useState('')
  const [editando, setEditando] = useState<{ fila: GestionConcursoFila; doc: 'validacion' | 'autorizacion' } | null>(null)
  const navigate = useNavigate()

  function elegirOrigen(valor: string) {
    setModalOrigen(false)
    navigate(`/cargos/alta-por-baja/nueva?origen=${encodeURIComponent(valor)}`)
  }

  const { data, isLoading, isError } = useGestionesConcurso({
    page,
    limit: 50,
    ...(estadoFiltro && { estado: estadoFiltro }),
    ...(efector && { efector }),
    ...(codigoRegistro && { codigoRegistro }),
    ...(busquedaDeb.length >= 3 && { search: busquedaDeb }),
  })

  // Los filtros van al servidor: abarcan todas las gestiones y no solo la página visible.
  const { data: efectores } = useDimEfectores()
  const { data: carreras }  = useDimCarreras()

  const filas = data?.rows ?? []
  const hayFiltros = !!(efector || codigoRegistro || estadoFiltro || busquedaDeb)

  async function descargar(fila: GestionConcursoFila, doc: 'solicitud' | 'validacion' | 'autorizacion') {
    setErrorDescarga('')
    setDescargando(`${fila.id}:${doc}`)
    try {
      if (doc === 'solicitud') {
        await descargarPdfSolicitud(fila.id)
      } else {
        const dto = await obtenerDocumentos(fila.id)
        exportGestionDocumento(dto, doc, fila)
      }
    } catch {
      setErrorDescarga('No se pudo descargar el documento.')
    } finally {
      setDescargando('')
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-primary text-xl font-bold text-gray-900">Documentos de inicio de concursos</h1>
          <button className="btn-outline" onClick={() => setModalOrigen(true)}>
            Gestión de Cargos
          </button>
        </div>

        {modalOrigenAbierto && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => setModalOrigen(false)}
          >
            <div
              className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-primary text-lg font-bold text-gray-900">Gestión de Cargos</h2>
                <button
                  className="text-gray-400 hover:text-gray-600 text-xl leading-none"
                  onClick={() => setModalOrigen(false)}
                  aria-label="Cerrar"
                >
                  ×
                </button>
              </div>
              <p className="text-sm text-gray-500">Elegí el origen de la gestión. Cada uno tiene su propia lógica.</p>
              <div className="space-y-3">
                {ORIGENES_GESTION.map((o) => (
                  <button
                    key={o.valor}
                    onClick={() => elegirOrigen(o.valor)}
                    className="w-full text-left border border-gray-200 rounded-lg p-4 hover:border-secondary hover:bg-secondary/5 transition-colors"
                  >
                    <div className="font-semibold text-gray-900">{o.titulo}</div>
                    <div className="text-sm text-gray-500 mt-1">{o.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden>🔍</span>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPage(1) }}
            placeholder="Buscar por CUIL, expediente (baja, origen o concurso) o código de cargo"
            className="h-10 w-full pl-9 pr-3 border border-gray-300 rounded focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          />
        </div>
        <div className="flex gap-3">
          <select
            value={efector}
            onChange={(e) => { setEfector(e.target.value); setPage(1) }}
            className="h-10 px-3 border border-gray-300 rounded flex-1 min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          >
            <option value="">Todos los efectores</option>
            {(efectores ?? []).map((e) => (
              <option key={e.sigla} value={e.sigla}>{e.sigla}{e.nombre ? ` — ${e.nombre}` : ''}</option>
            ))}
          </select>
          <select
            value={codigoRegistro}
            onChange={(e) => { setCodigoRegistro(e.target.value); setPage(1) }}
            className="h-10 px-3 border border-gray-300 rounded flex-1 min-w-0 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          >
            <option value="">Todas las carreras</option>
            {(carreras ?? []).map((c) => (
              <option key={c.codigoRegistro} value={c.codigoRegistro}>CR {c.codigoRegistro} — {c.litCodReg}</option>
            ))}
          </select>
          <select
            value={estadoFiltro}
            onChange={(e) => { setEstadoFiltro(e.target.value as EstadoGestion | ''); setPage(1) }}
            className="h-10 px-3 border border-gray-300 rounded w-56 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          >
            <option value="">Todos los estados</option>
            {(Object.keys(LABEL_ESTADO_GESTION) as EstadoGestion[]).map((e) => (
              <option key={e} value={e}>{LABEL_ESTADO_GESTION[e]}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando documentos...</p>}
        {isError   && <p className="p-6 text-sm text-danger">No se pudo cargar el listado.</p>}
        {errorDescarga && <p className="px-4 py-2 text-sm text-danger">{errorDescarga}</p>}
        {!isLoading && !isError && filas.length === 0 && (
          <p className="p-6 text-sm text-gray-400 text-center">
            {hayFiltros ? 'Sin resultados para los filtros elegidos.' : 'Todavía no hay documentos gestionados desde el sistema.'}
          </p>
        )}
        {!isLoading && !isError && filas.length > 0 && (
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col className="w-[8%]" />
              <col className="w-[9%]" />
              <col className="w-[17%]" />
              <col className="w-[24%]" />
              <col className="w-[16%]" />
              <col className="w-[6%]" />
              <col className="w-[8%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead className="bg-navy text-white text-left text-[11px] uppercase tracking-wide">
              <tr>
                <th className="px-3 py-3 font-semibold">Fecha</th>
                <th className="px-3 py-3 font-semibold">Tipo</th>
                <th className="px-3 py-3 font-semibold">Documento de origen</th>
                <th className="px-3 py-3 font-semibold">Cargo</th>
                <th className="px-3 py-3 font-semibold">Efector</th>
                <th className="px-3 py-3 font-semibold text-center" title="La baja ya figura en la carga de Bajas SIAL">Baja SIAL</th>
                <th className="px-3 py-3 font-semibold">Estado</th>
                <th className="px-3 py-3 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filas.map((fila) => {
                const disp = documentosDisponibles(fila)
                const enCurso = descargando.startsWith(`${fila.id}:`) ? descargando : null
                return (
                  <tr key={fila.id} className="align-top odd:bg-white even:bg-gray-50 hover:bg-primary/10">
                    <td className="px-3 py-3 text-gray-600 whitespace-nowrap">
                      {new Date(fila.createdAt).toLocaleDateString('es-AR')}
                    </td>
                    <td className="px-3 py-3 text-gray-700">{LABEL_TIPO_GESTION[fila.tipo]}</td>
                    <td className="px-3 py-3 text-gray-600 text-xs break-words">{fila.documentoOrigen ?? '—'}</td>
                    <td className="px-3 py-3">
                      <p className="font-mono text-xs font-semibold text-gray-900">{fila.codigoCargo ?? '—'}</p>
                      <p className="text-gray-800 truncate" title={fila.puesto ?? ''}>{capitalizar(fila.puesto) || '—'}</p>
                      {fila.especialidad && <p className="text-xs text-gray-500 truncate" title={fila.especialidad}>{capitalizar(fila.especialidad)}</p>}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-mono text-xs font-semibold text-gray-800">{fila.efector.sigla}</p>
                      {fila.carrera?.litCodReg && <p className="text-xs text-gray-500 truncate" title={fila.carrera.litCodReg}>{capitalizarEtiqueta(fila.carrera.litCodReg)}</p>}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {fila.enBajaSial === true && (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-green-700 font-bold" title="La baja ya figura en Bajas SIAL" aria-label="En Bajas SIAL">✓</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-gray-700 text-xs">{LABEL_ESTADO_GESTION[fila.estado]}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-end gap-1.5">
                        {fila.tipo === 'ampliacion' ? (
                          <button
                            className="btn-outline text-xs whitespace-nowrap"
                            disabled={!disp.solicitud || descargando === `${fila.id}:solicitud`}
                            title={disp.solicitud ? undefined : 'La solicitud no tiene expediente'}
                            onClick={() => descargar(fila, 'solicitud')}
                          >
                            Solicitud
                          </button>
                        ) : (
                          <MenuDocumentos
                            tamano="sm"
                            descargando={enCurso}
                            onDescargar={(doc) => descargar(fila, doc)}
                            onEditar={(doc) => setEditando({ fila, doc })}
                            documentos={[
                              { id: 'validacion', label: 'Validación', descripcion: 'Solicitud de validación de la vacante', disponible: disp.gestion },
                              { id: 'autorizacion', label: 'Autorización', descripcion: 'Autorización para la cobertura', disponible: disp.autorizacion, motivo: 'No disponible para este tipo de documento' },
                            ]}
                          />
                        )}
                        {fila.concurso && (
                          <Link
                            to={rutaWizardGestion(fila.concurso.tipo, fila.concurso.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-gray-900 shadow-sm hover:bg-primary-dark whitespace-nowrap"
                          >
                            Ir al concurso →
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {data && (
          <p className="px-4 py-2 text-xs text-gray-400 border-t">{data.total.toLocaleString('es-AR')} {data.total === 1 ? 'documento' : 'documentos'}</p>
        )}
        {data && data.pages > 1 && (
          <div className="flex items-center gap-3 text-sm px-4 py-3 border-t">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 border rounded disabled:opacity-40">← Anterior</button>
            <span className="text-gray-600">Página {page} de {data.pages}</span>
            <button disabled={page === data.pages} onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 border rounded disabled:opacity-40">Siguiente →</button>
          </div>
        )}
      </div>
      {editando && (
        <EditorDocumentoModal
          documento={editando.doc}
          gestion={editando.fila}
          cargar={() => obtenerDocumentos(editando.fila.id)}
          guardar={(contenido) => guardarDocumentoGestion(editando.fila.id, editando.doc, contenido)}
          borrar={() => borrarDocumentoGestion(editando.fila.id, editando.doc)}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  )
}
