import { useEffect, useState } from 'react'
import { ORGANISMO_RESFC, TIPOS_DOC, armarNumeroDoc, parsearNumeroDoc, partesTrasEco, type PartesDoc, type TipoDoc } from '../lib/numeroDocumento'

const NOMBRE: Record<TipoDoc, string> = { DI: 'DI (disposición)', RESOL: 'RESOL (resolución)', RESFC: 'RESFC (convalidación)' }

// Número de disposición / resolución armado por partes (ver lib/numeroDocumento.ts). `onChange` recibe el texto
// completo, o '' si queda incompleto o borrado (así se puede vaciar y los modales no mandan un valor viejo).
// `onBlur` avisa solo cuando el foco sale del componente, no al pasar de una parte a otra. Con `dataKey` deja
// un input oculto para los formularios del wizard que juntan los campos por data-key.
export function NumeroDocumentoInput({
  value, onChange, onBlur, organismoPorDefecto, tipoPorDefecto = 'DI', disabled, dataKey,
}: {
  value: string
  onChange?: (valor: string) => void
  onBlur?: () => void
  organismoPorDefecto: string
  tipoPorDefecto?: TipoDoc
  disabled?: boolean
  dataKey?: string
}) {
  const inicial = (): PartesDoc =>
    parsearNumeroDoc(value) ?? { tipo: tipoPorDefecto, anio: String(new Date().getFullYear()), numero: '', organismo: organismoPorDefecto }
  const [partes, setPartes] = useState<PartesDoc>(inicial)
  const [armado, setArmado] = useState(value)

  // Si el valor cambia desde afuera (recarga del servidor), se vuelve a leer.
  useEffect(() => {
    setArmado(value)
    // Un valor viejo con otro formato no se toca hasta que se cargue uno nuevo.
    if (!value || parsearNumeroDoc(value)) setPartes((ant) => partesTrasEco(ant, value, organismoPorDefecto))
  }, [value, organismoPorDefecto])

  function cambiar(cambio: Partial<PartesDoc>) {
    const nuevas = { ...partes, ...cambio }
    setPartes(nuevas)
    const texto = armarNumeroDoc(nuevas) ?? ''
    // Un valor con el formato anterior se conserva hasta que se arme uno nuevo completo.
    const armadoEsViejo = !!armado && !parsearNumeroDoc(armado)
    if (texto !== armado && (texto || !armadoEsViejo)) {
      setArmado(texto)
      onChange?.(texto)
    }
  }

  const completo = armarNumeroDoc(partes)
  const viejo = value && !parsearNumeroDoc(value) ? value : null
  const soloDigitos = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max)

  return (
    <div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onBlur?.() }} className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <select className="input h-10" aria-label="Tipo de documento" value={partes.tipo} disabled={disabled}
          onChange={(e) => cambiar({ tipo: e.target.value as TipoDoc })}>
          {TIPOS_DOC.map((t) => <option key={t} value={t}>{NOMBRE[t]}</option>)}
        </select>
        <input className="input h-10 w-[4.5rem]" aria-label="Año" inputMode="numeric" placeholder="AAAA" value={partes.anio}
          disabled={disabled} onChange={(e) => cambiar({ anio: soloDigitos(e.target.value, 4) })} />
        <input className="input h-10 w-[6.5rem]" aria-label="Número" inputMode="numeric" placeholder="Número" value={partes.numero}
          disabled={disabled} onChange={(e) => cambiar({ numero: soloDigitos(e.target.value, 6) })} />
        {partes.tipo === 'RESFC' ? (
          <span className="px-2 text-sm text-gray-600">{ORGANISMO_RESFC}</span>
        ) : (
          <>
          <span className="px-1 text-sm text-gray-600">GCABA</span>
          <input className="input h-10 w-[7rem] uppercase" aria-label="Organismo" placeholder="Organismo" value={partes.organismo}
            disabled={disabled} onChange={(e) => cambiar({ organismo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
          </>
        )}
      </div>
      <p className="text-xs text-gray-500">
        {completo ? completo : 'Completá año, número y organismo.'}
        {viejo && <> · Valor cargado con el formato anterior: <span className="font-medium">{viejo}</span></>}
      </p>
      {dataKey && <input type="hidden" data-key={dataKey} value={armado} disabled={disabled} />}
    </div>
  )
}
