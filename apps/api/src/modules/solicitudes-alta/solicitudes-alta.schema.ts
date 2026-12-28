import { z } from 'zod'
import { queryBool } from '../../shared/queryBool.js'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido')

export const createSolicitudAltaSchema = z.object({
  hospitalId:       z.string().uuid(),
  escalafonId:      z.string().uuid(),
  codigoRegistroId: z.string().uuid().optional(),
  // S20-11: el combobox manda el id del catálogo — literalPuesto/especialidad
  // se completan en el backend a partir del nombre canónico de estos ids.
  puestoCargoId:       z.string().uuid(),
  especialidadPuestoId: z.string().uuid().optional(),
  regimen:          z.string().trim().max(50).optional(),
  expediente:       z.string().trim().max(150).optional(),
  desde:            fecha.optional(),
  cantidad:         z.coerce.number().int().min(1).max(50).default(1),
  etiqueta:         z.string().trim().max(100).optional(),
  observaciones:    z.string().trim().max(500).optional(),
  // S16-8: baja que originó la vacante que esta alta viene a cubrir
  bajaOrigenId:     z.string().uuid().optional(),
  // Transferencia desde otro ministerio — se crea aprobada directamente
  esTransferencia:  z.boolean().optional(),
})

// Batch — envío de "Cargos pendientes" a aprobación como un solo lote.
// El front acumula N cargos (que comparten el expediente del bloque) y los
// manda en UNA request. Cada item lleva su propio hospital/escalafón/puesto/
// etc. (son heterogéneos: distinto hospital/puesto, mismo expediente del lote).
// Se reutiliza createSolicitudAltaSchema por item para no duplicar reglas.
export const createSolicitudesAltaBatchSchema = z.object({
  items: z.array(createSolicitudAltaSchema).min(1).max(100),
})

// PDF del grupo (unificado por expediente). El expediente puede traer barras
// (ej. decretos "DEC-541/MSGC/26"), así que viaja como query param — no como
// path param — para no romper el ruteo.
export const grupoPdfQuerySchema = z.object({
  expediente: z.string().trim().min(1).max(150),
})

export const validarSolicitudAltaSchema = z.object({
  docRespaldatoria: z.string().trim().min(1).max(300),
})

export const solicitudesAltaQuerySchema = z.object({
  page:            z.coerce.number().int().min(1).default(1),
  limit:           z.coerce.number().int().min(1).max(100).default(20),
  hospitalId:      z.string().uuid().optional(),
  estado:          z.enum(['pendiente', 'aprobada', 'rechazada']).optional(),
  esTransferencia: queryBool.optional(),
})

export type CreateSolicitudAltaBody        = z.infer<typeof createSolicitudAltaSchema>
export type CreateSolicitudesAltaBatchBody = z.infer<typeof createSolicitudesAltaBatchSchema>
export type SolicitudesAltaQuery           = z.infer<typeof solicitudesAltaQuerySchema>
export type GrupoPdfQuery                  = z.infer<typeof grupoPdfQuerySchema>
export type ValidarSolicitudAltaBody       = z.infer<typeof validarSolicitudAltaSchema>

// Documentos (Informe GEDO) de un expediente: cada uno toma una parte de las solicitudes.
const itemDocumentoSchema = z.object({ solicitudId: z.string().uuid(), cantidad: z.number().int().min(1).max(500) })
export const crearDocumentoAltaSchema = z.object({
  expediente: z.string().trim().min(1).max(150),
  items: z.array(itemDocumentoSchema).min(1).max(200),
})
// Contenido editable del documento (lo arma la web); null = volver al generado.
const contenidoDocumentoSchema = z.object({
  destinatario: z.string().max(300),
  parrafos: z.string().max(20000),
  solicita: z.string().max(2000),
  bloques: z.array(z.object({
    titulo: z.string().max(300),
    grupos: z.array(z.object({ titulo: z.string().max(300), items: z.array(z.string().max(500)).max(200) })).max(50),
  })).max(100),
  observaciones: z.string().max(10000),
})
export const actualizarDocumentoAltaSchema = z.object({
  items: z.array(itemDocumentoSchema).min(1).max(200).optional(),
  contenido: contenidoDocumentoSchema.nullable().optional(),
})
export type ContenidoDocumentoAlta = z.infer<typeof contenidoDocumentoSchema>
