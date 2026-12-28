// Exporta el Anexo I de la norma POU a Excel y PDF con el formato del IF-2026-35805870-GCABA-DGAYDRH.
import * as XLSX from 'xlsx-js-style'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { TITULO_ANEXO, armarAnexo, nombreArchivoAnexo, type FilaAnexo } from './anexoPou'

export interface VersionAnexo { numero: number; anexoIf: string | null; resolucion: string | null }

// ── Excel ────────────────────────────────────────────────────────────────────
const borde = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }
const S = {
  titulo: { font: { bold: true, sz: 12 }, alignment: { horizontal: 'center' } },
  grupo: { font: { bold: true, sz: 11 }, alignment: { horizontal: 'center' } },
  seccion: { font: { bold: true, sz: 10, underline: true } },
  head: { font: { bold: true, sz: 9 }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, fill: { fgColor: { rgb: 'D9E1F2' } }, border: borde },
  celda: { font: { sz: 9 }, border: borde },
  num: { font: { sz: 9 }, alignment: { horizontal: 'center' }, border: borde },
  total: { font: { bold: true, sz: 9 }, alignment: { horizontal: 'center' }, border: borde },
}

export function construirAnexoExcel(filas: FilaAnexo[]): XLSX.WorkBook {
  const ws: XLSX.WorkSheet = {}
  const merges: XLSX.Range[] = []
  let r = 0
  const set = (c: number, v: string | number, s: object) => { ws[XLSX.utils.encode_cell({ r, c })] = { v, t: typeof v === 'number' ? 'n' : 's', s } }
  const merge = (c1: number, c2: number, r1 = r, r2 = r) => merges.push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } })

  set(0, TITULO_ANEXO, S.titulo); merge(0, 3); r += 2
  for (const g of armarAnexo(filas)) {
    set(0, g.grupo, S.grupo); merge(0, 3); r += 2
    for (const sec of g.secciones) {
      set(0, sec.titulo, S.seccion); r += 2
      for (const h of sec.hospitales) {
        // Encabezado en dos filas, como en el IF
        set(0, 'PERFIL', S.head); merge(0, 0, r, r + 1)
        set(1, h.nombre, S.head)
        set(2, 'Planta Orgánica de Urgencia', S.head); if (sec.conSemanal) { set(3, '', S.head); merge(2, 3) }
        r++
        set(0, '', S.head); set(1, 'ESPECIALIDAD', S.head); set(2, 'Dotación Diaria:', S.head)
        if (sec.conSemanal) set(3, 'Dotación Semanal:', S.head)
        r++
        for (const f of h.filas) {
          set(0, f.perfil, S.celda); set(1, f.especialidad, S.celda); set(2, f.dotacionDiaria, S.num)
          if (sec.conSemanal) set(3, f.dotacionSemanal, S.num)
          r++
        }
        set(0, '', S.celda); set(1, '', S.celda); set(2, h.totalDiaria, S.total)
        if (sec.conSemanal) set(3, h.totalSemanal, S.total)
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
export function construirAnexoPdf(version: VersionAnexo, filas: FilaAnexo[]): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const margen = 50
  let y = 50

  const espacio = (n: number) => { if (y + n > alto - 60) { doc.addPage(); y = 50 } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
  doc.text(TITULO_ANEXO, ancho / 2, y, { align: 'center' }); y += 28

  for (const g of armarAnexo(filas)) {
    espacio(60)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
    doc.text(g.grupo, ancho / 2, y, { align: 'center' }); y += 22
    for (const sec of g.secciones) {
      espacio(50)
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
      doc.text(sec.titulo, margen, y); y += 10
      for (const h of sec.hospitales) {
        espacio(70)
        const head = sec.conSemanal
          ? [
              [{ content: 'PERFIL', rowSpan: 2 }, { content: h.nombre }, { content: 'Planta Orgánica de Urgencia', colSpan: 2 }],
              [{ content: 'ESPECIALIDAD' }, { content: 'Dotación Diaria:' }, { content: 'Dotación Semanal:' }],
            ]
          : [
              [{ content: 'PERFIL', rowSpan: 2 }, { content: h.nombre }, { content: 'Planta Orgánica de Urgencia' }],
              [{ content: 'ESPECIALIDAD' }, { content: 'Dotación Diaria:' }],
            ]
        const body = h.filas.map((f) => (sec.conSemanal
          ? [f.perfil, f.especialidad, String(f.dotacionDiaria), String(f.dotacionSemanal)]
          : [f.perfil, f.especialidad, String(f.dotacionDiaria)]))
        const foot = [sec.conSemanal ? ['', '', String(h.totalDiaria), String(h.totalSemanal)] : ['', '', String(h.totalDiaria)]]
        autoTable(doc, {
          startY: y + 4,
          head, body, foot,
          theme: 'grid',
          margin: { left: margen, right: margen, bottom: 60 },
          styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5, textColor: 20, lineColor: 120, lineWidth: 0.4 },
          headStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: 'bold', halign: 'center', valign: 'middle' },
          footStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: 'bold', halign: 'center' },
          columnStyles: sec.conSemanal
            ? { 0: { cellWidth: 125 }, 2: { cellWidth: 80, halign: 'center' }, 3: { cellWidth: 80, halign: 'center' } }
            : { 0: { cellWidth: 125 }, 2: { cellWidth: 125, halign: 'center' } },
          showFoot: 'lastPage',
          rowPageBreak: 'avoid',
        })
        y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY) + 18
      }
      y += 6
    }
  }

  // Pie: número del anexo (si ya lo asignó GEDO) y «Página X de N»
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    if (version.anexoIf) doc.text(version.anexoIf, ancho - margen, alto - 38, { align: 'right' })
    doc.text(`Página ${p} de ${total}`, ancho - margen, alto - 26, { align: 'right' })
  }
  return doc
}

export function exportarAnexoPdf(version: VersionAnexo, filas: FilaAnexo[]) {
  construirAnexoPdf(version, filas).save(nombreArchivoAnexo(version, 'pdf'))
}
