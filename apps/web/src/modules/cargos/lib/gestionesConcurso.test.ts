import { describe, expect, it } from 'vitest'
import { getCasoCph, getCasoCeetps } from '@/shared/lib/exportConcursoDocs'
import {
  dimDocAConcursoCph,
  dimDocAConcursoCeetps,
  documentosDisponibles,
  type GestionDocumentosDto,
} from './gestionesConcurso'

function dto(over: Partial<GestionDocumentosDto> = {}): GestionDocumentosDto {
  return {
    concursoTipo: 'cph',
    motivoOrigen: 'alta_por_baja',
    efector: { sigla: 'HZ', nombre: 'Hospital Zonal' },
    codigoRegistro: '37',
    puesto: 'Médico',
    especialidad: 'Clínica',
    puestoSolicitado: null,
    especialidadSolicitada: null,
    persona: { cuil: '20111111112', apellidoNombre: 'Pérez Juan' },
    eeBaja: 'EX-2026-1',
    fechaBaja: '2026-01-10',
    tipoBaja: 'Renuncia',
    partidaPresupuestaria: '123',
    eeConcurso: null,
    fechaAutorizacion: '2026-02-01',
    cantidadCargos: 1,
    esSuplente: false,
    esJefatura: false,
    tieneAutorizacion: true,
    ...over,
  }
}

describe('dimDocAConcursoCph', () => {
  it('alta por baja da el caso estándar', () => {
    const g = { id: 'g1', tipo: 'alta_por_baja' as const }
    const c = getCasoCph(dimDocAConcursoCph(dto(), g))
    expect(c.caso).toBe('CPH_ESTANDAR')
    expect(c.validacion).toBeDefined()
  })

  it('cobertura de dotación da CPH_COBERTURA_POU', () => {
    const g = { id: 'g2', tipo: 'cobertura_dotacion' as const }
    expect(getCasoCph(dimDocAConcursoCph(dto(), g)).caso).toBe('CPH_COBERTURA_POU')
  })

  it('suplente de guardia da CPH_SUPLENTE sin validación', () => {
    const g = { id: 'g3', tipo: 'retencion_de_cargo' as const }
    const c = getCasoCph(dimDocAConcursoCph(dto({ esSuplente: true }), g))
    expect(c.caso).toBe('CPH_SUPLENTE')
    expect(c.validacion).toBeUndefined()
  })

  it('jefatura da CPH_JEFATURAS', () => {
    const g = { id: 'g4', tipo: 'alta_por_baja' as const }
    expect(getCasoCph(dimDocAConcursoCph(dto({ esJefatura: true }), g)).caso).toBe('CPH_JEFATURAS')
  })
})

describe('dimDocAConcursoCeetps', () => {
  it('enfermería arma un caso con autorización', () => {
    const g = { id: 'g5', tipo: 'alta_por_baja' as const }
    const c = getCasoCeetps(dimDocAConcursoCeetps(dto({ concursoTipo: 'ceetps', codigoRegistro: '87' }), g))
    expect(c.caso.startsWith('CEETPS_ENF')).toBe(true)
    expect(c.autorizacion).toBeDefined()
  })
})

describe('documentosDisponibles', () => {
  it('alta por baja: autorización disponible aunque no esté autorizada (no la necesita)', () => {
    expect(documentosDisponibles({ tipo: 'alta_por_baja', expediente: null, tieneAutorizacion: false })).toEqual({
      solicitud: false,
      gestion: true,
      autorizacion: true,
    })
  })

  it('con autorización habilita ambos documentos', () => {
    const d = documentosDisponibles({ tipo: 'cobertura_dotacion', expediente: null, tieneAutorizacion: true })
    expect(d.gestion && d.autorizacion).toBe(true)
  })

  it('ampliación sin expediente no tiene descarga', () => {
    expect(documentosDisponibles({ tipo: 'ampliacion', expediente: null, tieneAutorizacion: true })).toEqual({
      solicitud: false,
      gestion: false,
      autorizacion: false,
    })
  })

  it('ampliación con expediente descarga la solicitud', () => {
    expect(documentosDisponibles({ tipo: 'ampliacion', expediente: 'EX-1', tieneAutorizacion: true }).solicitud).toBe(true)
  })
})
