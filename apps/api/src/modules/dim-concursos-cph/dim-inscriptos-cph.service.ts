import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { DimInscriptoBody, DimInscriptoPatchBody } from './dim-concursos-cph.schema.js'

async function assertConcursoCph(concursoId: string) {
  const c = await prisma.dimConcurso.findUnique({ where: { id: concursoId }, select: { tipo: true, estado: true } })
  if (!c || c.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  if (c.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  return c
}

export async function listDimInscriptosCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimInscriptoCph.findMany({
    where: { concursoId },
    orderBy: [{ ordenMerito: { nulls: 'last', sort: 'asc' } }, { apellido: 'asc' }],
  })
}

export async function createDimInscriptoCphService(concursoId: string, body: DimInscriptoBody) {
  await assertConcursoCph(concursoId)
  // Vincular persona si viene cuil y existe
  let personaId: string | undefined
  if (body.cuil) {
    const cuil = body.cuil.replace(/\D/g, '')
    const persona = await prisma.persona.findUnique({ where: { cuil }, select: { id: true } })
    if (persona) personaId = persona.id
  }
  return prisma.dimInscriptoCph.create({
    data: {
      concursoId,
      ...(personaId && { personaId }),
      apellido: body.apellido,
      nombre: body.nombre,
      dni: body.dni ?? null,
      cuil: body.cuil ?? null,
      sexo: body.sexo ?? null,
      fechaNacimiento: body.fechaNacimiento ? new Date(body.fechaNacimiento) : null,
      nacionalidad: body.nacionalidad ?? null,
      telefono: body.telefono ?? null,
      email: body.email ?? null,
      titulo: body.titulo ?? null,
      matricula: body.matricula ?? null,
      especialidad: body.especialidad ?? null,
      observaciones: body.observaciones ?? null,
    },
  })
}

export async function updateDimInscriptoCphService(concursoId: string, inscriptoId: string, body: DimInscriptoPatchBody) {
  await assertConcursoCph(concursoId)
  const inscripto = await prisma.dimInscriptoCph.findUnique({ where: { id: inscriptoId } })
  if (!inscripto || inscripto.concursoId !== concursoId) throw AppError.notFound('Inscripto no encontrado')
  return prisma.dimInscriptoCph.update({
    where: { id: inscriptoId },
    data: {
      ...(body.apellido !== undefined && { apellido: body.apellido }),
      ...(body.nombre !== undefined && { nombre: body.nombre }),
      ...(body.dni !== undefined && { dni: body.dni }),
      ...(body.cuil !== undefined && { cuil: body.cuil }),
      ...(body.especialidad !== undefined && { especialidad: body.especialidad }),
      ...(body.presentoExamen !== undefined && { presentoExamen: body.presentoExamen }),
      ...(body.nota !== undefined && { nota: body.nota }),
      ...(body.ordenMerito !== undefined && { ordenMerito: body.ordenMerito }),
      ...(body.observaciones !== undefined && { observaciones: body.observaciones }),
    },
  })
}

export async function deleteDimInscriptoCphService(concursoId: string, inscriptoId: string) {
  await assertConcursoCph(concursoId)
  const inscripto = await prisma.dimInscriptoCph.findUnique({ where: { id: inscriptoId } })
  if (!inscripto || inscripto.concursoId !== concursoId) throw AppError.notFound('Inscripto no encontrado')
  return prisma.dimInscriptoCph.delete({ where: { id: inscriptoId } })
}

export async function cerrarInscripcionDimCphService(concursoId: string, body: { fechaInscDesde?: string; fechaInscHasta?: string }) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({
    where: { concursoId },
    data: {
      inscripcionCerrada: true,
      ...(body.fechaInscDesde && { fechaInscDesde: new Date(body.fechaInscDesde) }),
      ...(body.fechaInscHasta && { fechaInscHasta: new Date(body.fechaInscHasta) }),
    },
  })
}

export async function reabrirInscripcionDimCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({ where: { concursoId }, data: { inscripcionCerrada: false } })
}

export async function publicarExamenDimCphService(concursoId: string, fechaExamen?: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({
    where: { concursoId },
    data: { ...(fechaExamen && { fechaExamen: new Date(fechaExamen) }) },
  })
}

export async function confirmarPresentadosDimCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({ where: { concursoId }, data: { presentadosConfirmados: true } })
}

export async function revertirPresentadosDimCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({ where: { concursoId }, data: { presentadosConfirmados: false } })
}

export async function confirmarOrdenMeritoDimCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({
    where: { concursoId },
    data: { ordenMeritoConfirmado: true, fechaOrdenMerito: new Date() },
  })
}

export async function revertirOrdenMeritoDimCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimConcursoCph.update({ where: { concursoId }, data: { ordenMeritoConfirmado: false } })
}
