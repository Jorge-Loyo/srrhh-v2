import { describe, it, expect } from 'vitest'
import { tipoOrigenConcurso, motivosDeTipo } from './origenConcurso'

describe('tipoOrigenConcurso', () => {
  it.each([
    ['baja', 'alta_por_baja'],
    ['alta_por_baja', 'alta_por_baja'],
    ['baja_gestionable', 'alta_por_baja'],
    ['ampliacion', 'ampliacion'],
    ['nuevo_cargo', 'ampliacion'],
    ['puesto_nuevo_gestionable', 'ampliacion'],
    ['retencion', 'retencion'],
    ['retencion_de_cargo', 'retencion'],
    ['cobertura_dotacion', 'cobertura'],
  ])('%s → %s', (motivo, tipo) => {
    expect(tipoOrigenConcurso(motivo)).toBe(tipo)
  })
  it('motivo desconocido o vacío → null', () => {
    expect(tipoOrigenConcurso('otro')).toBeNull()
    expect(tipoOrigenConcurso(null)).toBeNull()
    expect(tipoOrigenConcurso('')).toBeNull()
  })
  it('motivosDeTipo devuelve los dos vocabularios', () => {
    expect(motivosDeTipo('alta_por_baja')).toEqual(['baja', 'alta_por_baja', 'baja_gestionable'])
    expect(motivosDeTipo('cobertura')).toEqual(['cobertura_dotacion'])
  })
})
