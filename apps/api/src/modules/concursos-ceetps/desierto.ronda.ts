// Declarar desierto en CEETPS (como CPH, 21/12/2026): se archiva la ronda y el concurso arranca otra limpia.
// Reglas puras (sin Prisma): armar el archivo y la limpieza. El servicio las usa dentro de una transacción.
import type { DimConcursoCeetps, Prisma } from '@prisma/client'
import { CAMPOS_ETAPA_2_EN_ADELANTE_CEETPS } from './autorizacionNuevoCargo.js'

export interface DeclararDesiertoDatos {
  dispoDesierta: string
  fechaDispoDesierta: string
  observaciones?: string | null
}

// De la lista oficial de "etapa 2 en adelante" salen dos campos que son de la etapa 1 / autorización: se conservan.
const CONSERVAR = new Set(['fechaAutorizacion', 'tipoGestion'])
const CAMPOS_RONDA = CAMPOS_ETAPA_2_EN_ADELANTE_CEETPS.filter((k) => !CONSERVAR.has(k))
// Lo que la lista oficial no trae pero también es de la ronda (llamado, jurado, designado de referencia, cronograma).
const CAMPOS_RONDA_EXTRA = [
  'fechaInscDesde', 'fechaInscHasta', 'fechaExamen', 'fechaOrdenMerito',
  'juradoCantTitulares', 'juradoCantSuplentes', 'personaDesignadaId',
  'designadoRefCuil', 'designadoRefNombre', 'designadoRefIdSialRol', 'designadoFechaDesde', 'cronograma',
] as const

/** Alta en dim_concurso_desierto: las columnas que comparte con CPH y, en `datos`, todo lo demás de la ronda. */
export function armarArchivoRonda(
  h: DimConcursoCeetps,
  inscriptos: unknown[],
  jurado: unknown[],
  body: DeclararDesiertoDatos,
  nroRonda: number,
  usuarioId: string,
): Prisma.DimConcursoDesiertoUncheckedCreateInput {
  const fila = h as unknown as Record<string, unknown>
  const datos: Record<string, unknown> = { inscriptos, jurado }
  for (const k of [...CAMPOS_RONDA, ...CAMPOS_RONDA_EXTRA]) datos[k] = fila[k] ?? null
  return {
    concursoId: h.concursoId,
    nroRonda,
    dispoDesierta: body.dispoDesierta,
    fechaDispoDesierta: new Date(body.fechaDispoDesierta),
    disposicion: h.dispoLlamado,
    fechaInscDesde: h.fechaInscDesde,
    fechaInscHasta: h.fechaInscHasta,
    fechaExamen: h.fechaExamen,
    fechaOrdenMerito: h.fechaOrdenMerito,
    qInscriptos: inscriptos.length,
    eeDesignacion: h.expedienteDesignacion,
    cargaDocumentacion: h.cargaDocumentacion,
    fechaAptoMedico: h.fechaAptoMedico,
    proyectoResolucion: h.proyectoResolucion,
    resoALaFirma: h.resoALaFirma,
    resolucionDesignacion: h.resolucionDesignacion,
    fechaResolucion: h.fechaResolucion,
    cargoSial: h.codigoSial,
    observaciones: body.observaciones ?? null,
    registradoPorId: usuarioId,
    // JSON puro: Prisma no acepta Date dentro de un campo Json.
    datos: JSON.parse(JSON.stringify(datos)) as Prisma.InputJsonValue,
  }
}

/** Actualización de dim_concurso_ceetps que deja la ronda nueva limpia. Conserva la etapa 1 y la autorización. */
export function limpiezaRonda(body: DeclararDesiertoDatos): Prisma.DimConcursoCeetpsUncheckedUpdateInput {
  const limpio: Record<string, unknown> = {}
  for (const k of [...CAMPOS_RONDA, ...CAMPOS_RONDA_EXTRA]) limpio[k] = null
  return {
    ...limpio,
    insalRechazados: [],
    cronograma: {},
    inscripcionCerrada: false,
    ordenMeritoConfirmado: false,
    dispoDesierta: body.dispoDesierta,
    fechaDispoDesierta: new Date(body.fechaDispoDesierta),
    subEstado: 'k-desierto',
  } as Prisma.DimConcursoCeetpsUncheckedUpdateInput
}
