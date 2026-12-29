import { describe, it, expect } from 'vitest'
import { contenidoGenerado, letraItem, lineaItem, numeroEnLetras, tituloCarrera, type SolicitudDoc } from './documentoAltaCargos'

describe('numeroEnLetras', () => {
  it('como en el IF', () => {
    expect(numeroEnLetras(17)).toBe('Diecisiete')
    expect(numeroEnLetras(3)).toBe('Tres')
    expect(numeroEnLetras(21)).toBe('Veintiuno')
    expect(numeroEnLetras(45)).toBe('Cuarenta y cinco')
    expect(numeroEnLetras(100)).toBe('Cien')
    expect(numeroEnLetras(115)).toBe('Ciento quince')
    expect(numeroEnLetras(1250)).toBe('Mil doscientos cincuenta')
  })
})

const s = (id: string, hospital: string, cr: string, puesto: string, esp: string | null, cantidad: number): SolicitudDoc => ({
  id, estado: 'pendiente', cantidad, restante: cantidad, literalPuesto: puesto, especialidad: esp,
  hospital: { sigla: hospital.slice(0, 3).toUpperCase(), nombre: hospital }, escalafon: { codigo: cr, nombre: `Carrera ${cr}` },
})

describe('contenidoGenerado', () => {
  it('agrupa por efector y carrera con la cantidad de cada documento', () => {
    const sols = [
      s('a', 'Centro Regional de Hemoterapia', '85', 'técnico en hemoterapia', null, 17),
      s('b', 'Centro Regional de Hemoterapia', '37', 'especialista medico', 'HEMOTERAPIA', 3),
      s('c', 'Hospital Rivadavia', '87', 'enfermero', null, 10),
    ]
    const c = contenidoGenerado(sols, [{ solicitudId: 'a', cantidad: 17 }, { solicitudId: 'b', cantidad: 3 }, { solicitudId: 'c', cantidad: 5 }])
    expect(c.destinatario).toBe('DIRECCIÓN GENERAL DE ADMINISTRACIÓN Y DESARROLLO DE RECURSOS HUMANOS')
    expect(c.bloques.map((b) => b.titulo)).toEqual(['CENTRO REGIONAL DE HEMOTERAPIA', 'HOSPITAL RIVADAVIA'])
    expect(c.bloques[0]!.grupos).toEqual([
      { titulo: 'Especialidades Técnicas – Profesionales', items: ['Diecisiete (17) Técnico en hemoterapia'] },
      { titulo: 'Carrera de los Profesionales de la Salud – Ley 6.035', items: ['Tres (3) Especialista medico con especialidad en Hemoterapia'] },
    ])
    expect(c.bloques[1]!.grupos[0]!.items).toEqual(['Cinco (5) Enfermero'])
    expect(c.parrafos).toContain('(17 cargos)')
    expect(c.parrafos).toContain('Centro Regional de Hemoterapia y Hospital Rivadavia')
  })
})

describe('auxiliares', () => {
  it('títulos, líneas y letras', () => {
    expect(tituloCarrera({ codigo: '60', nombre: 'Carrera Gerencial' })).toBe('Carrera Gerencial')
    expect(lineaItem(1, 'KINESIOLOGO', 'kinesiologo')).toBe('Uno (1) Kinesiologo')
    expect([0, 1, 2].map(letraItem)).toEqual(['a)', 'b)', 'c)'])
  })
})
