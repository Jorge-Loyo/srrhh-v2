import { describe, it, expect } from 'vitest'
import { compararCargos } from '../modules/actualizadores/cargos/comparar.js'
import type { ActividadSistema, DatosSistema, FilaExcelCargo, FilaRetencion, FilaSistemaCargo } from '../modules/actualizadores/cargos/tipos.js'

let n = 0
const ex = (o: Partial<FilaExcelCargo>): FilaExcelCargo => ({
  codigo: `X-${++n}`, codigoRegistro: '37', carrera: null, sigla: 'HGAP', nombre: null, tipo: null, estado: 'Vigente', situacion: 'Ocupado',
  literalPuesto: null, cuil: null, idSialRol: null, revista: null, acronimo: null, bloque: null, codigoAnterior: null,
  apellidoNombre: null, fila: n + 2, ...o,
})
const sc = (o: Partial<FilaSistemaCargo>): FilaSistemaCargo => ({
  codigo: `X-${++n}`, codigoRegistro: '37', sigla: 'HGAP', estado: 'Vigente', subEstado: 'Ocupado', tipoOrigen: null, cargoRetenidoCodigo: null, ...o,
})
const ac = (o: Partial<ActividadSistema>): ActividadSistema => ({
  idSialRol: `${++n}`, cuil: null, codigo: null, revista: 'activo', situacionRevistaRaw: 'activo', ...o,
})
const sis = (o: Partial<DatosSistema>): DatosSistema => ({
  cargos: [], actividades: [], puestos: new Map(), nombres: new Map(), vacantesSinConcurso: 0, ...o,
})
const cat = (r: ReturnType<typeof compararCargos>, c: string) => r.items.filter((i) => i.categoria === c)

describe('compararCargos', () => {
  it('persona solo en un lado', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'A-1', idSialRol: '1-1', revista: 'activo' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'A-1' })], actividades: [ac({ idSialRol: '2-2', codigo: 'A-1' })] }),
    })
    expect(cat(r, 'pers_solo_excel').map((i) => i.clave)).toEqual(['1-1'])
    expect(cat(r, 'pers_solo_sistema').map((i) => i.clave)).toEqual(['2-2'])
    expect((r.informe.personas as any).soloExcel).toBe(1)
  })

  it('mismo id en otro cargo', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'A-1', idSialRol: '1-1', revista: 'activo' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'A-1' }), sc({ codigo: 'B-1' })], actividades: [ac({ idSialRol: '1-1', codigo: 'B-1' })] }),
    })
    expect(cat(r, 'id_otro_cargo')).toHaveLength(1)
    expect(cat(r, 'pers_solo_excel')).toHaveLength(0)
  })

  it('id con 2 filas Excel (retención) donde el sistema coincide con una: sin diferencia', () => {
    const r = compararCargos({
      excel: [
        ex({ codigo: 'J-1', idSialRol: '1-1', revista: 'retencion de cargo' }),
        ex({ codigo: 'L-1', idSialRol: '1-1', revista: 'activo' }),
      ],
      retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'J-1' }), sc({ codigo: 'L-1' })], actividades: [ac({ idSialRol: '1-1', codigo: 'L-1' })] }),
    })
    expect(cat(r, 'id_otro_cargo')).toHaveLength(0)
    expect(cat(r, 'dif_revista')).toHaveLength(0)
    expect((r.informe.personas as any).enAmbos).toBe(1)
  })

  it('estado_grave vs dif_estado', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'A-1' }), ex({ codigo: 'A-2', estado: 'En validación', situacion: 'Vacante' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'A-1', estado: 'No vigente', subEstado: null }), sc({ codigo: 'A-2', estado: 'Vigente', subEstado: 'Vacante' })] }),
    })
    expect(cat(r, 'estado_grave').map((i) => i.clave)).toEqual(['A-1'])
    expect(cat(r, 'dif_estado').map((i) => i.clave)).toEqual(['A-2'])
  })

  it('ret_sin_sistema con y sin cargo_retenido_codigo', () => {
    const ret = (codigo: string, id: string): FilaRetencion => ({ idSialRol: id, codigo, acronimo: null, sigla: 'HGAP', puesto: null, cuilTitular: null })
    const r = compararCargos({
      excel: [], retenciones: [ret('J-1', '1-1'), ret('J-2', '2-2'), ret('J-3', '3-3')],
      sistema: sis({
        cargos: [sc({ codigo: 'R-J-2', cargoRetenidoCodigo: 'J-2' })],
        actividades: [ac({ idSialRol: '3-3', revista: 'retencion de cargo', codigo: 'J-3' })],
      }),
    })
    expect(cat(r, 'ret_sin_sistema').map((i) => i.clave)).toEqual(['1-1'])
    expect(cat(r, 'ret_sin_sistema')[0]!.payload).toMatchObject({ sigla: 'HGAP', acronimo: 'J' })
  })

  it('cargo_solo_excel con código anterior presente en el sistema marca posible renombre', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'J-00015-TTR', codigoAnterior: 'J-00014' }), ex({ codigo: 'Z-1' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'J-00014' })] }),
    })
    const solo = cat(r, 'cargo_solo_excel')
    expect(solo).toHaveLength(2)
    expect(solo.find((i) => i.clave === 'J-00015-TTR')!.payload.posibleRenombre).toBe(true)
    expect(solo.find((i) => i.clave === 'Z-1')!.payload.posibleRenombre).toBe(false)
    expect(cat(r, 'cargo_solo_sistema')).toHaveLength(1)
    expect(solo[0]!.payload.acronimo).toBe('J')
  })

  it('totales por sigla; filas sin ID cuentan como vacantes y no entran a la cobertura de personas', () => {
    const r = compararCargos({
      excel: [
        ex({ codigo: 'A-1', sigla: 'HGAP', idSialRol: '1-1', revista: 'activo' }),
        ex({ codigo: 'A-2', sigla: 'HGAP', situacion: 'Vacante', bloque: 'Concurso' }),
        ex({ codigo: 'A-3', sigla: 'HGAP', situacion: 'Vacante', bloque: 'Nunca levantado' }),
        ex({ codigo: 'B-1', sigla: 'HGAC', estado: 'Vacante', situacion: 'Vacante', bloque: 'Para designar' }),
      ],
      retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'A-1' })], actividades: [ac({ idSialRol: '1-1', codigo: 'A-1' })], vacantesSinConcurso: 7 }),
    })
    const t = (r.informe.totales as any).excel
    expect(t).toMatchObject({ total: 4, ocupados: 1, vacantes: 3, vigentes: 3, estadoVacante: 1 })
    expect((r.informe.desgloses as any).sigla.HGAP.excel).toMatchObject({ total: 3, vacantes: 2 })
    expect((r.informe.desgloses as any).sigla.HGAC.excel.estadoVacante).toBe(1)
    expect((r.informe.vacantes as any)).toMatchObject({ excelSinConcurso: 2, sistemaSinConcurso: 7 })
    expect((r.informe.excel as any).filasSinIdSialRol).toBe(3)
    expect((r.informe.personas as any)).toMatchObject({ excel: 1, soloExcel: 0 })
  })
  it('misma persona con otro número del mismo acrónimo: no es diferencia (solo de código)', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'CPH-P-00001', idSialRol: '1-1', revista: 'activo' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'CPH-P-00001', subEstado: 'Vacante' }), sc({ codigo: 'CPH-P-00002' })], actividades: [ac({ idSialRol: '1-1', codigo: 'CPH-P-00002' })] }),
    })
    expect(cat(r, 'id_otro_cargo')).toHaveLength(0)
    expect(cat(r, 'estado_grave')).toHaveLength(0)
    expect((r.informe.soloCodigo as any)).toMatchObject({ otroCodigoMismaNomenclatura: 1, ocupadoEnOtroCodigo: 1 })
  })
  it('el -R del Excel es nuestro R- y DGAH<sigla> es la misma sigla', () => {
    const r = compararCargos({
      excel: [ex({ codigo: 'CPH-P-00007-R', sigla: 'HGAP' }), ex({ codigo: 'AS-00003', sigla: 'DGAHBR' })], retenciones: [],
      sistema: sis({ cargos: [sc({ codigo: 'R-CPH-P-00007', sigla: 'HGAP' }), sc({ codigo: 'AS-00003', sigla: 'HBR' })] }),
    })
    expect(cat(r, 'cargo_solo_excel')).toHaveLength(0)
    expect(cat(r, 'cargo_solo_sistema')).toHaveLength(0)
    expect(cat(r, 'dif_efector')).toHaveLength(0)
  })
  it('reemplazos vacantes y vacantes en concurso no cuentan como solo en el sistema', () => {
    const r = compararCargos({
      excel: [], retenciones: [],
      sistema: sis({
        cargos: [sc({ codigo: 'R-CPH-P-00001', subEstado: 'Vacante', tipoOrigen: 'R' }), sc({ codigo: 'CPH-J-POF-00001-TTR', subEstado: 'Vacante' }),
          sc({ codigo: 'CPH-P-00009', subEstado: 'Vacante' }), sc({ codigo: 'CPH-P-00010', subEstado: 'Vacante' })],
        cargosConConcurso: new Set(['CPH-P-00009']),
      }),
    })
    expect(cat(r, 'cargo_solo_sistema').map((i) => i.clave)).toEqual(['CPH-P-00010'])
    expect((r.informe.soloCodigo as any)).toMatchObject({ reemplazosVacantes: 2, vacantesEnConcurso: 1 })
  })
  it('concurso abierto en otro cargo que el de la Traza (por expediente)', () => {
    const r = compararCargos({
      excel: [], retenciones: [],
      traza: [{ expediente: 'EX-2026-046624599- -GCABA-HGAIP', codigo: 'CPH-P-00020', destino: 'Concurso', instancia: 'A-CARATULADO', fila: 2 },
        { expediente: 'EX-2026-1111111- -GCABA-X', codigo: 'CPH-P-00030', destino: 'Concurso', instancia: null, fila: 3 }],
      sistema: sis({ concursos: [
        { id: 'c1', codigo: 'CPH-P-00021', eeConcurso: 'EX-2026-46624599-GCABA-HGAIP', eeBaja: null, efector: 'HGAIP' },
        { id: 'c2', codigo: 'CPH-P-00030', eeConcurso: null, eeBaja: 'EX-2026-01111111- -GCABA-X', efector: 'X' },
      ] }),
    })
    expect(cat(r, 'concurso_dif_cargo').map((i) => i.payload.concursoId)).toEqual(['c1'])
    expect((r.informe.concursos as any)).toEqual({ abiertos: 2, enTraza: 2 })
  })
})
