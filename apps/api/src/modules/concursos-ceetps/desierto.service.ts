// Declarar desierto en CEETPS: espejo de declararDesiertoDimCphService (CPH), 21/12/2026.
// Se archiva la ronda en dim_concurso_desierto y el concurso arranca otra limpia (etapa 1, k-desierto).
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { DIM_MENSAJE_BLOQUEO_ETAPA_2, dimEsNuevoCargoSinAutorizar } from '../../dominio/concursos/dim-autorizacionNuevoCargo.js'
import { cargarCeetpsDimEditable } from './dim/ceetpsDim.js'
import { respuestaModulo } from './dim/respuestaModulo.js'
import { armarArchivoRonda, limpiezaRonda, type DeclararDesiertoDatos } from './desierto.ronda.js'

export async function declararDesiertoCeetpsService(id: string, body: DeclararDesiertoDatos, usuarioId: string) {
  const c = await cargarCeetpsDimEditable(prisma, id) // 404 / 409 (finalizado, desierto, etapa 1)
  // Hermano de una división 1 → 2: jurado e inscriptos son los del principal, no hay ronda propia que archivar.
  if (c.concursoPrincipalId) {
    throw AppError.conflict('Este concurso comparte jurado e inscriptos con el principal: se declara desierto desde el principal.')
  }
  if (dimEsNuevoCargoSinAutorizar(c)) throw AppError.conflict(DIM_MENSAJE_BLOQUEO_ETAPA_2)

  await prisma.$transaction(async (tx) => {
    const nroRonda = (await tx.dimConcursoDesierto.count({ where: { concursoId: id } })) + 1
    const inscriptos = await tx.dimInscriptoCeetps.findMany({ where: { concursoId: id } })
    const jurado = await tx.dimMiembroJuradoCeetps.findMany({ where: { concursoId: id } })

    // Primero el archivo: si falla, no se borra nada.
    await tx.dimConcursoDesierto.create({ data: armarArchivoRonda(c.ceetps, inscriptos, jurado, body, nroRonda, usuarioId) })
    await tx.dimConcursoCeetps.update({ where: { concursoId: id }, data: limpiezaRonda(body) })
    await tx.dimInscriptoCeetps.deleteMany({ where: { concursoId: id } })
    await tx.dimMiembroJuradoCeetps.deleteMany({ where: { concursoId: id } })
    // q-desierto en CPH = no iniciado, etapa 1 (no es un concurso cancelado).
    await tx.dimConcurso.update({ where: { id }, data: { estado: 'no_iniciado', etapa: 1 } })
  })
  return respuestaModulo(id)
}
