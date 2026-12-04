// Registro de gestiones que inician un concurso (tabla dim_gestiones_concurso). Solo escribe dim_*.
// Todas las funciones reciben el `tx` de quien arma el concurso, para escribir en la misma transacción.
// No importa operaciones-cargo ni autorizaciones.service (evita ciclos): la decisión de qué registrar
// la toma el llamador.
import type { Prisma } from '@prisma/client'
import { CR_CPH_DUPLICADO, CR_CPH_VIGENTE } from '../../shared/crCph.js'

type Tx = Prisma.TransactionClient

const limpiar = (v: string | null | undefined): string | null => {
  const t = v?.trim()
  return t ? t : null
}

async function docDePuestoTx(tx: Tx, idSialRol: string | null | undefined): Promise<string | null> {
  if (!idSialRol) return null
  const puesto = await tx.dimPuestos.findUnique({ where: { idSialRol }, select: { docRespaldAlta: true } })
  return limpiar(puesto?.docRespaldAlta)
}

/**
 * Documento de alta del puesto (dim_puestos.doc_respald_alta) que respalda la cobertura de un cargo.
 * Tres caminos, en orden: la actividad más reciente del cargo (dim_actividad_hechos), el mapeo
 * (dim_mapeo_cargo.id_sial_rol) y el id_sial_rol_baja del concurso. Null si ninguno llega a un documento.
 */
export async function resolverDocRespaldAltaTx(tx: Tx, codigoCargo: string | null | undefined): Promise<string | null> {
  if (!codigoCargo) return null
  const actividad = await tx.dimActividadHechos.findFirst({
    where: { codigoCargo },
    orderBy: [{ fechaDesde: 'desc' }, { id: 'desc' }],
    select: { idSialRol: true },
  })
  const porActividad = await docDePuestoTx(tx, actividad?.idSialRol)
  if (porActividad) return porActividad

  const mapeo = await tx.dimMapeoCargo.findFirst({
    where: { codigoCargo, idSialRol: { not: null } },
    orderBy: { createdAt: 'desc' },
    select: { idSialRol: true },
  })
  const porMapeo = await docDePuestoTx(tx, mapeo?.idSialRol)
  if (porMapeo) return porMapeo

  const concurso = await tx.dimConcurso.findFirst({
    where: { codigoCargo, idSialRolBaja: { not: null } },
    orderBy: { createdAt: 'desc' },
    select: { idSialRolBaja: true },
  })
  return docDePuestoTx(tx, concurso?.idSialRolBaja)
}

export interface RegistrarGestionConcursoInput {
  tipo: 'alta_por_baja' | 'retencion_de_cargo' | 'cobertura_dotacion'
  usuarioId: string | null
  concurso: { id: string; codigoCargo: string | null; efector: string; codigoRegistro: string }
  documentoOrigen: string | null
}

/** Gestión que nace con su concurso (alta por baja, retención, cobertura). Puesto y especialidad salen del cargo. */
export async function registrarGestionConcursoTx(tx: Tx, input: RegistrarGestionConcursoInput) {
  const { concurso } = input
  const cargo = concurso.codigoCargo
    ? await tx.dimCargos.findUnique({
        where: { codigoCargo: concurso.codigoCargo },
        select: { dimTipoCargo: { select: { nombre: true } }, dimEspecialidad: { select: { nombre: true } } },
      })
    : null
  return tx.dimGestionConcurso.create({
    data: {
      tipo: input.tipo,
      usuarioId: input.usuarioId,
      codigoCargo: concurso.codigoCargo,
      efector: concurso.efector,
      codigoRegistro: concurso.codigoRegistro,
      puesto: cargo?.dimTipoCargo?.nombre ?? null,
      especialidad: cargo?.dimEspecialidad?.nombre ?? null,
      documentoOrigen: limpiar(input.documentoOrigen),
      concursoId: concurso.id,
    },
  })
}

export interface SolicitudAmpliacion {
  id: string
  expediente: string | null
  literalPuesto: string
  especialidad: string | null
  cantidad: number
  /** Código de carrera de la solicitud (CodigoRegistro.codigo); el 22 de CPH se registra como 37. */
  codigoRegistro: string | null
  efector: string
}

/** Ampliación: se registra cuando el director autoriza; el cargo y el concurso se completan con SGRASV. Idempotente. */
export async function registrarGestionAmpliacionTx(tx: Tx, solicitud: SolicitudAmpliacion, usuarioId: string | null) {
  const cr = solicitud.codigoRegistro === CR_CPH_DUPLICADO ? CR_CPH_VIGENTE : solicitud.codigoRegistro
  const carrera = cr ? await tx.dimCarreras.findUnique({ where: { codigoRegistro: cr }, select: { codigoRegistro: true } }) : null
  const data = {
    tipo: 'ampliacion' as const,
    usuarioId,
    efector: solicitud.efector,
    codigoRegistro: carrera?.codigoRegistro ?? null,
    puesto: solicitud.literalPuesto,
    especialidad: limpiar(solicitud.especialidad),
    documentoOrigen: limpiar(solicitud.expediente),
    cantidad: solicitud.cantidad,
    solicitudAltaId: solicitud.id,
  }
  return tx.dimGestionConcurso.upsert({ where: { solicitudAltaId: solicitud.id }, create: data, update: {} })
}

/** Al resolver SGRASV: completa el código del primer cargo creado y su primer concurso en la gestión de ampliación. */
export async function completarGestionAmpliacionTx(tx: Tx, solicitudAltaId: string, codigosCreados: string[]) {
  const codigoCargo = codigosCreados[0]
  if (!codigoCargo) return
  const concurso = await tx.dimConcurso.findFirst({
    where: { codigoCargo },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  await tx.dimGestionConcurso.updateMany({
    where: { solicitudAltaId },
    data: { codigoCargo, ...(concurso ? { concursoId: concurso.id } : {}) },
  })
}
