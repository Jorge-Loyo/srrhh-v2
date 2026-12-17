import { describe, expect, it } from 'vitest'
import { getCasoCph, getCasoCeetps, seccionGeneradaGestion, seccionGestion } from '@/shared/lib/exportConcursoDocs'
import {
  dimDocAConcursoCph,
  dimDocAConcursoCeetps,
  documentosDisponibles,
  type GestionDocumentosDto,
} from './gestionesConcurso'

function dto(over: Partial<GestionDocumentosDto> = {}): GestionDocumentosDto {
  return {
    concursoId: 'c1',
    concursoTipo: 'cph',
    motivoOrigen: 'alta_por_baja',
    codigoCargo: null,
    cargaHoraria: null,
    regimenEnfermeria: null,
    editados: { validacion: null, autorizacion: null },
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
describe('documentos de inicio: motivo, mayúsculas, carga horaria y edición', () => {
  const g = { id: 'g1', tipo: 'alta_por_baja' as const }
  it('la baja dice "registro de la baja de:"', () => {
    const s = seccionGeneradaGestion(dto({ motivoOrigen: 'baja' }), 'validacion', g)!
    expect(s.intro).toBe('La presente procesa el registro de la baja de:')
    expect(s.boxTitulo).toBe('BAJA')
  })
  it('la retención cambia el texto, el cuadro y las etiquetas', () => {
    const s = seccionGeneradaGestion(dto({ motivoOrigen: 'retencion' }), 'autorizacion', g)!
    expect(s.intro).toBe('La presente procesa el registro de la retención de cargo de:')
    expect(s.boxTitulo).toBe('RETENCIÓN DE CARGO')
    expect(s.campos.map(([l]) => l)).toContain('EE de Retención')
    expect(s.campos.map(([l]) => l)).toContain('Fecha de Retención')
    expect(s.cierre).toContain('la retención indicada')
  })
  it('la cobertura dice "registro de la cobertura de:" en CPH y CEETPS', () => {
    const cph = seccionGeneradaGestion(dto(), 'validacion', { id: 'g', tipo: 'cobertura_dotacion' })!
    expect(cph.intro).toBe('La presente procesa el registro de la cobertura de:')
    const ceetps = seccionGeneradaGestion(dto({ concursoTipo: 'ceetps', codigoRegistro: '85', motivoOrigen: 'cobertura' }), 'autorizacion', g)!
    expect(ceetps.intro).toBe('La presente procesa el registro de la cobertura de:')
    expect(ceetps.boxTitulo).toBe('COBERTURA')
  })
  it('los valores empiezan con mayúscula y el nombre va como nombre propio', () => {
    const s = seccionGeneradaGestion(dto({ puesto: 'medico de planta', persona: { cuil: '1', apellidoNombre: 'AIMAR, JORGE ALEJANDRO' } }), 'validacion', g)!
    const valor = (l: string) => s.campos.find(([x]) => x === l)?.[1]
    expect(valor('Puesto')).toBe('Medico de planta')
    expect(valor('Nombre y Apellido')).toBe('Aimar, Jorge Alejandro')
  })
  it('enfermería lleva la carga horaria ATP 18 / ATC 35', () => {
    const base = { concursoTipo: 'ceetps' as const, codigoRegistro: '87', eeConcurso: 'EX-1' }
    const atp = seccionGeneradaGestion(dto({ ...base, cargaHoraria: 18, regimenEnfermeria: 'ATP' }), 'autorizacion', g)!
    expect(atp.campos.find(([l]) => l === 'Carga Horaria')?.[1]).toBe('18 horas (Enfermero ATP)')
    expect(atp.camposVerde?.find(([l]) => l === 'Carga Horaria')?.[1]).toBe('18 horas (Enfermero ATP)')
    const atc = seccionGeneradaGestion(dto({ ...base, cargaHoraria: 35, regimenEnfermeria: 'ATC' }), 'validacion', g)!
    expect(atc.campos.find(([l]) => l === 'Carga Horaria')?.[1]).toBe('35 horas (Enfermero ATC)')
  })
  it('la versión editada guardada manda sobre la generada', () => {
    const contenido = { intro: 'Texto editado', boxTitulo: 'BAJA', campos: [['Puesto', 'Otro'] as [string, string]], cierre: 'Cierre' }
    const d = dto({ editados: { validacion: { contenido, updatedAt: '2026-12-10' }, autorizacion: null } })
    expect(seccionGestion(d, 'validacion', g)).toEqual(contenido)
    expect(seccionGestion(d, 'autorizacion', g)?.intro).toBe('La presente procesa el registro de la baja de:')
  })
})

import { pieDivision } from '@/shared/lib/exportConcursoDocs'
describe('pie de la división ENF 35 hs', () => {
  it('lista los dos expedientes de concurso para DGALH', () => {
    const pie = pieDivision({ expedientesDivision: [
      { codigoCargo: 'ENF-ATP-00789', eeConcurso: 'EX-2026-51494952- -GCABA-DGAYDRH' },
      { codigoCargo: 'ENF-ATP-00790', eeConcurso: 'EX-2026-51494244- -GCABA-DGAYDRH' },
    ] })
    expect(pie).toContain('DGALH')
    expect(pie).toContain('EX-2026-51494952- -GCABA-DGAYDRH (cargo ENF-ATP-00789) y EX-2026-51494244- -GCABA-DGAYDRH (cargo ENF-ATP-00790)')
  })
  it('sin división no agrega nada', () => {
    expect(pieDivision({ expedientesDivision: [] })).toBeNull()
    expect(pieDivision({})).toBeNull()
  })
})

describe('ENF 35 hs abierto en dos cargos de 18 hs', () => {
  const g = { id: 'g9', tipo: 'alta_por_baja' as const }
  const division = [
    { codigoCargo: 'ENF-ATP-00816', eeConcurso: 'EX-2026-56058402- -GCABA-DGAYDRH' },
    { codigoCargo: 'ENF-ATP-00817', eeConcurso: 'EX-2026-56062473- -GCABA-DGAYDRH' },
  ]
  const base = { concursoTipo: 'ceetps' as const, codigoRegistro: '87', expedientesDivision: division, eeConcurso: division[0]!.eeConcurso }

  it('la autorización lleva los dos expedientes, 2 cargos y 18 hs', () => {
    const caso = getCasoCeetps(dimDocAConcursoCeetps(dto(base), g))
    expect(caso.caso).toBe('CEETPS_ENF_APERTURA')
    const verde = caso.autorizacion!.camposVerde!
    expect(verde).toContainEqual(['Expediente(s) de Concurso', 'EX-2026-56058402- -GCABA-DGAYDRH / EX-2026-56062473- -GCABA-DGAYDRH'])
    expect(verde).toContainEqual(['Cantidad de Cargos', '2'])
    expect(verde).toContainEqual(['Carga Horaria', '18hs'])
    expect(caso.autorizacion!.cierre).not.toContain('[N° de informe]')
  })

  it('la baja conserva las 35 hs y el documento no repite la nota en el pie', () => {
    const sec = seccionGeneradaGestion(dto(base), 'autorizacion', g)!
    expect(sec.campos).toContainEqual(['Carga Horaria', '35 horas (Enfermero ATC)'])
    expect(sec.pie).toBeUndefined()
  })

  it('sin división sigue siendo el caso estándar con un solo expediente', () => {
    const caso = getCasoCeetps(dimDocAConcursoCeetps(dto({ concursoTipo: 'ceetps', codigoRegistro: '87', eeConcurso: 'EX-1' }), g))
    expect(caso.caso).toBe('CEETPS_ENF_ESTANDAR')
  })
})
