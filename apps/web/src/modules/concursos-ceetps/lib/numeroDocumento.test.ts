import { describe, it, expect } from 'vitest'
import { armarNumeroDoc, parsearNumeroDoc, partesTrasEco } from './numeroDocumento'

describe('numeroDocumento', () => {
  it('arma DI, RESOL y RESFC con su formato', () => {
    expect(armarNumeroDoc({ tipo: 'DI', anio: '2026', numero: '152', organismo: 'hifjm' })).toBe('DI-2026-152-GCABA-HIFJM')
    expect(armarNumeroDoc({ tipo: 'RESOL', anio: '2026', numero: '2888', organismo: 'SSGRH' })).toBe('RESOL-2026-2888-GCABA-SSGRH')
    expect(armarNumeroDoc({ tipo: 'RESFC', anio: '2024', numero: '6281', organismo: 'X' })).toBe('RESFC-2024-6281-MHFGC')
  })

  it('no arma nada si falta o sobra un dato', () => {
    expect(armarNumeroDoc({ tipo: 'DI', anio: '26', numero: '1', organismo: 'HGAP' })).toBeNull()
    expect(armarNumeroDoc({ tipo: 'DI', anio: '2026', numero: '1234567', organismo: 'HGAP' })).toBeNull()
    expect(armarNumeroDoc({ tipo: 'DI', anio: '2026', numero: '12', organismo: '' })).toBeNull()
  })

  it('lee los números guardados y vuelve a armarlos igual', () => {
    for (const t of ['DI-2026-152-GCABA-HIFJM', 'RESOL-2026-2888-GCABA-SSGRH', 'RESFC-2024-6281-MHFGC']) {
      const p = parsearNumeroDoc(t)
      expect(p).not.toBeNull()
      expect(armarNumeroDoc(p!)).toBe(t)
    }
    expect(parsearNumeroDoc('DISP-123/MSGC/26')).toBeNull()
  })
})

describe('partesTrasEco (el valor que devuelve el padre)', () => {
  const ant = { tipo: 'RESFC' as const, anio: '2026', numero: '1', organismo: 'HGA' }
  it('RESFC no pisa el organismo elegido (MHFGC es fijo solo al armar)', () => {
    expect(partesTrasEco(ant, 'RESFC-2026-1-MHFGC', 'HGA').organismo).toBe('HGA')
  })
  it('vacío (incompleto o borrado) conserva lo que se está escribiendo', () => {
    expect(partesTrasEco({ ...ant, numero: '' }, '', 'HGA')).toEqual({ ...ant, numero: '' })
    expect(partesTrasEco({ ...ant, organismo: '' }, '', 'HGAP').organismo).toBe('HGAP')
  })
  it('un número DI guardado se lee con su organismo', () => {
    expect(partesTrasEco(ant, 'DI-2025-7-GCABA-HBR', 'HGA')).toEqual({ tipo: 'DI', anio: '2025', numero: '7', organismo: 'HBR' })
  })
})
