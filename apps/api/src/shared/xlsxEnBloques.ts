// Escritor mínimo de .xlsx para hojas grandes (decenas de miles de filas) con poca memoria. SheetJS arma la hoja entera en
// memoria (unos 800 MB para 50.000 filas x 57 columnas) y tira abajo la API de Render (512 MB). Acá la hoja se escribe fila a
// fila directo al zip: en memoria queda solo el archivo comprimido y un bloque de filas.
//
// Una sola hoja, con encabezado en negrita, fila fija, filtro automático y anchos de columna. Las celdas de texto van como
// cadenas en línea (inlineStr) y las numéricas como números; null / '' no escriben celda.
import { createDeflateRaw, deflateRawSync } from 'node:zlib'

export type Celda = string | number | null | undefined
/** Estilo de una celda: 0 normal, 1 encabezado, 2 resaltada (amarillo). */
export interface CeldaConEstilo { valor: Celda; estilo: 0 | 1 | 2 }
export type FilaXlsx = (Celda | CeldaConEstilo)[]

const TABLA_CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf: Buffer, previo = 0): number {
  let c = ~previo >>> 0
  for (let i = 0; i < buf.length; i++) c = TABLA_CRC[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)
  return ~c >>> 0
}

function nombreColumna(i: number): string {
  let n = i + 1
  let s = ''
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) }
  return s
}
// Caracteres no permitidos en XML 1.0 y los que hay que escapar.
// eslint-disable-next-line no-control-regex
const INVALIDOS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g
const escapar = (s: string) => s.replace(INVALIDOS, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const esConEstilo = (c: unknown): c is CeldaConEstilo => typeof c === 'object' && c !== null && 'estilo' in c

function xmlFila(fila: FilaXlsx, numero: number): string {
  let out = `<row r="${numero}">`
  for (let i = 0; i < fila.length; i++) {
    const bruta = fila[i]
    const valor = esConEstilo(bruta) ? bruta.valor : bruta
    const estilo = esConEstilo(bruta) ? bruta.estilo : 0
    const ref = `${nombreColumna(i)}${numero}`
    const s = estilo ? ` s="${estilo}"` : ''
    if (valor === null || valor === undefined || valor === '') {
      if (estilo) out += `<c r="${ref}"${s}/>`
      continue
    }
    if (typeof valor === 'number' && Number.isFinite(valor)) out += `<c r="${ref}"${s}><v>${valor}</v></c>`
    else out += `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapar(String(valor))}</t></is></c>`
  }
  return out + '</row>'
}

interface EntradaZip { nombre: string; crc: number; comprimido: number; sinComprimir: number; offset: number }

class ZipEnMemoria {
  private partes: Buffer[] = []
  private largo = 0
  readonly entradas: EntradaZip[] = []
  private escribir(b: Buffer) { this.partes.push(b); this.largo += b.length }
  private cabeceraLocal(nombre: string): Buffer {
    const n = Buffer.from(nombre, 'utf8')
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4)
    h.writeUInt16LE(0x0808, 6) // bit 3: tamaños y CRC después de los datos; bit 11: nombres en UTF-8
    h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12) // deflate; 01/01/1980
    h.writeUInt16LE(n.length, 26)
    return Buffer.concat([h, n])
  }
  private descriptor(crc: number, comprimido: number, sinComprimir: number): Buffer {
    const d = Buffer.alloc(16)
    d.writeUInt32LE(0x08074b50, 0); d.writeUInt32LE(crc, 4); d.writeUInt32LE(comprimido, 8); d.writeUInt32LE(sinComprimir, 12)
    return d
  }
  agregarPequeno(nombre: string, contenido: string) {
    const datos = Buffer.from(contenido, 'utf8')
    const comp = deflateRawSync(datos)
    const offset = this.largo
    this.escribir(this.cabeceraLocal(nombre))
    this.escribir(comp)
    const crc = crc32(datos)
    this.escribir(this.descriptor(crc, comp.length, datos.length))
    this.entradas.push({ nombre, crc, comprimido: comp.length, sinComprimir: datos.length, offset })
  }
  /** Agrega una entrada cuyo contenido se produce de a trozos (async). */
  async agregarEnTrozos(nombre: string, producir: (escribir: (texto: string) => Promise<void>) => Promise<void>) {
    const offset = this.largo
    this.escribir(this.cabeceraLocal(nombre))
    const deflate = createDeflateRaw()
    let comprimido = 0
    let sinComprimir = 0
    let crc = 0
    const salida: Buffer[] = []
    deflate.on('data', (b: Buffer) => { salida.push(b); comprimido += b.length })
    const fin = new Promise<void>((ok, mal) => { deflate.on('end', ok); deflate.on('error', mal) })
    const escribir = async (texto: string) => {
      const b = Buffer.from(texto, 'utf8')
      crc = crc32(b, crc)
      sinComprimir += b.length
      if (!deflate.write(b)) await new Promise<void>((r) => deflate.once('drain', () => r()))
    }
    await producir(escribir)
    deflate.end()
    await fin
    for (const b of salida) this.escribir(b)
    this.escribir(this.descriptor(crc, comprimido, sinComprimir))
    this.entradas.push({ nombre, crc, comprimido, sinComprimir, offset })
  }
  cerrar(): Buffer {
    const inicioDirectorio = this.largo
    for (const e of this.entradas) {
      const n = Buffer.from(e.nombre, 'utf8')
      const h = Buffer.alloc(46)
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6)
      h.writeUInt16LE(0x0808, 8); h.writeUInt16LE(8, 10); h.writeUInt16LE(0, 12); h.writeUInt16LE(0x21, 14)
      h.writeUInt32LE(e.crc, 16); h.writeUInt32LE(e.comprimido, 20); h.writeUInt32LE(e.sinComprimir, 24)
      h.writeUInt16LE(n.length, 28); h.writeUInt32LE(e.offset, 42)
      this.escribir(Buffer.concat([h, n]))
    }
    const tamanoDirectorio = this.largo - inicioDirectorio
    const f = Buffer.alloc(22)
    f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(this.entradas.length, 8); f.writeUInt16LE(this.entradas.length, 10)
    f.writeUInt32LE(tamanoDirectorio, 12); f.writeUInt32LE(inicioDirectorio, 16)
    this.escribir(f)
    return Buffer.concat(this.partes)
  }
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

export interface OpcionesHoja {
  nombreHoja: string
  encabezados: string[]
  /** Ancho de cada columna en caracteres (opcional). */
  anchos?: number[]
  /** Devuelve las filas de a bloques; termina cuando devuelve un bloque vacío. */
  siguienteBloque: () => Promise<FilaXlsx[]>
}

/** Arma el .xlsx (una hoja) leyendo las filas de a bloques. */
export async function construirXlsxEnBloques(op: OpcionesHoja): Promise<{ buffer: Buffer; filas: number }> {
  const zip = new ZipEnMemoria()
  zip.agregarPequeno('[Content_Types].xml', `${CABECERA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`)
  zip.agregarPequeno('_rels/.rels', `${CABECERA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  zip.agregarPequeno('xl/workbook.xml', `${CABECERA}<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapar(op.nombreHoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`)
  zip.agregarPequeno('xl/_rels/workbook.xml.rels', `${CABECERA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  zip.agregarPequeno('xl/styles.xml', `${CABECERA}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/></cellXfs></styleSheet>`)
  let filas = 0
  await zip.agregarEnTrozos('xl/worksheets/sheet1.xml', async (escribir) => {
    const cols = op.anchos?.length
      ? `<cols>${op.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : ''
    await escribir(`${CABECERA}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>`)
    await escribir(xmlFila(op.encabezados.map((valor) => ({ valor, estilo: 1 as const })), 1))
    filas = 1
    for (;;) {
      const bloque = await op.siguienteBloque()
      if (!bloque.length) break
      let xml = ''
      for (const f of bloque) { filas++; xml += xmlFila(f, filas) }
      await escribir(xml)
    }
    await escribir(`</sheetData><autoFilter ref="A1:${nombreColumna(op.encabezados.length - 1)}${filas}"/></worksheet>`)
  })
  return { buffer: zip.cerrar(), filas: filas - 1 }
}
