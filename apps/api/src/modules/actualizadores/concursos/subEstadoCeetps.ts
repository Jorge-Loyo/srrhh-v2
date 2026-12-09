// CEETPS: el sub-estado no viene en el Excel (la columna ESTADO CONCURSO es la etapa y SUB ESTADO está vacía).
// Se calcula con los datos cargados del concurso (calcDimConcursoCeetps), igual que al guardar desde el sistema.
// CPH no pasa por acá: su sub-estado sí viene en el Excel y se usa tal cual.
import { calcDimConcursoCeetps } from '../../dim-concursos-ceetps/dim-concursosCeetps.calc.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function recalcularSubEstadoCeetpsTx(tx: any, concursoIds: string[]): Promise<number> {
  if (!concursoIds.length) return 0
  const filas = await tx.dimConcursoCeetps.findMany({
    where: { concursoId: { in: concursoIds } },
    include: { concurso: { select: { estado: true, eeBaja: true, eeConcurso: true } } },
  })
  let cambiados = 0
  for (const h of filas) {
    const { subEstado } = calcDimConcursoCeetps({
      ...h,
      suspendido: h.concurso.estado === 'suspendido',
      eeBaja: h.concurso.eeBaja,
      eeConcurso: h.concurso.eeConcurso ?? h.expedienteConcurso ?? null,
    })
    if (subEstado !== h.subEstado) {
      await tx.dimConcursoCeetps.update({ where: { concursoId: h.concursoId }, data: { subEstado } })
      cambiados++
    }
  }
  return cambiados
}
