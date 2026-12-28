import { describe, it, expect } from 'vitest'
import { calcularFila, claveFila, clavePouDePerfil, cuerpoModificacion, hayCambios, SISTEMA_VACIO, type Edicion, type FilaNormaVigente } from './editorNorma'

const fila = (esp: string, d: number, s: number, sistema: Partial<FilaNormaVigente['sistema']> = {}): FilaNormaVigente => ({
  clave: claveFila('HBR', 'especialista en la guardia medico', esp), sigla: 'HBR', grupo: 'HOSPITALES GENERALES DE AGUDOS',
  nombreHospital: 'Hospital General de Agudos "Bernardino RIVADAVIA"', ordenHospital: 1,
  perfil: 'Médico/a con Especialidad en', especialidad: esp.toUpperCase(), perfilPou: 'especialista en la guardia medico', especialidadPou: esp,
  dotacionDiaria: d, dotacionSemanal: s, orden: 1, sistema: { ...SISTEMA_VACIO, ...sistema }, semanal: { diaria: d, semanal: s },
})

const ped = fila('pediatria', 2, 0, { total: 15, ocupado: 15, retenido: 1 })
const cir = fila('cirugia general', 2, 0, { total: 14, ocupado: 11, vacante: 2, concurso: 1, retenido: 3 })

describe('calcularFila', () => {
  it('sin edición queda igual', () => {
    const c = calcularFila(ped, { dotacion: {}, filasNuevas: [], acciones: [] })
    expect(c).toMatchObject({ editada: false, cargosNormaDespues: 14, activos: 15, vacantes: 0, retenidos: 1, diferencia: -1 })
  })

  it('aplica dotación, altas, bajas y transferencias', () => {
    const e: Edicion = {
      dotacion: { [ped.clave]: { diaria: 3, semanal: 0 }, [cir.clave]: { diaria: 1, semanal: 6 } },
      filasNuevas: [],
      acciones: [
        { id: '1', tipo: 'alta', destino: ped.clave, cantidad: 5 },
        { id: '2', tipo: 'transferencia', codigoCargo: 'CPH-G-1', origen: cir.clave, destino: ped.clave, categoria: 'activo' },
        { id: '3', tipo: 'baja', codigoCargo: 'CPH-G-2', origen: cir.clave, categoria: 'retenido' },
      ],
    }
    expect(calcularFila(ped, e)).toMatchObject({ editada: true, cargosNormaDespues: 21, activos: 16, vacantes: 5, altas: 5, entran: 1, diferencia: 0 })
    expect(calcularFila(cir, e)).toMatchObject({ cargosNormaDespues: 13, activos: 10, vacantes: 3, retenidos: 2, salen: 2, diferencia: 0 })
    expect(hayCambios(e, [ped, cir])).toBe(true)
  })
})

describe('cuerpoModificacion', () => {
  it('manda solo las filas tocadas y las acciones con sus filas', () => {
    const neo = { ...fila('neonatologia', 1, 0), ordenHospital: 1 }
    const e: Edicion = {
      dotacion: { [ped.clave]: { diaria: 3, semanal: 0 } },
      filasNuevas: [neo],
      acciones: [{ id: '1', tipo: 'transferencia', codigoCargo: 'CPH-G-1', origen: cir.clave, destino: neo.clave, categoria: 'vacante' }],
    }
    const b = cuerpoModificacion([ped, cir], e, ' EX-1 ', '')
    expect(b.expediente).toBe('EX-1')
    expect(b.observaciones).toBeUndefined()
    expect(b.filas.map((f) => `${f.especialidadPou}:${f.dotacionDiaria}`)).toEqual(['pediatria:3', 'neonatologia:1'])
    expect(b.filas[1]).toHaveProperty('grupo')
    expect(b.acciones).toEqual([{ tipo: 'transferencia', codigoCargo: 'CPH-G-1', destino: { sigla: 'HBR', perfilPou: 'especialista en la guardia medico', especialidadPou: 'neonatologia' } }])
  })
})

describe('clavePouDePerfil', () => {
  it('traduce el perfil del anexo a la clave de la norma semanal', () => {
    expect(clavePouDePerfil('Médico/a', 'PROFESIONAL GUARDIA')).toEqual({ perfilPou: 'profesional de la guardia medico', especialidadPou: 'sin especialidad' })
    expect(clavePouDePerfil('Técnico/a en', 'RADIOLOGÍA')).toEqual({ perfilPou: 'tecnico/a de la salud', especialidadPou: 'radiologia' })
    expect(clavePouDePerfil('Jefe de UNIDAD', '')).toEqual({ perfilPou: 'jefe de unidad', especialidadPou: 'jefe de unidad' })
  })
})
