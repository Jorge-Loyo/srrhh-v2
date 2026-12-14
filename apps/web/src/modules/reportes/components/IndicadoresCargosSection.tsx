import { useMemo, useState } from 'react'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { ComboBuscable } from '@/shared/components/selectores/ComboBuscable'
import { etiquetaCarreraCR, ordenarCarrerasCR } from '@/shared/lib/carreraEtiqueta'
import { useCodigosRegistro, useHospitales } from '@/shared/hooks/useCatalogos'
import { useCargosIndicadores } from '../hooks/useReportes'
import { IndicadoresCargosTabla } from './IndicadoresCargosTabla'

// Sección colapsable "Indicadores de cargos": tres tablas (estado, vigente, ocupado por situación de revista)
// con la foto actual de dim_cargos. El total es "a gestionar" (en validación + vigente): los no vigentes no
// suman. Cuenta cargos, NO la dotación total. Solo lectura.
export function IndicadoresCargosSection() {
  const [abierto, setAbierto] = useState(false)
  const [carrera, setCarrera] = useState('') // id de código de registro
  const [hospital, setHospital] = useState('') // id de hospital

  const { data: codigos = [] } = useCodigosRegistro()
  const { data: hospitales = [] } = useHospitales()

  const { data, isLoading, isError, refetch } = useCargosIndicadores(
    { hospitalId: hospital || undefined, codigoRegistroId: carrera || undefined },
    abierto,
  )

  // value = id del código de registro; label = "{codigo} — {literal}" (22 y 37 separados).
  const carreraOpts = useMemo(
    () =>
      ordenarCarrerasCR(codigos).map((c) => ({
        value: c.id,
        label: etiquetaCarreraCR(c),
      })),
    [codigos],
  )
  const etiquetaHospital = (id: string) => {
    const h = hospitales.find((x) => x.id === id)
    return h ? `${h.sigla} — ${h.nombre}` : ''
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        className="w-full flex items-center justify-between gap-3 p-6 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary rounded-lg"
      >
        <h2 className="font-primary text-base font-bold text-gray-900">Indicadores de cargos</h2>
        <svg
          className={`h-5 w-5 flex-shrink-0 text-gray-400 transition-transform ${abierto ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      {abierto && (
        <div className="px-6 pb-6 space-y-4">
          <p className="text-xs text-gray-400">
            Cantidad de cargos gestionables a gestionar (en validación + vigentes) por carrera. Son los cargos sobre los que se generan bajas, concursos y nuevos cargos, no la dotación total.
            Los cargos no vigentes no se cuentan. Vista informativa (solo lectura).
          </p>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-72">
              <ComboBuscable
                modo="unico"
                label="Carrera"
                options={carreraOpts}
                selected={carrera ? [carrera] : []}
                onChange={(v) => setCarrera(v[0] ?? '')}
                placeholder="Todas las carreras"
              />
            </div>
            <div className="flex flex-col text-xs text-gray-600 gap-1 w-72">
              Hospital
              <SearchableSelect
                value={hospital}
                onChange={setHospital}
                options={hospitales.map((h) => `${h.sigla} — ${h.nombre}`)}
                placeholder="Todos los hospitales"
                displayToValue={(label) => hospitales.find((h) => `${h.sigla} — ${h.nombre}` === label)?.id ?? ''}
                valueToDisplay={etiquetaHospital}
              />
            </div>
            {(carrera || hospital) && (
              <button
                type="button"
                onClick={() => {
                  setCarrera('')
                  setHospital('')
                }}
                className="text-xs font-semibold text-secondary underline pb-2"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {isLoading && <div className="h-48 bg-gray-100 rounded animate-pulse" />}

          {isError && (
            <div role="alert" className="text-sm text-red-700 flex items-center gap-3">
              No se pudieron cargar los indicadores.
              <button type="button" onClick={() => refetch()} className="underline font-semibold">
                Reintentar
              </button>
            </div>
          )}

          {data && (
            <>
              <p className="text-xs text-gray-500" role="note">
                Foto de hoy. La comparación con el mes anterior no está disponible: las tablas nuevas no guardan el
                historial de estados.
              </p>
              {!data.conciliacion.ok && (
                <p role="alert" className="text-xs font-semibold text-red-700">
                  La suma de grupos no coincide con el total de cargos gestionables (a gestionar + no vigentes).
                  Avisar a Sistemas.
                </p>
              )}
              {data.tablas.map((t) => (
                <IndicadoresCargosTabla
                  key={t.id}
                  meta={t}
                  filas={data.filas}
                  total={data.total}
                  actual={data.actual}
                  anterior={data.anterior}
                  referenciaPersonas={data.referenciaPersonas}
                />
              ))}
              {data.filas.length === 0 && <p className="text-sm text-gray-500">Sin cargos para los filtros elegidos.</p>}
            </>
          )}
        </div>
      )}
    </div>
  )
}
