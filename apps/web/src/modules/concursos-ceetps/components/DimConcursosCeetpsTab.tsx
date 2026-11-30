import { useState } from 'react'
import { useDimConcursos } from '@/modules/dim-incidencias/hooks/useDimIncidencias'

const COLOR_ESTADO: Record<string, string> = {
  no_iniciado: 'bg-gray-100 text-gray-600',
  activo:      'bg-blue-100 text-blue-700',
  finalizado:  'bg-green-100 text-green-700',
  suspendido:  'bg-red-100 text-red-700',
}

const PAGE_SIZE = 50

export function DimConcursosCeetpsTab() {
  const [page, setPage]     = useState(1)
  const [estado, setEstado] = useState('')
  const [efector, setEfector] = useState('')
  const [cr, setCr]         = useState('')

  const { data, isLoading } = useDimConcursos({
    page,
    limit: PAGE_SIZE,
    tipo: 'ceetps',
    estado: estado || undefined,
    efector: efector || undefined,
    codigoRegistro: cr || undefined,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <select value={estado} onChange={(e) => { setEstado(e.target.value); setPage(1) }}
          className="border rounded px-3 py-1.5 text-sm">
          <option value="">Todos los estados</option>
          <option value="no_iniciado">No iniciado</option>
          <option value="activo">Activo</option>
          <option value="finalizado">Finalizado</option>
        </select>
        <input placeholder="Efector" value={efector}
          onChange={(e) => { setEfector(e.target.value.toUpperCase()); setPage(1) }}
          className="border rounded px-3 py-1.5 text-sm w-32" />
        <input placeholder="CR" value={cr}
          onChange={(e) => { setCr(e.target.value); setPage(1) }}
          className="border rounded px-3 py-1.5 text-sm w-24" />
        {data && <span className="text-sm text-gray-500 self-center">{data.total} concursos CEETPS</span>}
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500">Cargando...</p>
      ) : !data?.rows.length ? (
        <p className="text-sm text-gray-500">Sin resultados.</p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table className="min-w-full text-sm divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Estado', 'Efector', 'CR', 'Carrera', 'Puesto', 'Expediente', 'IF Autorización', 'Sub-estado', 'Creado'].map((h) => (
                  <th key={h} className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {data.rows.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${COLOR_ESTADO[c.estado] ?? 'bg-gray-100 text-gray-600'}`}>
                      {c.estado.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{c.efector}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{c.codigoRegistro}</td>
                  <td className="px-3 py-2 text-xs text-gray-500">{c.carreraRel?.litCodReg ?? '—'}</td>
                  <td className="px-3 py-2 max-w-xs truncate text-xs" title={c.literalPuesto}>{c.literalPuesto}</td>
                  <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{c.ceetps?.expedienteConcurso ?? '—'}</td>
                  <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{c.ceetps?.ifAutorizacion ?? '—'}</td>
                  <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{c.ceetps?.subEstado ?? '—'}</td>
                  <td className="px-3 py-2 text-xs text-gray-400 whitespace-nowrap">
                    {new Date(c.createdAt).toLocaleDateString('es-AR')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1 border rounded disabled:opacity-40">← Anterior</button>
          <span className="text-gray-600">Página {page} de {data.pages}</span>
          <button disabled={page === data.pages} onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1 border rounded disabled:opacity-40">Siguiente →</button>
        </div>
      )}
    </div>
  )
}
