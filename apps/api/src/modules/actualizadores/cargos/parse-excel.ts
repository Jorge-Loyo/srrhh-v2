// Parseo del Excel "Seguimiento de Cargos MSGC": solo las hojas 'NOMINAL DE CARGOS' y 'Retenciones'.
// Memoria acotada: se leen solo esas hojas, se conservan las columnas necesarias y se suelta el workbook.
import { AppError } from '../../../shared/errors/AppError.js'
import { claveEncabezado, XLSX } from '../concursos/hojas.js'
import { normCuil, normTexto } from '../../../dominio/actualizadores/normalizar.js'
import { normalizarRevista, type FilaExcelCargo, type FilaRetencion, type FilaTraza } from './tipos.js'

export const HOJA_NOMINAL = 'NOMINAL DE CARGOS'
export const HOJA_RETENCIONES = 'Retenciones'
export const HOJA_TRAZA = 'Traza concursos'
const FILAS_BUSQUEDA_ENCABEZADO = 5

type Fila = unknown[]

/** Índice (0-based) de la fila de encabezados: la primera que contiene alguna de las claves. */
function buscarEncabezado(filas: Fila[], claves: string[]): number {
  const tope = Math.min(filas.length, FILAS_BUSQUEDA_ENCABEZADO)
  for (let r = 0; r < tope; r++) {
    if ((filas[r] ?? []).some((c) => claves.includes(claveEncabezado(c)))) return r
  }
  return -1
}

/** Mapa clave de encabezado -> primera columna (la repetida 'Sigla ' queda con la primera). */
function indiceColumnas(encabezado: Fila): (...nombres: string[]) => number {
  const idx = new Map<string, number>()
  encabezado.forEach((h, i) => {
    const k = claveEncabezado(h)
    if (k && !idx.has(k)) idx.set(k, i)
  })
  return (...nombres) => {
    for (const n of nombres) {
      const i = idx.get(claveEncabezado(n))
      if (i !== undefined) return i
    }
    return -1
  }
}

const val = (f: Fila, i: number): string | null => (i >= 0 ? normTexto(f[i]) : null)

export function parsearSeguimientoCargos(buffer: Buffer): {
  cargos: FilaExcelCargo[]
  retenciones: FilaRetencion[]
  traza: FilaTraza[]
  avisos: string[]
} {
  const avisos: string[] = []
  let filasNominal: Fila[] = []
  let filasRet: Fila[] | null = null
  let filasTraza: Fila[] | null = null
  {
    let wb: { SheetNames: string[]; Sheets: Record<string, unknown> } | null = XLSX.read(buffer, {
      type: 'buffer', sheets: [HOJA_NOMINAL, HOJA_RETENCIONES, HOJA_TRAZA], dense: true,
      cellStyles: false, cellHTML: false, cellFormula: false, cellNF: false, cellText: false,
    })
    const wsNominal = wb.Sheets[HOJA_NOMINAL]
    if (!wsNominal) throw AppError.badRequest(`El archivo no tiene la hoja "${HOJA_NOMINAL}"`)
    filasNominal = XLSX.utils.sheet_to_json(wsNominal, { header: 1, raw: true, defval: null, blankrows: false })
    const wsRet = wb.Sheets[HOJA_RETENCIONES]
    if (wsRet) filasRet = XLSX.utils.sheet_to_json(wsRet, { header: 1, raw: true, defval: null, blankrows: false })
    else avisos.push(`El archivo no tiene la hoja "${HOJA_RETENCIONES}": no se verifican las retenciones`)
    const wsTraza = wb.Sheets[HOJA_TRAZA]
    if (wsTraza) filasTraza = XLSX.utils.sheet_to_json(wsTraza, { header: 1, raw: true, defval: null, blankrows: false })
    wb = null // suelta el workbook
  }

  const hEnc = buscarEncabezado(filasNominal, ['codigodecargo'])
  if (hEnc < 0) throw AppError.badRequest(`Hoja "${HOJA_NOMINAL}": no se encontró la columna "Código de Cargo"`)
  const col = indiceColumnas(filasNominal[hEnc]!)
  const cCodigo = col('Código de Cargo')
  const cEstado = col('Estado')
  const cSituacion = col('Situación')
  const cId = col('ID SIAL Rol')
  const cSigla = col('Sigla')
  for (const [nombre, c] of [['Código de Cargo', cCodigo], ['Estado', cEstado], ['Situación', cSituacion], ['ID SIAL Rol', cId], ['Sigla', cSigla]] as const) {
    if (c < 0) throw AppError.badRequest(`Hoja "${HOJA_NOMINAL}": falta la columna obligatoria "${nombre}"`)
  }
  const cReg = col('Código de Registro')
  const cCarrera = col('Carrera')
  const cNombre = col('Nombre del cargo')
  const cTipo = col('Tipo')
  const cPuesto = col('Literal Puesto')
  const cCuil = col('CUIL / Expediente')
  const cRevista = col('Situación de revista del ocupante')
  const cAcronimo = col('Acrónimo')
  const cBloque = col('Bloque')
  const cAnterior = col('Código anterior')
  const cApellido = col('Apellido y nombre (control)')

  const cargos: FilaExcelCargo[] = []
  for (let r = hEnc + 1; r < filasNominal.length; r++) {
    const f = filasNominal[r]!
    const codigo = val(f, cCodigo)
    if (!codigo) continue
    cargos.push({
      codigo,
      codigoRegistro: val(f, cReg),
      carrera: val(f, cCarrera),
      sigla: val(f, cSigla),
      nombre: val(f, cNombre),
      tipo: val(f, cTipo),
      estado: val(f, cEstado),
      situacion: val(f, cSituacion),
      literalPuesto: val(f, cPuesto),
      cuil: cCuil >= 0 ? normCuil(f[cCuil]) : null,
      idSialRol: val(f, cId),
      revista: normalizarRevista(val(f, cRevista)),
      acronimo: val(f, cAcronimo),
      bloque: val(f, cBloque),
      codigoAnterior: val(f, cAnterior),
      apellidoNombre: val(f, cApellido),
      fila: r + 1,
    })
  }
  filasNominal = []

  const retenciones: FilaRetencion[] = []
  if (filasRet) {
    const hr = buscarEncabezado(filasRet, ['codigodecargo'])
    if (hr < 0) {
      avisos.push(`Hoja "${HOJA_RETENCIONES}": no se encontró la columna "Código de cargo": no se verifican las retenciones`)
    } else {
      const c = indiceColumnas(filasRet[hr]!)
      const rId = c('ID SIAL (cargo retenido)', 'ID SIAL Rol', 'ID SIAL')
      const rCodigo = c('Código de cargo')
      const rAcr = c('Acrónimo')
      const rSigla = c('Sigla')
      const rPuesto = c('Puesto')
      const rCuil = c('CUIL del titular')
      if (rId < 0) {
        avisos.push(`Hoja "${HOJA_RETENCIONES}": falta la columna del ID SIAL: no se verifican las retenciones`)
      } else {
        for (let r = hr + 1; r < filasRet.length; r++) {
          const f = filasRet[r]!
          const idSialRol = val(f, rId)
          const codigo = val(f, rCodigo)
          if (!idSialRol || !codigo) continue
          retenciones.push({
            idSialRol, codigo, acronimo: val(f, rAcr), sigla: val(f, rSigla),
            puesto: val(f, rPuesto), cuilTitular: rCuil >= 0 ? normCuil(f[rCuil]) : null,
          })
        }
      }
    }
  }
  const traza: FilaTraza[] = []
  if (filasTraza) {
    const ht = buscarEncabezado(filasTraza, ['expediente'])
    if (ht >= 0) {
      const c = indiceColumnas(filasTraza[ht]!)
      const tEe = c('Expediente')
      const tCod = c('Código de cargo')
      const tDest = c('Destino 06-12', 'Destino')
      const tInst = c('Instancia 07-12', 'Instancia')
      for (let r = ht + 1; r < filasTraza.length; r++) {
        const f = filasTraza[r]!
        const expediente = val(f, tEe)
        const codigo = val(f, tCod)
        if (expediente && codigo) traza.push({ expediente, codigo, destino: val(f, tDest), instancia: val(f, tInst), fila: r + 1 })
      }
    }
    filasTraza = null
  }
  return { cargos, retenciones, traza, avisos }
}
