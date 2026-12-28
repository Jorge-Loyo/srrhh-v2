import { describe, it, expect } from 'vitest'
import { claveFila, construirNormaNueva, resumirModificacion, type FilaNorma } from '../modules/pou-norma/pou-norma.calc.js'

const fila = (sigla: string, perfilPou: string, especialidadPou: string, d: number, s: number, orden: number, ordenHospital = 1): FilaNorma => ({
  sigla, grupo: 'HOSPITALES GENERALES DE AGUDOS', nombreHospital: `Hospital ${sigla}`, ordenHospital,
  perfil: 'Médico/a con Especialidad en', especialidad: especialidadPou.toUpperCase(), perfilPou, especialidadPou,
  dotacionDiaria: d, dotacionSemanal: s, orden,
})

const vigente = [
  fila('HBR', 'especialista en la guardia medico', 'pediatria', 2, 0, 1),
  fila('HBR', 'especialista en la guardia medico', 'cirugia general', 2, 1, 2),
  fila('HGAZ', 'profesional de la salud', 'kinesiologo/a', 1, 0, 1, 2),
]

describe('construirNormaNueva', () => {
  it('aplica la edición, agrega filas al final de su hospital y saca las que quedan en 0', () => {
    const nueva = construirNormaNueva(vigente, [
      { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'pediatria', perfil: 'x', especialidad: 'x', dotacionDiaria: 3, dotacionSemanal: 0 },
      { sigla: 'hbr', perfilPou: 'especialista en la guardia medico', especialidadPou: 'neonatologia', perfil: 'Médico/a con Especialidad en', especialidad: 'NEONATOLOGIA', dotacionDiaria: 1, dotacionSemanal: 0 },
      { sigla: 'HGAZ', perfilPou: 'profesional de la salud', especialidadPou: 'kinesiologo/a', perfil: 'x', especialidad: 'x', dotacionDiaria: 0, dotacionSemanal: 0 },
    ])
    expect(nueva.map((f) => `${f.sigla}:${f.especialidadPou}:${f.dotacionDiaria}/${f.dotacionSemanal}:${f.orden}`)).toEqual([
      'HBR:pediatria:3/0:1', 'HBR:cirugia general:2/1:2', 'HBR:neonatologia:1/0:3',
    ])
    expect(nueva[2]!.nombreHospital).toBe('Hospital HBR')
  })

  it('un hospital que no está en la norma necesita grupo y nombre', () => {
    expect(() => construirNormaNueva(vigente, [
      { sigla: 'HOI', perfilPou: 'profesional de la salud', especialidadPou: 'odontologia', perfil: 'Profesional', especialidad: 'ODONTOLOGIA', dotacionDiaria: 1, dotacionSemanal: 0 },
    ])).toThrow(/no está en la norma/)
  })
})

describe('resumirModificacion', () => {
  it('cuenta las acciones y calcula cómo queda cada fila tocada', () => {
    const nueva = construirNormaNueva(vigente, [
      { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'pediatria', perfil: 'x', especialidad: 'x', dotacionDiaria: 3, dotacionSemanal: 0 },
      { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'cirugia general', perfil: 'x', especialidad: 'x', dotacionDiaria: 2, dotacionSemanal: 0 },
    ])
    const ped = { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'pediatria' }
    const cir = { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'cirugia general' }
    const sistema = new Map([[claveFila(ped.sigla, ped.perfilPou, ped.especialidadPou), 14], [claveFila(cir.sigla, cir.perfilPou, cir.especialidadPou), 15]])
    const r = resumirModificacion(vigente, nueva, [
      { tipo: 'alta', destino: ped, cantidad: 6, cuentaEnTotal: true },
      { tipo: 'transferencia', codigoCargo: 'CPH-G-1', origen: cir, destino: ped, cantidad: 1, cuentaEnTotal: true },
      { tipo: 'baja', codigoCargo: 'CPH-G-2', origen: cir, cantidad: 1, cuentaEnTotal: false },
    ], sistema)
    expect(r).toMatchObject({ cargosCreados: 6, cargosNoVigentes: 1, transferencias: 1, pasajesPof: 0, filasModificadas: 2, filasNuevas: 0, filasEliminadas: 0 })
    const porEsp = Object.fromEntries(r.filas.map((f) => [f.especialidadPou, f]))
    expect(porEsp['pediatria']).toMatchObject({ cargosNormaAntes: 14, cargosNormaDespues: 21, sistemaAntes: 14, sistemaDespues: 21, diferencia: 0 })
    // la baja es de un retenido: no baja el total del sistema
    expect(porEsp['cirugia general']).toMatchObject({ cargosNormaAntes: 15, cargosNormaDespues: 14, sistemaAntes: 15, sistemaDespues: 14, diferencia: 0 })
  })
})
