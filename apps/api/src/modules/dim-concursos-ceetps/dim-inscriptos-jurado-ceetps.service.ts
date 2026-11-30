import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { DimInscriptoCeetpsBody, DimInscriptoCeePatchBody, DimMiembroJuradoCeetpsBody } from './dim-concursos-ceetps.schema.js'

async function assertConcursoCeetps(concursoId: string) {
  const c = await prisma.dimConcurso.findUnique({ where: { id: concursoId }, select: { tipo: true, estado: true } })
  if (!c || c.tipo !== 'ceetps') throw AppError.notFound('Concurso CEETPS no encontrado')
  if (c.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  return c
}

// ─── Inscriptos ───────────────────────────────────────────────────────────────

export async function listDimInscriptosCeetpsService(concursoId: string) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimInscriptoCeetps.findMany({
    where: { concursoId },
    orderBy: [{ ordenMerito: { nulls: 'last', sort: 'asc' } }, { apellido: 'asc' }],
  })
}

export async function createDimInscriptoCeetpsService(concursoId: string, body: DimInscriptoCeetpsBody) {
  await assertConcursoCeetps(concursoId)
  let personaId: string | undefined
  if (body.cuil) {
    const cuil = body.cuil.replace(/\D/g, '')
    const persona = await prisma.persona.findUnique({ where: { cuil }, select: { id: true } })
    if (persona) personaId = persona.id
  }
  return prisma.dimInscriptoCeetps.create({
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

export async function updateDimInscriptoCeetpsService(concursoId: string, inscriptoId: string, body: DimInscriptoCeePatchBody) {
  await assertConcursoCeetps(concursoId)
  const inscripto = await prisma.dimInscriptoCeetps.findUnique({ where: { id: inscriptoId } })
  if (!inscripto || inscripto.concursoId !== concursoId) throw AppError.notFound('Inscripto no encontrado')
  return prisma.dimInscriptoCeetps.update({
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

export async function deleteDimInscriptoCeetpsService(concursoId: string, inscriptoId: string) {
  await assertConcursoCeetps(concursoId)
  const inscripto = await prisma.dimInscriptoCeetps.findUnique({ where: { id: inscriptoId } })
  if (!inscripto || inscripto.concursoId !== concursoId) throw AppError.notFound('Inscripto no encontrado')
  return prisma.dimInscriptoCeetps.delete({ where: { id: inscriptoId } })
}

export async function cerrarInscripcionDimCeetpsService(concursoId: string, body: { fechaInscDesde?: string; fechaInscHasta?: string }) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimConcursoCeetps.update({
    where: { concursoId },
    data: {
      inscripcionCerrada: true,
      ...(body.fechaInscDesde && { fechaInscDesde: new Date(body.fechaInscDesde) }),
      ...(body.fechaInscHasta && { fechaInscHasta: new Date(body.fechaInscHasta) }),
    },
  })
}

export async function reabrirInscripcionDimCeetpsService(concursoId: string) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimConcursoCeetps.update({ where: { concursoId }, data: { inscripcionCerrada: false } })
}

export async function confirmarOrdenMeritoDimCeetpsService(concursoId: string) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimConcursoCeetps.update({
    where: { concursoId },
    data: { ordenMeritoConfirmado: true, fechaOrdenMerito: new Date() },
  })
}

export async function revertirOrdenMeritoDimCeetpsService(concursoId: string) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimConcursoCeetps.update({ where: { concursoId }, data: { ordenMeritoConfirmado: false } })
}

// ─── Jurado manual ────────────────────────────────────────────────────────────

export async function listDimJuradoCeetpsService(concursoId: string) {
  await assertConcursoCeetps(concursoId)
  return prisma.dimMiembroJuradoCeetps.findMany({
    where: { concursoId },
    orderBy: [{ rol: 'asc' }, { orden: 'asc' }],
  })
}

export async function addDimMiembroJuradoCeetpsService(concursoId: string, body: DimMiembroJuradoCeetpsBody) {
  await assertConcursoCeetps(concursoId)
  let personaId: string | undefined
  if (body.personaId) {
    const persona = await prisma.persona.findUnique({ where: { id: body.personaId }, select: { id: true } })
    if (!persona) throw AppError.notFound('Persona no encontrada')
    personaId = persona.id
  }
  return prisma.dimMiembroJuradoCeetps.create({
    data: {
      concursoId,
      ...(personaId && { personaId }),
      rol: body.rol,
      orden: body.orden,
      apellidoNombre: body.apellidoNombre,
      cuil: body.cuil,
      especialidad: body.especialidad ?? null,
      observaciones: body.observaciones ?? null,
    },
  })
}

export async function deleteDimMiembroJuradoCeetpsService(concursoId: string, miembroId: string) {
  await assertConcursoCeetps(concursoId)
  const miembro = await prisma.dimMiembroJuradoCeetps.findUnique({ where: { id: miembroId } })
  if (!miembro || miembro.concursoId !== concursoId) throw AppError.notFound('Miembro de jurado no encontrado')
  return prisma.dimMiembroJuradoCeetps.delete({ where: { id: miembroId } })
}
