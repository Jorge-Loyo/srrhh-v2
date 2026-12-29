import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { esConduccionPorPrefijo, esConduccionPorLiteral } from '../../shared/codigoCargo.js'
import type { DimGenerarSorteoJuradoBody } from '../../dominio/concursos/dim-concursos-cph.schema.js'
import { dimAssertEtapa2Habilitada, recalcularDimConcursoCph } from './dim-recalcular.js'
import {
  REGLAS_CENTRALIZADO,
  REGLAS_POF,
  REGLAS_POU,
  armarPoolCascada,
  hashSemilla,
  modalidadDeCargo,
  mulberry32,
  norm,
  obtenerCandidatos,
  sortearJurado,
  type ModalidadCargo,
} from './dim-sorteoJurado.reglas.js'

const incluirMiembros = { miembros: { orderBy: { orden: 'asc' as const } } }

export async function getDimJuradoVigenteService(concursoId: string) {
  return prisma.dimSorteoJuradoCph.findFirst({
    where: { concursoId },
    orderBy: { createdAt: 'desc' },
    include: incluirMiembros,
  })
}

export async function generarDimSorteoJuradoService(
  concursoId: string,
  body: DimGenerarSorteoJuradoBody,
  usuarioId: string | null,
) {
  await dimAssertEtapa2Habilitada(concursoId)
  const concurso = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    include: { cph: { include: { codigoRegistroSolicitado: true } }, especialidad: { select: { nombre: true } } },
  })
  if (!concurso || concurso.tipo !== 'cph' || !concurso.cph) throw AppError.notFound('Concurso CPH no encontrado')
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  const cph = concurso.cph
  // El tipo de gestión define qué reglas de elegibilidad se aplican.
  if (!cph.tipoGestion) {
    throw AppError.conflict('El concurso no tiene definido el Tipo de gestión — es requerido antes de sortear el jurado.')
  }
  const confirmado = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId, confirmado: true }, select: { id: true } })
  if (confirmado) {
    throw AppError.conflict('El sorteo de jurado ya fue confirmado. Cancelá la confirmación para volver a sortear.')
  }

  // Cargo, hospital y escalafón (profesión) del concurso.
  const cargo = concurso.codigoCargo
    ? await prisma.cargo.findFirst({ where: { codigo: concurso.codigoCargo }, include: { especialidadPuesto: true, escalafon: true } })
    : null
  const codigoReg = cph.codigoRegistroSolicitado
    ? null
    : await prisma.codigoRegistro.findUnique({ where: { codigo: concurso.codigoRegistro }, select: { escalafonId: true } })
  const escalafonId = cph.codigoRegistroSolicitado?.escalafonId ?? cargo?.escalafonId ?? codigoReg?.escalafonId ?? null
  if (!escalafonId) {
    throw AppError.conflict('No se pudo determinar la profesión (escalafón) del concurso para buscar el jurado')
  }
  const hospital = await prisma.hospital.findUnique({ where: { sigla: concurso.efector }, select: { id: true, nombre: true, sigla: true } })
  if (!hospital) throw AppError.conflict(`No se encontró el hospital del efector ${concurso.efector}`)

  const esCentralizado = cph.tipoGestion === 'centralizado'
  // Cargo a concursar de conducción: regla única de sistema, igual que el centralizado.
  const puestoConcursado = cph.puestoSolicitado ?? cargo?.literalPuesto ?? null
  const esCargoConduccion = esConduccionPorPrefijo(concurso.codigoCargo) || esConduccionPorLiteral(puestoConcursado)
  const usaReglaUnicaSistema = esCentralizado || esCargoConduccion

  const especialidadConcurso =
    cph.especialidadSolicitada ?? concurso.especialidad?.nombre ?? cargo?.especialidadPuesto?.nombre ?? cargo?.especialidadLegacy ?? null
  const especialidadesAdicionales = body.especialidadesAdicionales ?? []
  const especialidadesConcurso = [especialidadConcurso, ...especialidadesAdicionales]
  if (esCargoConduccion && !especialidadConcurso && especialidadesAdicionales.length === 0) {
    throw AppError.badRequest(
      'El cargo a concursar es de conducción y no tiene especialidad asociada. Cargá al menos una especialidad adicional (máximo 3) para poder buscar el jurado.',
    )
  }
  if (!especialidadesConcurso.some((e) => norm(e) !== '')) {
    throw AppError.badRequest('Se necesita al menos una especialidad para buscar el jurado. Cargá una especialidad adicional.')
  }

  const modalidadConcurso: ModalidadCargo | null = usaReglaUnicaSistema ? null : modalidadDeCargo(cargo?.literalPuesto ?? puestoConcursado)
  const reglasOrden = usaReglaUnicaSistema ? REGLAS_CENTRALIZADO : modalidadConcurso === 'pou' ? REGLAS_POU : REGLAS_POF

  const candidatos = await obtenerCandidatos({
    escalafonId,
    hospitalIdConcurso: hospital.id,
    modalidadConcurso,
    especialidadesConcurso,
    antiguedadMinimaAnios: body.antiguedadMinimaAnios,
    excluirPersonaIds: cph.personaDesignadaId ? [cph.personaDesignadaId] : [],
  })
  if (candidatos.length === 0) {
    throw AppError.conflict(
      'No se encontraron candidatos elegibles para el jurado (misma profesión, cargo activo y alguna de las reglas de conducción/antigüedad).',
    )
  }
  const total = body.cantTitulares + body.cantSuplentes
  const { pool, reglaUsada, porRegla } = armarPoolCascada(candidatos, total, reglasOrden)
  const semilla = body.semilla ?? Math.random().toString(36).slice(2, 14)
  const miembros = sortearJurado(pool, body.cantTitulares, body.cantSuplentes, mulberry32(hashSemilla(semilla)), reglasOrden, esCargoConduccion)
  const titulares = miembros.filter((m) => m.rol === 'titular')
  const suplentes = miembros.filter((m) => m.rol === 'suplente')

  const hayHospital = miembros.some((m) => m.ambito === 'hospital')
  const haySistema = miembros.some((m) => m.ambito === 'sistema')
  const ambito = hayHospital && haySistema ? 'mixto' : haySistema ? 'sistema' : 'hospital'

  const avisos: string[] = []
  if (pool.length < total) {
    avisos.push(`Solo se encontraron ${pool.length} candidatos elegibles para ${total} jurados requeridos (${body.cantTitulares} titulares + ${body.cantSuplentes} suplentes).`)
  }
  if (titulares.length < body.cantTitulares) avisos.push(`Titulares incompletos: ${titulares.length} de ${body.cantTitulares}.`)
  if (suplentes.length < body.cantSuplentes) avisos.push(`Suplentes incompletos: ${suplentes.length} de ${body.cantSuplentes}.`)
  const observaciones = [body.observaciones?.trim(), avisos.join(' ')].filter(Boolean).join(' — ') || null

  const criterios = {
    cantTitulares: body.cantTitulares,
    cantSuplentes: body.cantSuplentes,
    antiguedadMinimaAnios: body.antiguedadMinimaAnios,
    escalafonId,
    escalafonNombre: cargo?.escalafon?.nombre ?? null,
    hospitalId: hospital.id,
    hospitalNombre: hospital.nombre ?? hospital.sigla,
    especialidadConcurso,
    especialidadesAdicionales,
    expedienteEspecialidades: body.expedienteEspecialidades ?? null,
    tipoGestion: cph.tipoGestion,
    modalidadConcurso,
    cargoConcursadoEsConduccion: esCargoConduccion,
    totalCandidatos: pool.length,
    candidatosMismoHospital: pool.filter((c) => c.esMismoHospital).length,
    reglaUsada,
    candidatosPorRegla: porRegla,
  }

  // Generar NO fija la fecha de sorteo del concurso ni avanza el sub-estado: eso ocurre al confirmar.
  return prisma.$transaction(async (tx) => {
    await tx.dimSorteoJuradoCph.deleteMany({ where: { concursoId, confirmado: false } })
    const sorteo = await tx.dimSorteoJuradoCph.create({
      data: {
        concursoId,
        fechaSorteo: new Date(),
        semilla,
        criterios,
        ambito,
        observaciones,
        generadoPorId: usuarioId,
      },
    })
    await tx.dimMiembroJuradoCph.createMany({
      data: miembros.map((m, i) => ({
        sorteoId: sorteo.id,
        personaId: m.personaId,
        rol: m.rol,
        orden: i + 1,
        apellidoNombre: m.apellidoNombre,
        cuil: m.cuil,
        hospitalId: m.hospitalId,
        hospitalNombre: m.hospitalNombre,
        puesto: m.puesto,
        reparticion: m.reparticion,
        especialidad: m.especialidad,
        ambito: m.ambito,
        reglaAplicada: m.reglaAplicada,
        cumpleEspecialidad: m.cumpleEspecialidad,
        esConduccion: m.esConduccion,
        antiguedadAnios: m.antiguedadAnios,
      })),
    })
    return tx.dimSorteoJuradoCph.findUnique({ where: { id: sorteo.id }, include: incluirMiembros })
  })
}

export async function confirmarDimSorteoService(concursoId: string, usuarioId: string | null) {
  await dimAssertEtapa2Habilitada(concursoId)
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo para este concurso')
  if (sorteo.confirmado) throw AppError.conflict('El sorteo ya está confirmado')
  return prisma.$transaction(async (tx) => {
    const confirmado = await tx.dimSorteoJuradoCph.update({
      where: { id: sorteo.id },
      data: { confirmado: true, confirmadoAt: new Date(), confirmadoPorId: usuarioId },
      include: incluirMiembros,
    })
    // Confirmar registra la fecha de sorteo en el concurso y avanza el sub-estado a "b-sorteo jur".
    await recalcularDimConcursoCph(tx, concursoId, { sorteoJurado: sorteo.fechaSorteo })
    return confirmado
  })
}

export async function revertirConfirmacionDimSorteoService(concursoId: string) {
  await dimAssertEtapa2Habilitada(concursoId)
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo para este concurso')
  if (!sorteo.confirmado) throw AppError.conflict('El sorteo no está confirmado')
  return prisma.$transaction(async (tx) => {
    const revertido = await tx.dimSorteoJuradoCph.update({
      where: { id: sorteo.id },
      data: { confirmado: false, confirmadoAt: null, confirmadoPorId: null },
      include: incluirMiembros,
    })
    await recalcularDimConcursoCph(tx, concursoId, { sorteoJurado: null })
    return revertido
  })
}

export async function cancelarDimSorteoService(concursoId: string) {
  await dimAssertEtapa2Habilitada(concursoId)
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId, confirmado: false }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo borrador para cancelar')
  await prisma.$transaction(async (tx) => {
    await tx.dimSorteoJuradoCph.delete({ where: { id: sorteo.id } })
    const quedan = await tx.dimSorteoJuradoCph.count({ where: { concursoId } })
    if (quedan === 0) await recalcularDimConcursoCph(tx, concursoId, { sorteoJurado: null })
  })
  return { ok: true }
}

// Actas CONFIRMADAS con flag `vigente` (fechaSorteo dentro de los últimos 6 meses). Las vigentes se pueden reutilizar.
export async function listDimJuradosVigentesService() {
  const limiteVigencia = new Date()
  limiteVigencia.setMonth(limiteVigencia.getMonth() - 6)
  const actas = await prisma.dimSorteoJuradoCph.findMany({
    where: { confirmado: true },
    orderBy: [{ fechaSorteo: 'desc' }],
    include: {
      miembros: { orderBy: { orden: 'asc' } },
      concurso: {
        select: {
          concursoId: true,
          especialidadSolicitada: true,
          concurso: { select: { codigoCargo: true, efector: true, efectorRel: { select: { nombre: true } }, especialidad: { select: { nombre: true } } } },
        },
      },
    },
  })
  return actas.map((a) => {
    const venc = new Date(a.fechaSorteo)
    venc.setMonth(venc.getMonth() + 6)
    return { ...a, fechaVencimiento: venc, vigente: a.fechaSorteo >= limiteVigencia }
  })
}

// Copia los miembros de un acta confirmada y vigente a un borrador del concurso destino (mismo escalafón y especialidad).
export async function reutilizarDimJuradoService(concursoId: string, sorteoOrigenId: string, usuarioId: string | null) {
  await dimAssertEtapa2Habilitada(concursoId)
  const destino = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    include: { cph: { include: { codigoRegistroSolicitado: true } }, especialidad: { select: { nombre: true } } },
  })
  if (!destino || destino.tipo !== 'cph' || !destino.cph) throw AppError.notFound('Concurso CPH no encontrado')
  if (destino.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  const yaConfirmado = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId, confirmado: true }, select: { id: true } })
  if (yaConfirmado) {
    throw AppError.conflict('El sorteo de jurado ya fue confirmado. Cancelá la confirmación para reutilizar otro jurado.')
  }
  const origen = await prisma.dimSorteoJuradoCph.findUnique({
    where: { id: sorteoOrigenId },
    include: { miembros: { orderBy: { orden: 'asc' } } },
  })
  if (!origen) throw AppError.notFound('Jurado de origen no encontrado')
  if (!origen.confirmado) throw AppError.conflict('Solo se pueden reutilizar jurados confirmados')
  const limite = new Date()
  limite.setMonth(limite.getMonth() - 6)
  if (origen.fechaSorteo < limite) throw AppError.conflict('El jurado de origen ya no está vigente (más de 6 meses)')

  const cargo = destino.codigoCargo
    ? await prisma.cargo.findFirst({ where: { codigo: destino.codigoCargo }, include: { especialidadPuesto: true } })
    : null
  const codigoReg = destino.cph.codigoRegistroSolicitado
    ? null
    : await prisma.codigoRegistro.findUnique({ where: { codigo: destino.codigoRegistro }, select: { escalafonId: true } })
  const escalafonDestino = destino.cph.codigoRegistroSolicitado?.escalafonId ?? cargo?.escalafonId ?? codigoReg?.escalafonId ?? null
  const especialidadDestino =
    destino.cph.especialidadSolicitada ?? destino.especialidad?.nombre ?? cargo?.especialidadPuesto?.nombre ?? cargo?.especialidadLegacy ?? null
  const criteriosOrigen = origen.criterios as { escalafonId?: string; especialidadConcurso?: string | null }
  if (criteriosOrigen.escalafonId && criteriosOrigen.escalafonId !== escalafonDestino) {
    throw AppError.conflict('El jurado de origen no es compatible: escalafón distinto')
  }
  if (norm(criteriosOrigen.especialidadConcurso) !== norm(especialidadDestino)) {
    throw AppError.conflict('El jurado de origen no es compatible: especialidad distinta')
  }

  const criterios = {
    ...(origen.criterios as object),
    reutilizadoDe: sorteoOrigenId,
    reutilizadoDeConcursoId: origen.concursoId,
  }
  return prisma.$transaction(async (tx) => {
    await tx.dimSorteoJuradoCph.deleteMany({ where: { concursoId, confirmado: false } })
    const nuevo = await tx.dimSorteoJuradoCph.create({
      data: {
        concursoId,
        fechaSorteo: new Date(),
        semilla: origen.semilla,
        criterios,
        ambito: origen.ambito,
        observaciones: `Jurado reutilizado del concurso ${origen.concursoId}`,
        generadoPorId: usuarioId,
      },
    })
    await tx.dimMiembroJuradoCph.createMany({
      data: origen.miembros.map((m) => ({
        sorteoId: nuevo.id,
        personaId: m.personaId,
        rol: m.rol,
        orden: m.orden,
        apellidoNombre: m.apellidoNombre,
        cuil: m.cuil,
        hospitalId: m.hospitalId,
        hospitalNombre: m.hospitalNombre,
        puesto: m.puesto,
        reparticion: m.reparticion,
        especialidad: m.especialidad,
        ambito: m.ambito,
        reglaAplicada: m.reglaAplicada,
        cumpleEspecialidad: m.cumpleEspecialidad,
        esConduccion: m.esConduccion,
        antiguedadAnios: m.antiguedadAnios,
      })),
    })
    return tx.dimSorteoJuradoCph.findUnique({ where: { id: nuevo.id }, include: incluirMiembros })
  })
}
