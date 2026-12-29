import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { MAX_ARCHIVO_BYTES, type EnviarRespuestaBody } from './formularios.schema.js'

const TIPOS_ARCHIVO = new Set([
  'application/pdf',
  'image/png', 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
])

/** Formulario público por slug: no requiere login ni token. Si no existe, 404. */
async function formularioPorSlug(slug: string) {
  const f = await prisma.dimFormulario.findUnique({ where: { slug } })
  if (!f) throw AppError.notFound('Formulario no encontrado')
  return f
}

export async function formularioPublicoService(slug: string) {
  const f = await formularioPorSlug(slug)
  return { slug: f.slug, titulo: f.titulo, activo: f.activo }
}

export async function enviarRespuestaService(slug: string, body: EnviarRespuestaBody, ip?: string) {
  const f = await formularioPorSlug(slug)
  if (!f.activo) throw AppError.conflict('El formulario ya no recibe respuestas')

  const fecha = new Date(`${body.fechaRespuesta}T00:00:00Z`)
  if (Number.isNaN(fecha.getTime())) throw AppError.badRequest('Fecha de respuesta inválida')

  let archivo: { nombre: string; tipo: string; datos: Buffer } | null = null
  if (body.archivo) {
    if (!TIPOS_ARCHIVO.has(body.archivo.tipo)) throw AppError.badRequest('Tipo de archivo no admitido (PDF, imagen, Excel o Word)')
    const datos = Buffer.from(body.archivo.datos, 'base64')
    if (datos.length === 0) throw AppError.badRequest('El archivo está vacío')
    if (datos.length > MAX_ARCHIVO_BYTES) throw AppError.badRequest('El archivo supera los 10 MB')
    archivo = { nombre: body.archivo.nombre, tipo: body.archivo.tipo, datos }
  }

  const r = await prisma.dimFormularioRespuesta.create({
    data: {
      formularioSlug: f.slug,
      nombre: body.nombre,
      fechaRespuesta: fecha,
      respuestas: body.respuestas,
      archivoNombre: archivo?.nombre ?? null,
      archivoTipo: archivo?.tipo ?? null,
      archivoDatos: archivo?.datos ?? null,
      ip: ip?.slice(0, 64) ?? null,
    },
    select: { id: true, createdAt: true },
  })
  return r
}

export async function linkFormularioService(slug: string) {
  const f = await prisma.dimFormulario.findUnique({ where: { slug } })
  if (!f) throw AppError.notFound('Formulario no encontrado')
  return { slug: f.slug, titulo: f.titulo, activo: f.activo }
}

export async function listRespuestasService(slug: string) {
  const rows = await prisma.dimFormularioRespuesta.findMany({
    where: { formularioSlug: slug },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, nombre: true, fechaRespuesta: true, respuestas: true,
      archivoNombre: true, createdAt: true,
    },
  })
  return rows.map((r) => ({ ...r, fechaRespuesta: r.fechaRespuesta.toISOString().slice(0, 10) }))
}

export async function archivoRespuestaService(id: string) {
  const r = await prisma.dimFormularioRespuesta.findUnique({
    where: { id },
    select: { archivoNombre: true, archivoTipo: true, archivoDatos: true },
  })
  if (!r?.archivoDatos || !r.archivoNombre) throw AppError.notFound('La respuesta no tiene archivo')
  return { nombre: r.archivoNombre, tipo: r.archivoTipo ?? '', datos: Buffer.from(r.archivoDatos) }
}
