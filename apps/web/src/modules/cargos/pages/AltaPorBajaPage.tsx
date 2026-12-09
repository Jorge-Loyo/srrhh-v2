import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDimEfectores, useDimCarreras } from '@/modules/dotacion/hooks/useDimDotacion'
import { exportGestionDocumento } from '@/shared/lib/exportConcursoDocs'
import {
  useGestionesConcurso,
  obtenerDocumentos,
  descargarPdfSolicitud,
} from '../hooks/useGestionesConcurso'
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
  const [modalOrigenAbierto, setModalOrigen]  = useState(false)
  const [page, setPage]                       = useState(1)
  const [descargando, setDescargando]         = useState('')
  const [errorDescarga, setErrorDescarga]     = useState('')
  const navigate = useNavigate()

  function elegirOrigen(valor: string) {
    setModalOrigen(false)
    navigate(`/cargos/baja/nueva?origen=${encodeURIComponent(valor)}`)
  }

  const { data, isLoading, isError } = useGestionesConcurso({
    page,
    limit: 50,
    ...(estadoFiltro && { estado: estadoFiltro }),
    ...(efector && { efector }),
    ...(codigoRegistro && { codigoRegistro }),
  })

  // Los filtros van al servidor: abarcan todas las gestiones y no solo la página visible.
  const { data: efectores } = useDimEfectores()
  const { data: carreras }  = useDimCarreras()

  const filas = data?.rows ?? []
  const hayFiltros = !!(efector || codigoRegistro || estadoFiltro)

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

      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando documentos...</p>}
        {isError   && <p className="p-6 text-sm text-danger">No se pudo cargar el listado.</p>}
        {errorDescarga && <p className="px-4 py-2 text-sm text-danger">{errorDescarga}</p>}
        {!isLoading && !isError && filas.length === 0 && (
          <p className="p-6 text-sm text-gray-400 text-center">
            {hayFiltros ? 'Sin resultados para los filtros elegidos.' : 'Todavía no hay documentos gestionados desde el sistema.'}
          </p>
        )}
        {!isLoading && !isError && filas.length > 0 && (
          <table className="w-full text-sm">
            <thead className="bg-navy text-white text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">Fecha</th>
                <th className="px-4 py-3 font-semibold">Tipo</th>
                <th className="px-4 py-3 font-semibold">Documento de origen</th>
                <th className="px-4 py-3 font-semibold">Código de cargo</th>
                <th className="px-4 py-3 font-semibold">Puesto</th>
                <th className="px-4 py-3 font-semibold">Efector</th>
                <th className="px-4 py-3 font-semibold">Carrera</th>
                <th className="px-4 py-3 font-semibold">Especialidad</th>
                <th className="px-4 py-3 font-semibold text-center" title="La baja ya figura en la carga de Bajas SIAL">Baja SIAL</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 font-semibold">Documentos</th>
                <th className="px-4 py-3 font-semibold">Concurso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filas.map((fila) => {
                const disp = documentosDisponibles(fila)
                return (
                  <tr key={fila.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {new Date(fila.createdAt).toLocaleDateString('es-AR')}
                    </td>
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{LABEL_TIPO_GESTION[fila.tipo]}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs max-w-xs truncate" title={fila.documentoOrigen ?? ''}>
                      {fila.documentoOrigen ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-gray-800">
                      {fila.codigoCargo ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate" title={fila.puesto ?? ''}>
                      {fila.puesto ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      <span className="font-mono text-xs">{fila.efector.sigla}</span>
                      {fila.efector.nombre && (
                        <span className="ml-1 text-gray-400 text-xs">({fila.efector.nombre})</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600 text-xs">{fila.carrera?.litCodReg ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{fila.especialidad ?? '—'}</td>
                    <td className="px-4 py-3 text-center">
                      {fila.enBajaSial === true && (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-green-700 font-bold" title="La baja ya figura en Bajas SIAL" aria-label="En Bajas SIAL">✓</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700 text-xs whitespace-nowrap">{LABEL_ESTADO_GESTION[fila.estado]}</td>
                    <td className="px-4 py-3">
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
                        // Los dos PDF del inicio del concurso, agrupados: Validación y Autorización.
                        <div className="inline-flex overflow-hidden rounded-lg border border-gray-300 bg-white text-xs shadow-sm" role="group" aria-label="Descargar PDF">
                          <span className="flex items-center bg-gray-50 px-2 font-semibold text-gray-500 border-r border-gray-300">PDF</span>
                          <button
                            className="px-2.5 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 whitespace-nowrap"
                            disabled={!disp.gestion || descargando === `${fila.id}:validacion`}
                            onClick={() => descargar(fila, 'validacion')}
                          >
                            {descargando === `${fila.id}:validacion` ? 'Generando…' : 'Validación'}
                          </button>
                          <button
                            className="px-2.5 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 border-l border-gray-300 whitespace-nowrap"
                            disabled={!disp.autorizacion || descargando === `${fila.id}:autorizacion`}
                            title={disp.autorizacion ? undefined : 'No disponible para este tipo de documento'}
                            onClick={() => descargar(fila, 'autorizacion')}
                          >
                            {descargando === `${fila.id}:autorizacion` ? 'Generando…' : 'Autorización'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {fila.concurso && (
                        <Link
                          to={`/concursos/${fila.concurso.tipo}/${fila.concurso.id}/wizard`}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-gray-900 shadow-sm hover:bg-primary-dark whitespace-nowrap"
                        >
                          Ir al concurso →
                        </Link>
                      )}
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
    </div>
  )
}
