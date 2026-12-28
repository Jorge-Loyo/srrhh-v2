// Exporta el Anexo I de la norma POU a Excel y PDF con el formato y los colores del IF-2026-35805870-GCABA-DGAYDRH.
// Encabezado de cada hospital como en el IF:
//   fila 1: nombre del hospital (negro, letra blanca) en todas las columnas
//   filas 2-3: PERFIL y ESPECIALIDAD (gris, dos filas) · «Planta Orgánica de Urgencia» (color del grupo)
//              · debajo «Dotación Diaria:» [«Dotación Semanal:»] (color claro del grupo)
//   total: negro en PERFIL/ESPECIALIDAD y el total en el color claro del grupo.
// Sin pie: el número IF y el paginado los agrega GEDO al importar el documento.
import * as XLSX from 'xlsx-js-style'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  GRIS_ENCABEZADO, NEGRO, TITULO_ANEXO, armarAnexo, hexDe, nombreArchivoAnexo, paletaDe, textoSobre,
  type FilaAnexo, type RGB,
} from './anexoPou'

export interface VersionAnexo { numero: number; anexoIf: string | null; resolucion: string | null }

// ── Excel ────────────────────────────────────────────────────────────────────
const borde = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }
const estilo = (fondo: RGB | null, opts: { bold?: boolean; italic?: boolean; sz?: number; centro?: boolean; borde?: boolean } = {}) => ({
  font: { bold: !!opts.bold, italic: !!opts.italic, sz: opts.sz ?? 9, color: { rgb: hexDe(fondo ? textoSobre(fondo) : [0, 0, 0]) } },
  ...(fondo ? { fill: { patternType: 'solid', fgColor: { rgb: hexDe(fondo) } } } : {}),
  alignment: { horizontal: opts.centro ? 'center' : 'left', vertical: 'center', wrapText: true },
  ...(opts.borde === false ? {} : { border: borde }),
})

export function construirAnexoExcel(filas: FilaAnexo[]): XLSX.WorkBook {
  const ws: XLSX.WorkSheet = {}
  const merges: XLSX.Range[] = []
  let r = 0
  const set = (c: number, v: string | number, s: object) => { ws[XLSX.utils.encode_cell({ r, c })] = { v, t: typeof v === 'number' ? 'n' : 's', s } }
  const banda = (texto: string, fondo: RGB, sz: number, hasta = 3) => {
    for (let c = 0; c <= hasta; c++) set(c, c === 0 ? texto : '', estilo(fondo, { bold: true, sz, centro: hasta === 3 }))
    if (hasta > 0) merges.push({ s: { r, c: 0 }, e: { r, c: hasta } })
  }

  banda(TITULO_ANEXO, NEGRO, 11); r += 2
  for (const g of armarAnexo(filas)) {
    const p = paletaDe(g.grupo)
    banda(g.grupo, p.grupo, 12); r += 2
    for (const sec of g.secciones) {
      banda(sec.titulo, p.seccion, 9, 0); r += 2
      const ultima = sec.conSemanal ? 3 : 2
      for (const h of sec.hospitales) {
        banda(h.nombre, NEGRO, 9, ultima); r++
        const r0 = r
        set(0, 'PERFIL', estilo(GRIS_ENCABEZADO, { bold: true, centro: true }))
        set(1, 'ESPECIALIDAD', estilo(GRIS_ENCABEZADO, { bold: true, centro: true }))
        set(2, 'Planta Orgánica de Urgencia', estilo(p.planta, { bold: true, centro: true }))
        if (sec.conSemanal) { set(3, '', estilo(p.planta)); merges.push({ s: { r, c: 2 }, e: { r, c: 3 } }) }
        r++
        set(0, '', estilo(GRIS_ENCABEZADO)); set(1, '', estilo(GRIS_ENCABEZADO))
        set(2, 'Dotación Diaria:', estilo(p.dotacion, { centro: true }))
        if (sec.conSemanal) set(3, 'Dotación Semanal:', estilo(p.dotacion, { centro: true }))
        merges.push({ s: { r: r0, c: 0 }, e: { r, c: 0 } }, { s: { r: r0, c: 1 }, e: { r, c: 1 } })
        r++
        for (const f of h.filas) {
          set(0, f.perfil, estilo(null, { italic: true })); set(1, f.especialidad, estilo(null))
          set(2, f.dotacionDiaria, estilo(null, { centro: true }))
          if (sec.conSemanal) set(3, f.dotacionSemanal, estilo(null, { centro: true }))
          r++
        }
        set(0, '', estilo(NEGRO)); set(1, '', estilo(NEGRO))
        set(2, h.totalDiaria, estilo(p.dotacion, { bold: true, centro: true }))
        if (sec.conSemanal) set(3, h.totalSemanal, estilo(p.dotacion, { bold: true, centro: true }))
        r += 2
      }
    }
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: 3 } })
  ws['!merges'] = merges
  ws['!cols'] = [{ wch: 30 }, { wch: 60 }, { wch: 16 }, { wch: 16 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Anexo I POU')
  return wb
}

export function exportarAnexoExcel(version: VersionAnexo, filas: FilaAnexo[]) {
  XLSX.writeFile(construirAnexoExcel(filas), nombreArchivoAnexo(version, 'xlsx'))
}

// ── PDF ──────────────────────────────────────────────────────────────────────
export function construirAnexoPdf(filas: FilaAnexo[]): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const margen = 58
  let y = 40

  const espacio = (n: number) => { if (y + n > alto - 50) { doc.addPage(); y = 40 } }
  const banda = (texto: string, fondo: RGB, x: number, w: number, h: number, size: number, centro: boolean) => {
    doc.setFillColor(...fondo); doc.rect(x, y, w, h, 'F')
    doc.setTextColor(...textoSobre(fondo)); doc.setFont('helvetica', 'bold'); doc.setFontSize(size)
    doc.text(texto, centro ? x + w / 2 : x + 4, y + h / 2 + size * 0.35, { align: centro ? 'center' : 'left' })
    doc.setTextColor(0, 0, 0)
  }

  banda(TITULO_ANEXO, NEGRO, 18, ancho - 36, 22, 10, true); y += 34
  for (const g of armarAnexo(filas)) {
    const p = paletaDe(g.grupo)
    espacio(70)
    banda(g.grupo, p.grupo, 18, ancho - 36, 18, 11, true); y += 24
    for (const sec of g.secciones) {
      espacio(60)
      banda(sec.titulo, p.seccion, 18, 142, 16, 7.5, false); y += 22
      for (const h of sec.hospitales) {
        espacio(80)
        const cols = sec.conSemanal ? 4 : 3
        const celda = (content: string, fondo: RGB, span: { colSpan?: number; rowSpan?: number } = {}, fontStyle: 'bold' | 'normal' = 'bold') => ({
          content, ...span,
          styles: { fillColor: fondo, textColor: textoSobre(fondo), fontStyle, halign: 'center' as const, valign: 'middle' as const },
        })
        const head = [
          [celda(h.nombre, NEGRO, { colSpan: cols })],
          [celda('PERFIL', GRIS_ENCABEZADO, { rowSpan: 2 }), celda('ESPECIALIDAD', GRIS_ENCABEZADO, { rowSpan: 2 }), celda('Planta Orgánica de Urgencia', p.planta, { colSpan: cols - 2 })],
          sec.conSemanal
            ? [celda('Dotación Diaria:', p.dotacion, {}, 'normal'), celda('Dotación Semanal:', p.dotacion, {}, 'normal')]
            : [celda('Dotación Diaria:', p.dotacion, {}, 'normal')],
        ]
        const body = h.filas.map((f) => [
          { content: f.perfil, styles: { fontStyle: 'italic' as const } },
          f.especialidad,
          String(f.dotacionDiaria),
          ...(sec.conSemanal ? [String(f.dotacionSemanal)] : []),
        ])
        const foot = [[
          celda('', NEGRO, { colSpan: 2 }),
          celda(String(h.totalDiaria), p.dotacion),
          ...(sec.conSemanal ? [celda(String(h.totalSemanal), p.dotacion)] : []),
        ]]
        autoTable(doc, {
          startY: y,
          head, body, foot,
          theme: 'grid',
          margin: { left: margen, right: margen, bottom: 50 },
          styles: { font: 'helvetica', fontSize: 7, cellPadding: 2.2, textColor: 0, lineColor: 0, lineWidth: 0.4, fillColor: [255, 255, 255] },
          columnStyles: sec.conSemanal
            ? { 0: { cellWidth: 100 }, 2: { cellWidth: 72, halign: 'center' }, 3: { cellWidth: 72, halign: 'center' } }
            : { 0: { cellWidth: 100 }, 2: { cellWidth: 118, halign: 'center' } },
          showFoot: 'lastPage',
          rowPageBreak: 'avoid',
        })
        y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY) + 16
      }
      y += 4
    }
  }
  return doc
}

export function exportarAnexoPdf(version: VersionAnexo, filas: FilaAnexo[]) {
  construirAnexoPdf(filas).save(nombreArchivoAnexo(version, 'pdf'))
}
