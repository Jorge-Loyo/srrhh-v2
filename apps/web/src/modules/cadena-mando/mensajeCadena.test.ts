import { describe, it, expect } from 'vitest'
import { mensajeCadena } from './mensajeCadena'

describe('mensajeCadena', () => {
  it('con 404 dice el motivo que manda la API', () => {
    const e = { response: { status: 404, data: { error: { message: 'No se encontró nodo de organigrama para repartición: 40221306' } } } }
    expect(mensajeCadena(e)).toBe('No se encontró nodo de organigrama para repartición: 40221306')
  })
  it('con cualquier otra falla usa el mensaje genérico', () => {
    expect(mensajeCadena({ response: { status: 500, data: { error: { message: 'boom' } } } })).toBe('No se pudo cargar la cadena de mando.')
    expect(mensajeCadena(new Error('red'))).toBe('No se pudo cargar la cadena de mando.')
  })
})
