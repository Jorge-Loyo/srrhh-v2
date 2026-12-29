// Salto a designación desde una orden de mérito (Etapa 2) sobre dim_*.
// Port de concursos-cph/omSalto.service.ts + omSaltoRevertir.ts (legacy, no se importan).
// Un concurso de cargo nuevo ya autorizado y todavía en etapa 1-2 puede designar directo a una persona de una
// OM vigente de la misma especialidad/puesto/escalafón: salta a "f-ifacs"; jurado, inscripción, examen y OM
// propia se dan por resueltos (no se copian ni inventan datos de esas etapas).
import pino from 'pino'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { TX_OPTS_LARGA } from '../../shared/txOpts.js'
import { crearNotificacion } from '../notificaciones/notificaciones.service.js'
import { dimAssertEtapa2Habilitada, recalcularDimConcursoCph } from './dim-recalcular.js'
import { getDimConcursoCphByIdService } from './dim-concursos-cph.service.js'
import { evaluarElegibilidadOm, puedeOfrecerOm, type MotivoNoOfrecerOm } from './dim-omElegibilidad.js'

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

const MENSAJE_NO_OFRECER: Record<MotivoNoOfrecerOm, string> = {
  solo_nuevo_cargo: 'El salto por orden de mérito solo aplica a concursos de cargo nuevo ya autorizados',
  sin_tipo_gestion: 'Guardá el tipo de gestión (centralizado o descentralizado) antes de usar un orden de mérito',
  concurso_finalizado: 'El concurso ya está finalizado',
  concurso_suspendido: 'El concurso está suspendido',
  etapa_avanzada: 'El concurso ya avanzó más allá de la Etapa 2',
  ya_resuelto: 'El concurso ya tiene una designación o un salto por orden de mérito',
  sin_especialidad: 'El concurso no tiene especialidad definida, no se puede buscar un orden de mérito',
}

const incluirDestino = {
  cph: { include: { codigoRegistroSolicitado: { select: { escalafonId: true } } } },
  especialidad: { select: { nombre: true } },
} as const

type DestinoDim = NonNullable<Awaited<ReturnType<typeof cargarDestino>>>

async function cargarDestino(db: Pick<typeof prisma, 'dimConcurso'>, id: string) {
  const d = await db.dimConcurso.findUnique({ where: { id }, include: incluirDestino })
  if (!d || d.tipo !== 'cph' || !d.cph) return null
  return { ...d, cph: d.cph }
}

// Escalafón del concurso: codigo de registro solicitado, o el del cargo, o el del código de registro del concurso.
async function escalafonesPorConcurso(
  db: Pick<typeof prisma, 'cargo' | 'codigoRegistro'>,
  concursos: { codigoCargo: string | null; codigoRegistro: string; solicitadoEscalafonId: string | null }[],
) {
  const codigos = [...new Set(concursos.map((c) => c.codigoCargo).filter((x): x is string => !!x))]
  const registros = [...new Set(concursos.map((c) => c.codigoRegistro))]
  const [cargos, regs] = await Promise.all([
    codigos.length ? db.cargo.findMany({ where: { codigo: { in: codigos } }, select: { codigo: true, escalafonId: true } }) : [],
    registros.length ? db.codigoRegistro.findMany({ where: { codigo: { in: registros } }, select: { codigo: true, escalafonId: true } }) : [],
  ])
  const porCargo = new Map(cargos.map((c) => [c.codigo, c.escalafonId]))
  const porReg = new Map(regs.map((r) => [r.codigo, r.escalafonId]))
  return (c: { codigoCargo: string | null; codigoRegistro: string; solicitadoEscalafonId: string | null }): string | null =>
    c.solicitadoEscalafonId ?? (c.codigoCargo ? porCargo.get(c.codigoCargo) : undefined) ?? porReg.get(c.codigoRegistro) ?? null
}

async function especialidadPuestoDestino(db: Pick<typeof prisma, 'cargo'>, d: DestinoDim) {
  const cargo = d.codigoCargo
    ? await db.cargo.findFirst({
        where: { codigo: d.codigoCargo },
        select: { literalPuesto: true, especialidadLegacy: true, especialidadPuesto: { select: { nombre: true } } },
      })
    : null
  return {
    especialidad: d.cph.especialidadSolicitada ?? d.especialidad?.nombre ?? cargo?.especialidadPuesto?.nombre ?? cargo?.especialidadLegacy ?? null,
    puesto: d.cph.puestoSolicitado ?? cargo?.literalPuesto ?? null,
  }
}

function paraOfrecer(d: DestinoDim, especialidad: string | null) {
  return {
    motivoOrigen: d.motivoOrigen,
    eeCreacion: d.eeCreacion,
    estado: d.estado,
    suspendido: d.cph.suspendido,
    subEstado: d.cph.subEstado,
    saltoOmAt: d.cph.saltoOmAt,
    resolucionDesignacion: d.cph.resolucionDesignacion,
    tipoGestion: d.cph.tipoGestion,
    especialidad,
  }
}

// ── GET /ordenes-merito-vigentes ────────────────────────────────────────────
// Pestaña "Órdenes de mérito": vigentes (o prorrogadas) con al menos un integrante disponible.
export async function listDimOrdenesMeritoVigentesService() {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const ordenes = await prisma.dimOrdenMeritoCph.findMany({
    where: {
      estado: { in: ['vigente', 'prorrogada'] },
      OR: [{ fechaVencimiento: { gte: hoy } }, { fechaProrroga: { gte: hoy } }],
    },
    orderBy: [{ fechaPublicacion: 'desc' }],
    include: {
      integrantes: { orderBy: { posicion: 'asc' } },
      concurso: {
        select: { concurso: { select: { codigoCargo: true, efector: true, efectorRel: { select: { nombre: true } } } } },
      },
    },
  })
  return ordenes
    .map((o) => ({ ...o, disponibles: o.integrantes.filter((i) => !i.designado && !i.anulado).length }))
    .filter((o) => o.disponibles > 0)
}

// ── GET /:id/om-disponibles ─────────────────────────────────────────────────
export async function listDimOmDisponiblesService(concursoId: string) {
  await dimAssertEtapa2Habilitada(concursoId)
  const destino = await cargarDestino(prisma, concursoId)
  if (!destino) throw AppError.notFound('Concurso CPH no encontrado')
  const { especialidad, puesto } = await especialidadPuestoDestino(prisma, destino)
  const tipoGestionDestino = destino.cph.tipoGestion ?? null
  const puede = puedeOfrecerOm(paraOfrecer(destino, especialidad))
  if (!puede.ok) return { habilitado: false, motivoNoHabilitado: puede.motivo, tipoGestionDestino, ordenes: [] }

  const hoy = new Date()
  const vigentes = await prisma.dimOrdenMeritoCph.findMany({
    where: { estado: { not: 'vencida' } },
    include: { integrantes: { orderBy: { posicion: 'asc' } } },
    orderBy: { fechaPublicacion: 'desc' },
  })
  const origenes = await prisma.dimConcursoCph.findMany({
    where: { concursoId: { in: [...new Set(vigentes.map((o) => o.concursoId))] } },
    select: {
      concursoId: true,
      tipoGestion: true,
      codigoRegistroSolicitado: { select: { escalafonId: true } },
      concurso: { select: { codigoCargo: true, codigoRegistro: true, efector: true } },
    },
  })
  const origenPorId = new Map(origenes.map((o) => [o.concursoId, o]))
  const escalafonDe = await escalafonesPorConcurso(prisma, [
    ...origenes.map((o) => ({ codigoCargo: o.concurso.codigoCargo, codigoRegistro: o.concurso.codigoRegistro, solicitadoEscalafonId: o.codigoRegistroSolicitado?.escalafonId ?? null })),
    { codigoCargo: destino.codigoCargo, codigoRegistro: destino.codigoRegistro, solicitadoEscalafonId: destino.cph.codigoRegistroSolicitado?.escalafonId ?? null },
  ])
  const escalafonDestino = escalafonDe({ codigoCargo: destino.codigoCargo, codigoRegistro: destino.codigoRegistro, solicitadoEscalafonId: destino.cph.codigoRegistroSolicitado?.escalafonId ?? null })

  const elegibles = vigentes.flatMap((o) => {
    const origen = origenPorId.get(o.concursoId)
    const ev = evaluarElegibilidadOm({
      om: o,
      destino: { concursoId, especialidad, puesto, tipoGestion: destino.cph.tipoGestion, hospitalId: destino.efector, escalafonId: escalafonDestino },
      origen: {
        tipoGestion: origen?.tipoGestion ?? null,
        hospitalId: origen?.concurso.efector ?? null,
        escalafonId: origen
          ? escalafonDe({ codigoCargo: origen.concurso.codigoCargo, codigoRegistro: origen.concurso.codigoRegistro, solicitadoEscalafonId: origen.codigoRegistroSolicitado?.escalafonId ?? null })
          : null,
      },
      hoy,
    })
    return ev.elegible ? [{ o, advertencias: ev.advertencias }] : []
  })

  // Una persona designada (sin anular) en OTRO concurso no se ofrece.
  const cuils = [...new Set(elegibles.flatMap((e) => e.o.integrantes.map((i) => i.cuil)))]
  const ocupados = cuils.length
    ? await prisma.dimOrdenMeritoIntegranteCph.findMany({
        where: { cuil: { in: cuils }, designado: true, anulado: false, concursoDesignadoId: { not: concursoId } },
        select: { cuil: true },
      })
    : []
  const cuilsOcupados = new Set(ocupados.map((x) => x.cuil))

  const ordenes = elegibles
    .map(({ o, advertencias }) => {
      const origen = origenPorId.get(o.concursoId)
      return {
        id: o.id,
        concursoOrigen: {
          id: o.concursoId,
          codigo: origen?.concurso.codigoCargo ?? null,
          tipoGestion: origen?.tipoGestion ?? null,
          hospital: { sigla: origen?.concurso.efector ?? null, nombre: origen?.concurso.efector ?? null },
        },
        especialidad: o.especialidad,
        puesto: o.puesto,
        expediente: o.expediente,
        fechaPublicacion: o.fechaPublicacion,
        vigenteHasta: o.fechaProrroga ?? o.fechaVencimiento,
        advertencias,
        integrantes: o.integrantes
          // Libres, o ya reservados a ESTE concurso.
          .filter((i) => !i.anulado && ((!i.designado && !cuilsOcupados.has(i.cuil)) || (i.designado && i.concursoDesignadoId === concursoId)))
          .map((i) => ({ id: i.id, posicion: i.posicion, apellidoNombre: i.apellidoNombre, cuil: i.cuil })),
      }
    })
    .filter((o) => o.integrantes.length > 0)
  return { habilitado: true, motivoNoHabilitado: null, tipoGestionDestino, ordenes }
}

// ── POST /:id/om/designar ───────────────────────────────────────────────────
export async function designarDimDesdeOmService(
  concursoId: string,
  integranteId: string,
  motivo: string | undefined,
  usuarioId: string | null,
) {
  void motivo
  void usuarioId
  await dimAssertEtapa2Habilitada(concursoId)
  const resultado = await prisma.$transaction(async (tx) => {
    // Lock de la fila: dos usuarios / doble clic se serializan acá.
    const bloqueada = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM dim_concurso_cph WHERE concurso_id = ${concursoId}::uuid FOR UPDATE`
    if (!bloqueada || bloqueada.length === 0) throw AppError.notFound('Concurso CPH no encontrado')
    const destino = await cargarDestino(tx, concursoId)
    if (!destino) throw AppError.notFound('Concurso CPH no encontrado')
    const { especialidad, puesto } = await especialidadPuestoDestino(tx, destino)
    const puede = puedeOfrecerOm(paraOfrecer(destino, especialidad))
    if (!puede.ok) throw AppError.conflict(MENSAJE_NO_OFRECER[puede.motivo!])

    const integrante = await tx.dimOrdenMeritoIntegranteCph.findUnique({
      where: { id: integranteId },
      include: {
        ordenMerito: {
          include: {
            concurso: {
              select: {
                concursoId: true,
                tipoGestion: true,
                codigoRegistroSolicitado: { select: { escalafonId: true } },
                concurso: { select: { codigoCargo: true, codigoRegistro: true, efector: true } },
              },
            },
          },
        },
      },
    })
    if (!integrante) throw AppError.notFound('Integrante de orden de mérito no encontrado')
    if (integrante.anulado) throw AppError.conflict('El integrante está anulado')
    const om = integrante.ordenMerito
    const origen = om.concurso
    const origenKey = { codigoCargo: origen.concurso.codigoCargo, codigoRegistro: origen.concurso.codigoRegistro, solicitadoEscalafonId: origen.codigoRegistroSolicitado?.escalafonId ?? null }
    const destinoKey = { codigoCargo: destino.codigoCargo, codigoRegistro: destino.codigoRegistro, solicitadoEscalafonId: destino.cph.codigoRegistroSolicitado?.escalafonId ?? null }
    const escalafonDe = await escalafonesPorConcurso(tx, [origenKey, destinoKey])
    const ev = evaluarElegibilidadOm({
      om,
      destino: { concursoId, especialidad, puesto, tipoGestion: destino.cph.tipoGestion, hospitalId: destino.efector, escalafonId: escalafonDe(destinoKey) },
      origen: { tipoGestion: origen.tipoGestion ?? null, hospitalId: origen.concurso.efector, escalafonId: escalafonDe(origenKey) },
      hoy: new Date(),
    })
    if (ev.elegible === false) {
      const msg = {
        propia: 'No se puede usar el orden de mérito del propio concurso',
        vencida: 'La orden de mérito de origen ya no está vigente',
        especialidad_puesto: 'La orden de mérito no es compatible: especialidad o puesto distinto',
        escalafon: 'La orden de mérito no es compatible: pertenece a otra carrera (escalafón)',
      }[ev.motivo]
      throw AppError.conflict(msg)
    }
    // Reserva vieja de OTRO integrante: se libera primero.
    const otraReserva = await tx.dimOrdenMeritoIntegranteCph.findFirst({
      where: { concursoDesignadoId: concursoId, designado: true, anulado: false, id: { not: integranteId } },
      select: { id: true },
    })
    if (otraReserva) {
      throw AppError.conflict('El concurso ya tiene reservada a otra persona de un orden de mérito: liberá esa reserva antes')
    }
    // Reclamo atómico del integrante.
    const reclamo = await tx.dimOrdenMeritoIntegranteCph.updateMany({
      where: { id: integranteId, designado: false, anulado: false },
      data: { designado: true, concursoDesignadoId: concursoId },
    })
    const yaEraDeEsteConcurso = integrante.designado && integrante.concursoDesignadoId === concursoId
    if (reclamo.count === 0 && !yaEraDeEsteConcurso) throw AppError.conflict('La persona ya fue designada en otro concurso')
    // La misma persona (CUIL) no puede estar designada en otro concurso.
    const mismoCuil = await tx.dimOrdenMeritoIntegranteCph.findFirst({
      where: { cuil: integrante.cuil, designado: true, anulado: false, id: { not: integranteId }, concursoDesignadoId: { not: concursoId } },
      select: { id: true },
    })
    if (mismoCuil) throw AppError.conflict('La persona ya fue designada en otro concurso')

    // Persona del padrón (por vínculo o por CUIL) o, si no está, referencia por CUIL/nombre.
    const persona = integrante.personaId
      ? { id: integrante.personaId }
      : await tx.persona.findUnique({ where: { cuil: integrante.cuil }, select: { id: true } })
    const personaData = persona
      ? { personaDesignadaId: persona.id, designadoRefCuil: null, designadoRefNombre: null, designadoRefIdSialRol: null }
      : { personaDesignadaId: null, designadoRefCuil: integrante.cuil.slice(0, 11), designadoRefNombre: integrante.apellidoNombre.slice(0, 200), designadoRefIdSialRol: null }
    // Salto: sub-estado recalculado con saltoOmAt (sin tocar jurado/inscripción/examen/OM/IFACS/INSAL).
    await recalcularDimConcursoCph(tx, concursoId, { saltoOmAt: new Date(), saltoOmIntegranteId: integranteId, ...personaData })
    return { cargoCodigo: destino.codigoCargo ?? concursoId.slice(0, 8), apellidoNombre: integrante.apellidoNombre }
  }, TX_OPTS_LARGA)

  // Aviso post-commit: si falla, se loguea y el salto queda hecho.
  try {
    await crearNotificacion({
      tipo: 'autorizacion_resuelta',
      rolSlug: 'concursales_cph',
      titulo: `Designación desde orden de mérito — ${resultado.cargoCodigo}`,
      mensaje: `${resultado.apellidoNombre} fue designado/a en el cargo ${resultado.cargoCodigo} desde un orden de mérito existente. El concurso pasó a f-ifacs.`,
      origenTipo: 'dim_concurso',
      origenId: concursoId,
      origenKey: `designacion_om_dim:${concursoId}:${integranteId}`,
    })
  } catch (err) {
    logger.error({ err, concursoId, integranteId }, 'designar desde OM (dim): falló el aviso (el salto NO se revierte)')
  }
  return getDimConcursoCphByIdService(concursoId)
}

// ── Reverso del salto (lo usarán liberar/rechazar de etapas 3-4) ────────────
/**
 * Si el destino saltó usando ESTE integrante, deshace el salto (saltoOmAt/saltoOmIntegranteId a null, limpia la
 * persona designada que puso el salto) y recalcula. Si no hay salto con ese integrante devuelve false.
 * Se llama dentro de la tx del caller.
 */
export async function revertirDimSaltoOm(
  tx: Parameters<typeof recalcularDimConcursoCph>[0],
  destinoId: string | null | undefined,
  integranteId: string,
): Promise<boolean> {
  if (!destinoId) return false
  const destino = await tx.dimConcursoCph.findUnique({ where: { concursoId: destinoId } })
  if (!destino || destino.saltoOmIntegranteId !== integranteId) return false
  const integrante = await tx.dimOrdenMeritoIntegranteCph.findUnique({ where: { id: integranteId }, select: { personaId: true, cuil: true } })
  const limpiaPersona = !!integrante?.personaId && destino.personaDesignadaId === integrante.personaId
  const limpiaRef = !!integrante && destino.designadoRefCuil === integrante.cuil
  await recalcularDimConcursoCph(tx, destinoId, {
    saltoOmAt: null,
    saltoOmIntegranteId: null,
    ...(limpiaPersona && { personaDesignadaId: null }),
    ...(limpiaRef && { designadoRefCuil: null, designadoRefNombre: null }),
  })
  return true
}
