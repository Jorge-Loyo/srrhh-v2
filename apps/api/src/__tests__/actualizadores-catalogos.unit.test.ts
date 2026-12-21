import { describe, expect, it } from 'vitest'
import { codigoRegistroDe, crearCatalogos } from '../modules/actualizadores/catalogos.js'

const tipos = [
  { id: 1, codigoRegistro: '85', nombre: 'tecnico en laboratorio' },
  { id: 2, codigoRegistro: '85', nombre: 'tecnico en radiologia' },
  { id: 3, codigoRegistro: '85', nombre: 'tecnico de la salud' },
  { id: 4, codigoRegistro: '85', nombre: 'tecnico en hemoterapia' },
  { id: 5, codigoRegistro: '87', nombre: 'enfermero profesional' },
]
const cat = crearCatalogos(tipos, [])

describe('resolverTipoCargoId (CEETPS)', () => {
  it('"Tec. en X" se resuelve a "tecnico en X"', () => {
    expect(cat.resolverTipoCargoId('85', 'Tec. en Laboratorio')).toBe(1)
    expect(cat.resolverTipoCargoId('85', 'Tec en Hemoterapia')).toBe(4)
  })
  it('"Técnico de la Salud" ya no cae en técnico en radiología: es su propio puesto', () => {
    expect(cat.resolverTipoCargoId('85', 'Tecnico de la Salud')).toBe(3)
  })
  it('un puesto que no existe no se inventa', () => {
    expect(cat.resolverTipoCargoId('85', 'Tec. en Algo Raro')).toBeNull()
  })
})

describe('codigoRegistroDe (CEETPS por hoja)', () => {
  it('técnicos 85, servicios 83, enfermería 87', () => {
    expect(codigoRegistroDe('ceetps', null, 'TECNICOS 2.0')).toBe('85')
    expect(codigoRegistroDe('ceetps', null, 'SERVICIOS 2.0')).toBe('83')
    expect(codigoRegistroDe('ceetps', null, 'ENFERMERIA 2.0')).toBe('87')
    expect(codigoRegistroDe('ceetps', null)).toBe('87')
  })
  it('CPH no cambia', () => {
    expect(codigoRegistroDe('cph', 'POF')).toBe('37')
  })
})
