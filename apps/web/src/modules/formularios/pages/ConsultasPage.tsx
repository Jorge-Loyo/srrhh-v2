import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/shared/lib/api-client'
import { supervisionConcursos2026 as def } from '../definiciones/supervisionConcursos2026'

interface Respuesta {
  id: string
  nombre: string
  fechaRespuesta: string
  respuestas: Record<string, string>
  archivoNombre: string | null
  createdAt: string
}

async function descargarArchivo(id: string, nombre: string) {
  const res = await apiClient.get(`/api/v1/formularios/respuestas/${id}/archivo`, { responseType: 'blob' })
  const url = URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  URL.revokeObjectURL(url)
}

/** Importación → Consultas: link del formulario para Supervisión de Concursos y sus respuestas. */
export function ConsultasPage() {
  const [copiado, setCopiado] = useState(false)
  const link = useQuery({
    queryKey: ['formularios', def.slug, 'link'],
    queryFn: async () => (await apiClient.get(`/api/v1/formularios/${def.slug}/link`)).data.data as { token: string; activo: boolean },
  })
  const respuestas = useQuery({
    queryKey: ['formularios', def.slug, 'respuestas'],
    queryFn: async () => (await apiClient.get(`/api/v1/formularios/${def.slug}/respuestas`)).data.data as Respuesta[],
  })
  const url = link.data ? `${window.location.origin}/f/${def.slug}?t=${link.data.token}` : ''

  async function copiar() {
    await navigator.clipboard.writeText(url)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 p-5 space-y-3">
        <h2 className="font-primary text-lg font-bold text-gray-900">{def.titulo}</h2>
        <p className="text-sm text-gray-600">
          Cualquiera que tenga este link puede responder sin iniciar sesión. Pasalo solo al equipo de Supervisión de Concursos.
        </p>
        {link.isLoading && <p className="text-sm text-gray-500">Cargando link…</p>}
        {link.isError && <p className="text-sm text-danger">No se pudo obtener el link.</p>}
        {link.data && (
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly value={url} className="flex-1 min-w-[280px] h-9 px-3 border border-gray-300 rounded text-xs font-mono bg-gray-50" />
            <button type="button" onClick={copiar} className="h-9 px-4 bg-secondary text-white text-sm font-semibold rounded hover:opacity-90">
              {copiado ? 'Copiado' : 'Copiar link'}
            </button>
            <a href={url} target="_blank" rel="noreferrer" className="h-9 px-4 inline-flex items-center border border-gray-300 text-sm rounded hover:bg-gray-50">Abrir</a>
            {!link.data.activo && <span className="text-xs text-danger">El formulario está cerrado.</span>}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="font-primary font-bold text-gray-800">Respuestas ({respuestas.data?.length ?? 0})</h3>
        {respuestas.isLoading && <p className="text-sm text-gray-500">Cargando…</p>}
        {respuestas.data?.length === 0 && <p className="text-sm text-gray-500">Todavía no hay respuestas.</p>}
        {respuestas.data?.map((r) => (
          <details key={r.id} className="bg-white rounded-lg border border-gray-200" open={respuestas.data?.[0]?.id === r.id}>
            <summary className="px-5 py-3 cursor-pointer text-sm">
              <span className="font-semibold text-gray-900">{r.nombre}</span>
              <span className="text-gray-500"> · respondió el {r.fechaRespuesta.split('-').reverse().join('/')} · enviado {new Date(r.createdAt).toLocaleString('es-AR')}</span>
            </summary>
            <div className="px-5 pb-5 space-y-5">
              {def.secciones.map((s) => (
                <div key={s.titulo} className="space-y-2">
                  <h4 className="text-sm font-bold text-gray-800 border-b border-gray-100 pb-1">{s.titulo}</h4>
                  {s.preguntas.map((p) => (
                    <div key={p.id} className="text-sm">
                      <p className="text-gray-600">{p.texto}</p>
                      <p className={`whitespace-pre-line ${r.respuestas[p.id] ? 'text-gray-900 font-medium' : 'text-gray-400 italic'}`}>
                        {r.respuestas[p.id] || 'Sin respuesta'}
                      </p>
                    </div>
                  ))}
                  {s.archivo && r.archivoNombre && (
                    <button type="button" onClick={() => descargarArchivo(r.id, r.archivoNombre!)} className="text-sm text-secondary underline">
                      Descargar adjunto: {r.archivoNombre}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  )
}
