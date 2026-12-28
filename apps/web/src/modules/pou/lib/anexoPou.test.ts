import { describe, it, expect } from 'vitest'
import { armarAnexo, nombreArchivoAnexo, type FilaAnexo } from './anexoPou'

const f = (sigla: string, grupo: string, ordenHospital: number, especialidad: string, d: number, s: number, orden: number): FilaAnexo => ({
  sigla, grupo, nombreHospital: `Hospital ${sigla}`, ordenHospital, perfil: 'Profesional', especialidad, dotacionDiaria: d, dotacionSemanal: s, orden,
})

describe('armarAnexo', () => {
  it('agrupa como el IF: grupo, sección diaria o diaria y semanal, hospital en orden', () => {
    const r = armarAnexo([
      f('HOI', 'HOSPITALES MONOVALENTES', 30, 'ODONTOLOGIA', 2, 0, 1),
      f('HBR', 'HOSPITALES GENERALES DE AGUDOS', 10, 'PEDIATRIA', 2, 1, 2),
      f('HBR', 'HOSPITALES GENERALES DE AGUDOS', 10, 'BIOQUIMICO/A', 1, 0, 1),
      f('HGATA', 'HOSPITALES GENERALES DE AGUDOS', 1, 'KINESIOLOGO/A', 3, 0, 1),
      f('HGATA', 'HOSPITALES GENERALES DE AGUDOS', 1, 'SIN DOTACION', 0, 0, 2),
    ])
    expect(r.map((g) => g.grupo)).toEqual(['HOSPITALES GENERALES DE AGUDOS', 'HOSPITALES MONOVALENTES'])
    expect(r[0]!.secciones.map((s) => `${s.titulo}:${s.hospitales.map((h) => h.sigla).join(',')}`)).toEqual([
      'DOTACIONES DIARIAS:HGATA', 'DOTACIONES DIARIAS Y SEMANALES:HBR',
    ])
    const hbr = r[0]!.secciones[1]!.hospitales[0]!
    expect(hbr.filas.map((x) => x.especialidad)).toEqual(['BIOQUIMICO/A', 'PEDIATRIA'])
    expect([hbr.totalDiaria, hbr.totalSemanal]).toEqual([3, 1])
    // las filas en 0/0 no van al anexo
    expect(r[0]!.secciones[0]!.hospitales[0]!.filas).toHaveLength(1)
  })
})

describe('nombreArchivoAnexo', () => {
  it('usa el IF, o la resolución, o el número de versión', () => {
    expect(nombreArchivoAnexo({ numero: 1, anexoIf: 'IF-2026-35805870-GCABA-DGAYDRH', resolucion: null }, 'pdf')).toBe('Anexo_I_POU_IF-2026-35805870-GCABA-DGAYDRH.pdf')
    expect(nombreArchivoAnexo({ numero: 2, anexoIf: null, resolucion: null }, 'xlsx')).toBe('Anexo_I_POU_version_2.xlsx')
  })
})
