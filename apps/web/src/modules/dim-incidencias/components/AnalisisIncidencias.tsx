import { useState, type ReactNode } from 'react'
import {
  useDesaparicionSinBaja,
  useCamposCambiados,
  useBloqueados,
  LABEL_CAMPO_PADRON,
  type FiltrosAnalisis,
  type PaginaAnalisis,
  type SesionesComparadas,
  type CambioCampo,
} from '../hooks/useDimIncidencias'

function fecha(d: string | null | undefined) {
  if (!d) return '—'
  // Las fechas "YYYY-MM-DD" se interpretan en UTC y se verían un día antes: se formatean sin pasar por Date.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(d).toLocaleDateString('es-AR')
}

function esPar(s: PaginaAnalisis<unknown>['sesiones']): s is SesionesComparadas {
  return !!s && !Array.isArray(s) && 'actual' in s
}

/** Valor anterior (tachado, rojo) → valor nuevo (verde): la diferencia salta a la vista. */
export function DiffCampo({ cambio }: { cambio: CambioCampo }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-36 shrink-0 text-gray-500">{LABEL_CAMPO_PADRON[cambio.campo]}</span>
      <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 line-through">{cambio.anterior ?? '—'}</span>
      <span className="text-gray-400">→</span>
      <span className="px-1.5 py-0.5 rounded bg-green-50 text-green-700 font-medium">{cambio.nuevo ?? '—'}</span>
    </div>
  )
}

function Estado({ cargando, error, vacio, mensajeVacio }: { cargando: boolean; error: boolean; vacio: boolean; mensajeVacio: string }) {
  if (cargando) return <p className="p-4 text-sm text-gray-400">Cargando...</p>
  if (error) return <p className="p-4 text-sm text-red-600">No se pudo cargar el listado. Probá de nuevo en unos minutos.</p>
  if (vacio) return <p className="p-4 text-sm text-gray-400">{mensajeVacio}</p>
  return null
}

function Paginacion({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between px-4 py-2 border-t bg-gray-50 text-xs text-gray-500 shrink-0">
      <span>{total.toLocaleString('es-AR')} resultados</span>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <button disabled={page === 1} onClick={() => onPage(page - 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">←</button>
          <span>{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="px-2 py-1 border rounded disabled:opacity-40 hover:bg-white">→</button>
        </div>
      )}
    </div>
  )
}

function Comparacion({ sesiones }: { sesiones: PaginaAnalisis<unknown>['sesiones'] }) {
  if (!esPar(sesiones)) return null
  return (
    <p className="px-4 py-2 text-xs text-gray-500 bg-blue-50 border-b border-blue-100">
      Comparando la carga del <strong>{fecha(sesiones.actual.fechaArchivo ?? sesiones.actual.finalizadoAt)}</strong> contra
      la anterior del <strong>{fecha(sesiones.anterior.fechaArchivo ?? sesiones.anterior.finalizadoAt)}</strong>.
    </p>
  )
}

const MENSAJE_SIN_COMPARACION = 'Hacen falta al menos dos cargas completadas para comparar el padrón.'

function Tabla({ cabeceras, children }: { cabeceras: string[]; children: ReactNode }) {
  return (
    <table className="min-w-full text-sm divide-y divide-gray-100">
      <thead className="bg-gray-50 sticky top-0">
        <tr>{cabeceras.map((h) => <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-gray-600">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-gray-50">{children}</tbody>
    </table>
  )
}

interface PropsTab {
  filtros: FiltrosAnalisis
  onPage: (p: number) => void
}

export function TabDesaparicion({ filtros, onPage }: PropsTab) {
  const q = useDesaparicionSinBaja(filtros)
  const sinPar = !!q.data && !esPar(q.data.sesiones)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos que estaban en la carga anterior y ya no aparecen, pero no tienen baja registrada en SIAL.</p>
      <Comparacion sesiones={q.data?.sesiones} />
      <div className="flex-1 overflow-auto">
        <Estado
          cargando={q.isLoading}
          error={q.isError}
          vacio={!!q.data && !q.data.rows.length}
          mensajeVacio={sinPar ? MENSAJE_SIN_COMPARACION : 'No hay puestos que hayan desaparecido sin baja.'}
        />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Persona', 'CUIL', 'Puesto', 'Carrera', 'Efector']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.apellidoNombre ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-xs text-gray-500">{r.cuil ?? '—'}</td>
                <td className="px-3 py-2">{r.puesto?.literalPuesto ?? '—'}{r.puesto?.especialidad && <span className="text-gray-400"> · {r.puesto.especialidad}</span>}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.codigoRegistro ? `CR ${r.codigoRegistro}` : '—'}{r.litCodReg && <span className="text-gray-400"> · {r.litCodReg}</span>}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.puesto?.hospitalSigla ?? '—'}</td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}

export function TabCamposCambiados({ filtros, onPage }: PropsTab) {
  const q = useCamposCambiados(filtros)
  const sinPar = !!q.data && !esPar(q.data.sesiones)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos presentes en las dos últimas cargas donde cambió la situación de revista, la carrera o la repartición.</p>
      <Comparacion sesiones={q.data?.sesiones} />
      <div className="flex-1 overflow-auto">
        <Estado
          cargando={q.isLoading}
          error={q.isError}
          vacio={!!q.data && !q.data.rows.length}
          mensajeVacio={sinPar ? MENSAJE_SIN_COMPARACION : 'No hubo cambios de campos entre las dos últimas cargas.'}
        />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Puesto', 'Efector', 'Cambios']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} className="hover:bg-gray-50 align-top">
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.puesto?.literalPuesto ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.puesto?.hospitalSigla ?? '—'}</td>
                <td className="px-3 py-2 space-y-1">{r.cambios.map((c) => <DiffCampo key={c.campo} cambio={c} />)}</td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}

function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button
      type="button"
      className="text-xs text-blue-600 hover:underline whitespace-nowrap"
      onClick={() => {
        void navigator.clipboard?.writeText(texto).then(() => {
          setCopiado(true)
          setTimeout(() => setCopiado(false), 1500)
        })
      }}
    >
      {copiado ? 'Copiado' : 'Copiar id'}
    </button>
  )
}

export function TabBloqueados({ filtros, onPage }: PropsTab) {
  const q = useBloqueados(filtros)
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <p className="px-4 py-2 text-xs text-gray-500 border-b">Puestos activos con bloqueo vigente.</p>
      <div className="flex-1 overflow-auto">
        <Estado cargando={q.isLoading} error={q.isError} vacio={!!q.data && !q.data.rows.length} mensajeVacio="No hay puestos bloqueados con estos filtros." />
        {!!q.data?.rows.length && (
          <Tabla cabeceras={['id_sial_rol', 'Puesto', 'Carrera', 'Efector', 'Bloqueado desde', 'Motivo', '']}>
            {q.data.rows.map((r) => (
              <tr key={r.idSialRol} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-mono text-xs">{r.idSialRol}</td>
                <td className="px-3 py-2">{r.literalPuesto ?? '—'}{r.especialidad && <span className="text-gray-400"> · {r.especialidad}</span>}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.codigoRegistro ? `CR ${r.codigoRegistro}` : '—'}{r.carrera?.litCodReg && <span className="text-gray-400"> · {r.carrera.litCodReg}</span>}</td>
                <td className="px-3 py-2 text-xs"><span className="font-mono">{r.hospitalSigla ?? '—'}</span>{r.efector?.nombre && <span className="text-gray-400"> · {r.efector.nombre}</span>}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{fecha(r.bloqDesde)}</td>
                <td className="px-3 py-2 text-xs text-gray-700">{r.blMotivo ?? <span className="text-gray-400">Sin motivo registrado</span>}</td>
                <td className="px-3 py-2 text-right"><BotonCopiar texto={r.idSialRol} /></td>
              </tr>
            ))}
          </Tabla>
        )}
      </div>
      {q.data && <Paginacion page={q.data.page} pages={q.data.pages} total={q.data.total} onPage={onPage} />}
    </div>
  )
}
