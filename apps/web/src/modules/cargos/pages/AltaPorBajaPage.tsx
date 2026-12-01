import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useDimIncidencias,
  COLOR_ESTADO_INCIDENCIA,
  LABEL_ESTADO_INCIDENCIA,
  type DimIncidencia,
} from '@/modules/dim-incidencias/hooks/useDimIncidencias'
import { useDimEfectores, useDimCarreras } from '@/modules/dotacion/hooks/useDimDotacion'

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
  const [estadoFiltro, setEstadoFiltro]       = useState('')
  const [modalOrigenAbierto, setModalOrigen]  = useState(false)
  // B-17: cargo de la baja desde la que se abrió "Gestión de Cargos" (se precarga en el wizard)
  const [codigoCargoBaja, setCodigoCargoBaja] = useState('')
  const [page, setPage]                       = useState(1)
  const navigate = useNavigate()

  function elegirOrigen(valor: string) {
    setModalOrigen(false)
    const pre = codigoCargoBaja && valor !== 'Retención de Cargo' ? `&codigoCargo=${encodeURIComponent(codigoCargoBaja)}` : ''
    navigate(`/cargos/baja/nueva?origen=${encodeURIComponent(valor)}${pre}`)
  }

  const { data, isLoading, isError } = useDimIncidencias({
    page,
    limit: 50,
    tipo: 'baja_gestionable',
    ...(estadoFiltro && { estado: estadoFiltro as DimIncidencia['estado'] }),
    ...(efector && { efector }),
    ...(codigoRegistro && { codigoRegistro }),
  })

  // Los filtros van al servidor: abarcan todas las bajas y no solo la página visible.
  const { data: efectores } = useDimEfectores()
  const { data: carreras }  = useDimCarreras()
  const filas = data?.rows ?? []
  const hayFiltros = !!(efector || codigoRegistro || estadoFiltro)

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-primary text-xl font-bold text-gray-900">Bajas históricas</h1>
          <button className="btn-outline" onClick={() => { setCodigoCargoBaja(''); setModalOrigen(true) }}>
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
            onChange={(e) => { setEstadoFiltro(e.target.value); setPage(1) }}
            className="h-10 px-3 border border-gray-300 rounded w-48 focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
          >
            <option value="">Todos los estados</option>
            <option value="pendiente">Pendiente</option>
            <option value="resuelta">Resuelta</option>
            <option value="descartada">Descartada</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando bajas...</p>}
        {isError   && <p className="p-6 text-sm text-danger">No se pudo cargar el listado.</p>}

        {!isLoading && !isError && filas.length === 0 && (
          <p className="p-6 text-sm text-gray-400 text-center">
            {hayFiltros ? 'Sin resultados para los filtros elegidos.' : 'No hay bajas gestionables registradas.'}
          </p>
        )}

        {!isLoading && !isError && filas.length > 0 && (
          <table className="w-full text-sm">
            <thead className="bg-navy text-white text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">Fecha</th>
                <th className="px-4 py-3 font-semibold">Código Cargo</th>
                <th className="px-4 py-3 font-semibold">Puesto</th>
                <th className="px-4 py-3 font-semibold">Hospital</th>
                <th className="px-4 py-3 font-semibold">Carrera</th>
                <th className="px-4 py-3 font-semibold">Especialidad</th>
                <th className="px-4 py-3 font-semibold">Concurso</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 font-semibold"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filas.map((inc) => (
                <tr key={inc.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {new Date(inc.sesion.fechaArchivo ?? inc.createdAt).toLocaleDateString('es-AR')}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-gray-800">
                    {inc.codigoCargo ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate" title={inc.literalPuesto}>
                    {inc.literalPuesto}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    <span className="font-mono text-xs">{inc.efector}</span>
                    {inc.efectorRel.nombre && (
                      <span className="ml-1 text-gray-400 text-xs">({inc.efectorRel.nombre})</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600 text-xs">{inc.codigoRegistro}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{inc.especialidad ?? '—'}</td>
                  <td className="px-4 py-3">
                    {inc.concurso
                      ? <span className="badge-info text-xs">{inc.concurso.tipo.toUpperCase()}</span>
                      : <span className="text-gray-300 text-xs">—</span>
                    }
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${COLOR_ESTADO_INCIDENCIA[inc.estado]}`}>
                      {LABEL_ESTADO_INCIDENCIA[inc.estado]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {inc.estado === 'pendiente' && inc.codigoCargo && (
                      <button
                        className="btn-outline text-xs whitespace-nowrap"
                        onClick={() => { setCodigoCargoBaja(inc.codigoCargo ?? ''); setModalOrigen(true) }}
                      >
                        Gestión de cargo
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {data && (
          <p className="px-4 py-2 text-xs text-gray-400 border-t">{data.total.toLocaleString('es-AR')} {data.total === 1 ? 'baja' : 'bajas'}</p>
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
