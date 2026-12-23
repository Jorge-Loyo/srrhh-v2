import { describe, expect, it } from 'vitest'
import { etapaPorDefecto, etapa1SoloLectura } from './etapa1Lectura'

const etapas = [
  { id: 'baja', numero: 1, estado: 'completada' },
  { id: 'autorizacion', numero: 2, estado: 'activa' },
  { id: 'inscripcion', numero: 3, estado: 'pendiente' },
]

describe('etapa1SoloLectura', () => {
  it('desde el módulo (desdeEtapa 2) la etapa 1 es solo lectura', () => {
    expect(etapa1SoloLectura(2, 'baja')).toBe(true)
  })
  it('desde Gestión de Cargos (desdeEtapa 1) la etapa 1 se edita como siempre', () => {
    expect(etapa1SoloLectura(1, 'baja')).toBe(false)
  })
  it('las demás etapas nunca son solo lectura por este motivo', () => {
    expect(etapa1SoloLectura(2, 'autorizacion')).toBe(false)
  })
})

describe('etapaPorDefecto', () => {
  it('en el módulo no abre en la etapa 1 aunque esté activa', () => {
    const e = [{ id: 'baja', numero: 1, estado: 'activa' }, ...etapas.slice(1)]
    expect(etapaPorDefecto(e, 2)).toBe('autorizacion')
  })
  it('abre la etapa activa a partir de desdeEtapa', () => {
    expect(etapaPorDefecto(etapas, 2)).toBe('autorizacion')
  })
  it('sin etapa activa, la primera a partir de desdeEtapa', () => {
    const e = etapas.map((x) => ({ ...x, estado: 'completada' }))
    expect(etapaPorDefecto(e, 2)).toBe('autorizacion')
  })
  it('desde Gestión de Cargos mantiene la etapa activa o la 1', () => {
    expect(etapaPorDefecto(etapas, 1)).toBe('autorizacion')
    expect(etapaPorDefecto([], 1)).toBe('baja')
  })
})
