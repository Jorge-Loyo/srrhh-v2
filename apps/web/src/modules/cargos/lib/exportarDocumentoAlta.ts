// PDF del documento de solicitud de cargos, como el IF-2026-38786898-GCABA-DGAYDRH: escudo y
// «G O B I E R N O DE LA C I U D A D …» arriba y el cuerpo del Informe. Número, fecha y firma los agrega GEDO.
import jsPDF from 'jspdf'
import { ESCUDO_GCBA_PNG, TEXTO_GOBIERNO_GCBA } from '@/shared/lib/escudoGcba'
import { letraItem, type ContenidoDocAlta } from './documentoAltaCargos'

export function construirDocumentoAltaPdf(c: ContenidoDocAlta): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const margen = 72
  const util = ancho - margen * 2
  // Encabezado como en el Informe GEDO: escudo centrado y «G O B I E R N O DE LA C I U D A D …».
  doc.addImage(ESCUDO_GCBA_PNG, 'PNG', ancho / 2 - 22.5, 40, 45, 50.25)
  doc.setFont('times', 'bold'); doc.setFontSize(11.25)
  doc.text(TEXTO_GOBIERNO_GCBA, ancho / 2, 105, { align: 'center' })
  let y = 140

  const salto = (n: number) => { if (y + n > alto - 70) { doc.addPage(); y = 72 } }
  const parrafo = (texto: string, opts: { bold?: boolean; size?: number; sangria?: number; despues?: number } = {}) => {
    doc.setFont('times', opts.bold ? 'bold' : 'normal'); doc.setFontSize(opts.size ?? 11)
    const x = margen + (opts.sangria ?? 0)
    const lineas: string[] = doc.splitTextToSize(texto, util - (opts.sangria ?? 0))
    for (const [i, l] of lineas.entries()) {
      salto(16)
      const ultima = i === lineas.length - 1
      doc.text(l, x, y, ultima ? undefined : { align: 'justify', maxWidth: util - (opts.sangria ?? 0) })
      y += 15
    }
    y += opts.despues ?? 8
  }

  if (c.destinatario.trim()) parrafo(c.destinatario.trim(), { bold: true, despues: 12 })
  for (const p of c.parrafos.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) parrafo(p.replace(/\s*\n\s*/g, ' '))
  if (c.solicita.trim()) parrafo(c.solicita.trim(), { despues: 10 })
  for (const b of c.bloques) {
    salto(40)
    if (b.titulo.trim()) parrafo(b.titulo.trim(), { bold: true, despues: 4 })
    for (const g of b.grupos) {
      if (g.titulo.trim()) parrafo(g.titulo.trim(), { despues: 2 })
      g.items.filter((t) => t.trim()).forEach((t, i) => parrafo(`${letraItem(i)} ${t.trim()}`, { sangria: 14, despues: 2 }))
      y += 6
    }
  }
  if (c.observaciones.trim()) {
    y += 4
    parrafo('Observaciones:', { bold: true, despues: 2 })
    for (const p of c.observaciones.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) parrafo(p.replace(/\s*\n\s*/g, ' '))
  }
  return doc
}

export function exportarDocumentoAltaPdf(c: ContenidoDocAlta, nombreArchivo: string) {
  construirDocumentoAltaPdf(c).save(nombreArchivo)
}
