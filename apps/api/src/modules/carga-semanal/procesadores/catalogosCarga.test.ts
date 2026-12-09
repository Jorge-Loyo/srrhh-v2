import { describe, expect, it } from 'vitest'
import { carreraConocida, siglaConocida, type CatalogosCarga } from './catalogosCarga.js'

const cat: CatalogosCarga = { siglas: new Set(['HGACA', 'DGAYDRH']), carreras: new Set(['07', '37']) }

describe('catalogosCarga', () => {
  it('deja pasar solo siglas de dim_efectores', () => {
    expect(siglaConocida(cat, 'HGACA')).toBe('HGACA')
    expect(siglaConocida(cat, 'DGAHGACA')).toBeNull()
    expect(siglaConocida(cat, null)).toBeNull()
  })
  it('deja pasar solo carreras de dim_carreras', () => {
    expect(carreraConocida(cat, '07')).toBe('07')
    expect(carreraConocida(cat, '49')).toBeNull()
    expect(carreraConocida(cat, undefined)).toBeNull()
  })
})
