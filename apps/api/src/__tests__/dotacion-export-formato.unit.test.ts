import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { construirXlsxEnBloques } from '../shared/xlsxEnBloques.js'
import {
  documentoDelCuil, ENCABEZADOS_DOTACION, filaDotacion, normalizarTexto, telefonoSoloDigitos,
} from '../modules/dim-dotacion/exportDotacionFormato.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  read: (d: Buffer, o: Record<string, unknown>) => { SheetNames: string[]; Sheets: Record<string, unknown> }
  utils: { sheet_to_json: (ws: unknown, o: Record<string, unknown>) => unknown[][] }
}

describe('xlsx en bloques', () => {
  it('genera un .xlsx válido que SheetJS vuelve a leer, con textos, números, acentos, Ñ y caracteres de XML', async () => {
    const bloques = [[['a', 1, 'Ñandú & <co>', null], ['b', 2.5, 'ñ "x"', '']], [['c', 3, 'tilde á', 'z']], []]
    const { buffer, filas } = await construirXlsxEnBloques({
      nombreHoja: 'Dotacion', encabezados: ['T', 'N', 'X', 'V'], siguienteBloque: async () => bloques.shift() ?? [],
    })
    expect(filas).toBe(3)
    const wb = XLSX.read(buffer, { type: 'buffer' })
    expect(wb.SheetNames).toEqual(['Dotacion'])
    const data = XLSX.utils.sheet_to_json(wb.Sheets['Dotacion'], { header: 1, defval: null })
    expect(data[0]).toEqual(['T', 'N', 'X', 'V'])
    expect(data[1]).toEqual(['a', 1, 'Ñandú & <co>', null])
    expect(data[2]).toEqual(['b', 2.5, 'ñ "x"', null])
    expect(data[3]).toEqual(['c', 3, 'tilde á', 'z'])
  })
  it('un archivo grande se arma sin guardar las filas en memoria y mantiene el orden', async () => {
    let i = 0
    const { buffer, filas } = await construirXlsxEnBloques({
      nombreHoja: 'H', encabezados: ['N'], siguienteBloque: async () => (i >= 30000 ? [] : Array.from({ length: 5000 }, () => [i++])),
    })
    expect(filas).toBe(30000)
    const wb = XLSX.read(buffer, { type: 'buffer' })
    const data = XLSX.utils.sheet_to_json(wb.Sheets['H'], { header: 1, defval: null })
    expect(data.length).toBe(30001)
    expect(data[30000]).toEqual([29999])
  })
})

describe('formato Dotación', () => {
  it('tiene las 57 columnas de la referencia, en su orden', () => {
    expect(ENCABEZADOS_DOTACION.length).toBe(57)
    expect(ENCABEZADOS_DOTACION[0]).toBe('ID CARGO')
    expect(ENCABEZADOS_DOTACION[56]).toBe('LIT_FAMILIA')
  })
  it('normaliza: mayúsculas sin tildes, conserva la Ñ', () => {
    expect(normalizarTexto('Pañolero / Operario de Depósito')).toBe('PAÑOLERO / OPERARIO DE DEPOSITO')
    expect(normalizarTexto('  ')).toBeNull()
    expect(normalizarTexto(null)).toBeNull()
  })
  it('teléfono: solo dígitos, sin 54 ni 0 inicial', () => {
    expect(telefonoSoloDigitos('11 59699583')).toBe(1159699583)
    expect(telefonoSoloDigitos('+54 11 5969-9583')).toBe(1159699583)
    expect(telefonoSoloDigitos('011 5969 9583')).toBe(1159699583)
    expect(telefonoSoloDigitos('')).toBeNull()
  })
  it('el documento sale del CUIL, sin ceros a la izquierda', () => {
    expect(documentoDelCuil('20180119036')).toBe('18011903')
    expect(documentoDelCuil('20044047250')).toBe('4404725')
    expect(documentoDelCuil('123')).toBeNull()
  })
  it('arma la fila con los catálogos de la referencia y deja vacío lo que el sistema no guarda', () => {
    const f = filaDotacion({
      id_sial_rol: '001019675-1', cuil: '20180119036', apellido_nombre: 'BUTKUS,WALTER FABIAN MIGUEL', codigo_registro: '37',
      lit_cod_reg: 'Nueva Carrera Prof. Hosp', cod_rep: '40230010', desc_rep: 'Hospital de Emergencias Psiquiátricas', literal_puesto: 'farmaceutico de guardia',
      especialidad: null, situacion_revista: 'activo', jcat: '0', cargo_desde: '08/05/2008', cargo_hasta: null,
      codigo_cargo: 'CPH-G-00482', esp_cargo: 'farmaceutico', siglas: 'HEPTA', escritorio: '8', dia: 'JUEVES', pou_desde: '01/01/2019', doc_resp: null,
      sr_doc_respald: 'DIS/8888/GCABA/2010', doc_respald_alta: 'DIS/8888/GCABA/2010', doc_resp_baja: null, bloq_desde: null, bl_motivo: null,
      fecha_nacimiento: '14/02/1966', edad: 60, sexo: 'M', telefono: '11 59699583', mail_personal: 'walterbutkus@yahoo.com.ar', mail_laboral: null,
      domicilio: 'Valle 1225', localidad: 'Ciudad Autónoma de Buenos Aires', provincia: 'CFE', antiguedad: '08/05/2008',
      universo: 'HOSPITALES', tipo_efector: 'HOSPITALES DE SALUD MENTAL', monovalencia: 'Psiquiatrico', escalafon: 'x',
    })
    expect(f.length).toBe(57)
    const por = (n: string) => f[ENCABEZADOS_DOTACION.indexOf(n as never)]
    expect(por('ID CARGO')).toEqual({ valor: 'CPH-G-00482', estilo: 0 })
    expect(por('CUIL')).toBe(20180119036)
    expect(por('CUIL_Y_ROL')).toBe('20180119036-1')
    expect(por('AYN')).toBe('BUTKUS, WALTER FABIAN MIGUEL')
    expect(por('ESCALAFON')).toBe('MEDICOS')
    expect(por('REGIMEN')).toBe('SALUD')
    expect(por('LITERAL_CR')).toBe('NUEVA CARRERA PROF. HOSP')
    expect(por('ESPECIALIDAD')).toBe('FARMACEUTICO') // del cargo: el padrón no la trae y 37 la lleva
    expect(por('CODIGO_JEFATURAS')).toBeNull() // JCAT "0" queda vacío
    expect(por('CARGO_HASTA')).toBe('01/01/4000')
    expect(por('TELEFONO')).toBe(1159699583)
    expect(por('COMISION')).toBeNull()
  })
  it('resalta el ID CARGO cuando el puesto todavía no tiene cargo', () => {
    const f = filaDotacion({ id_sial_rol: '000000001-1', codigo_cargo: null } as never)
    expect(f[0]).toEqual({ valor: null, estilo: 2 })
  })
  it('la enfermería (CR 87) no lleva especialidad aunque el cargo la tenga', () => {
    const f = filaDotacion({ id_sial_rol: '000000002-1', codigo_registro: '87', especialidad: null, esp_cargo: 'enfermeria', codigo_cargo: 'ENF-1' } as never)
    expect(f[ENCABEZADOS_DOTACION.indexOf('ESPECIALIDAD')]).toBeNull()
  })
})
