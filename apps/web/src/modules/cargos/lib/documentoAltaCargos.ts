// Documento (Informe GEDO) de solicitud de cargos de un expediente, con el formato del
// IF-2026-38786898-GCABA-DGAYDRH. Solo el cuerpo: el encabezado (Número, fecha, Referencia) y la firma
// los agrega GEDO. El usuario puede editar todos los textos; la versión editada se guarda en el sistema.

export interface SolicitudDoc {
  id: string
  estado: string
  cantidad: number
  restante: number
  literalPuesto: string
  especialidad: string | null
  hospital: { sigla: string; nombre: string }
  escalafon: { codigo: string; nombre: string }
}

export interface ItemDoc { solicitudId: string; cantidad: number }

export interface ContenidoDocAlta {
  destinatario: string
  /** Párrafos separados por una línea en blanco. */
  parrafos: string
  /** Frase previa al detalle («… se solicita:»). */
  solicita: string
  /** Detalle por efector y carrera; cada ítem es una línea («Diecisiete (17) Técnicos/as en Hemoterapia»). */
  bloques: { titulo: string; grupos: { titulo: string; items: string[] }[] }[]
  observaciones: string
}

const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
  'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve']
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']

function menosDeMil(n: number): string {
  if (n === 100) return 'cien'
  const c = Math.floor(n / 100), r = n % 100
  const resto = r < 30 ? UNIDADES[r]! : `${DECENAS[Math.floor(r / 10)]}${r % 10 ? ` y ${UNIDADES[r % 10]}` : ''}`
  return [CENTENAS[c], resto].filter(Boolean).join(' ')
}

/** Número en letras, con mayúscula inicial («Diecisiete»). De 1 a 999.999. */
export function numeroEnLetras(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999_999) return String(n)
  const miles = Math.floor(n / 1000), resto = n % 1000
  const txt = [miles === 0 ? '' : miles === 1 ? 'mil' : `${menosDeMil(miles)} mil`, resto ? menosDeMil(resto) : ''].filter(Boolean).join(' ')
  return txt.charAt(0).toUpperCase() + txt.slice(1)
}

/** Título de la carrera como en el IF. */
export function tituloCarrera(e: { codigo: string; nombre: string }): string {
  switch (e.codigo) {
    case '37': return 'Carrera de los Profesionales de la Salud – Ley 6.035'
    case '85': return 'Especialidades Técnicas – Profesionales'
    case '87': return 'Carrera de Enfermería'
    default: return e.nombre
  }
}

/** Nombre de la carrera dentro de la fundamentación (el IF dice «Carrera de Especialidades Técnico-Profesionales»). */
export function carreraEnTexto(e: { codigo: string; nombre: string }): string {
  if (e.codigo === '85') return 'Carrera de Especialidades Técnico-Profesionales'
  const t = tituloCarrera(e)
  return t.startsWith('Carrera') ? t : `carrera ${t}`
}

const capitalizar = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('es') + s.slice(1).toLocaleLowerCase('es') : '')

/** Línea del detalle: «Diecisiete (17) Técnico en hemoterapia» o «Tres (3) Especialista … con especialidad en Hemoterapia». */
export function lineaItem(cantidad: number, puesto: string, especialidad: string | null): string {
  const esp = especialidad && especialidad.trim().toLowerCase() !== puesto.trim().toLowerCase() ? ` con especialidad en ${capitalizar(especialidad)}` : ''
  return `${numeroEnLetras(cantidad)} (${cantidad}) ${capitalizar(puesto)}${esp}`
}

const listaY = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/** Contenido generado con los datos de las solicitudes que toma el documento. */
export function contenidoGenerado(solicitudes: SolicitudDoc[], items: ItemDoc[]): ContenidoDocAlta {
  const porId = new Map(solicitudes.map((s) => [s.id, s]))
  const usados = items.map((i) => ({ s: porId.get(i.solicitudId)!, cantidad: i.cantidad })).filter((x) => !!x.s)

  const bloques: ContenidoDocAlta['bloques'] = []
  for (const { s, cantidad } of usados) {
    const tituloB = s.hospital.nombre.toLocaleUpperCase('es')
    let b = bloques.find((x) => x.titulo === tituloB)
    if (!b) { b = { titulo: tituloB, grupos: [] }; bloques.push(b) }
    const tituloG = tituloCarrera(s.escalafon)
    let g = b.grupos.find((x) => x.titulo === tituloG)
    if (!g) { g = { titulo: tituloG, items: [] }; b.grupos.push(g) }
    g.items.push(lineaItem(cantidad, s.literalPuesto, s.especialidad))
  }

  const porCarrera = new Map<string, number>()
  for (const { s, cantidad } of usados) porCarrera.set(carreraEnTexto(s.escalafon), (porCarrera.get(carreraEnTexto(s.escalafon)) ?? 0) + cantidad)
  const carreras = [...porCarrera].map(([t, n]) => `la ${t} (${n} cargo${n !== 1 ? 's' : ''})`)
  const efectores = [...new Set(usados.map(({ s }) => s.hospital.nombre))]

  return {
    destinatario: 'DIRECCIÓN GENERAL DE ADMINISTRACIÓN Y DESARROLLO DE RECURSOS HUMANOS',
    parrafos: `Por medio de los presentes actuados se solicita la incorporación de cargos pertenecientes a ${carreras.length > 1 ? `${carreras.slice(0, -1).join(', a ')} y a ${carreras[carreras.length - 1]}` : carreras.join('')} para ${listaY(efectores)}.`,
    solicita: 'Por lo expuesto, y a fin de garantizar una dotación acorde con las necesidades del servicio, se solicita:',
    bloques,
    observaciones: '',
  }
}

/** Letra de cada ítem del detalle: a), b), c)… */
export const letraItem = (i: number) => `${String.fromCharCode(97 + (i % 26))})`

export const totalCargosDoc = (items: ItemDoc[]) => items.reduce((s, i) => s + i.cantidad, 0)

export function nombreArchivoDocAlta(expediente: string, numero: number) {
  return `Solicitud_cargos_${expediente.replace(/[^\w-]+/g, '_')}_doc${numero}.pdf`
}
