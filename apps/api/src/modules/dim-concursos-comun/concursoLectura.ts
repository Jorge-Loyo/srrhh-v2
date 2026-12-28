import type { Prisma, PrismaClient } from '@prisma/client'
import { AppError } from '../../shared/errors/AppError.js'
import type { TipoConcursoDim } from './etapa1.core.js'

export const includeConcurso = {
  efectorRel: { select: { sigla: true, nombre: true } },
  tipoCargo: { select: { id: true, nombre: true, codigoRegistro: true } },
  especialidad: { select: { id: true, nombre: true, tipoCargoid: true } },
  cph: true,
  ceetps: true,
} satisfies Prisma.DimConcursoInclude

export type ConcursoCompleto = Prisma.DimConcursoGetPayload<{ include: typeof includeConcurso }>

type DbLectura = Pick<PrismaClient, 'dimConcurso' | 'dimConcursoCph' | 'dimConcursoCeetps' | 'dimEfectores' | 'dimTiposCargos' | 'dimEspecialidades'>

/**
 * El concurso con las mismas relaciones que `includeConcurso`, pero pedidas en paralelo: con include, Prisma hace
 * una consulta por relación una detrás de otra (6 viajes a Neon, ~2 s desde fuera de EE. UU.). Solo para leer:
 * las escrituras siguen con cargarConcurso dentro de su transacción.
 */
export async function cargarConcursoLectura(db: DbLectura, tipo: TipoConcursoDim, id: string): Promise<ConcursoCompleto> {
  const [c, cph, ceetps] = await Promise.all([
    db.dimConcurso.findUnique({ where: { id } }),
    db.dimConcursoCph.findUnique({ where: { concursoId: id } }),
    db.dimConcursoCeetps.findUnique({ where: { concursoId: id } }),
  ])
  if (!c || c.tipo !== tipo) throw AppError.notFound(`Concurso ${tipo.toUpperCase()} no encontrado`)
  const [efectorRel, tipoCargo, especialidad] = await Promise.all([
    db.dimEfectores.findUnique({ where: { sigla: c.efector }, select: includeConcurso.efectorRel.select }),
    c.tipoCargoid != null ? db.dimTiposCargos.findUnique({ where: { id: c.tipoCargoid }, select: includeConcurso.tipoCargo.select }) : null,
    c.especialidadId != null ? db.dimEspecialidades.findUnique({ where: { id: c.especialidadId }, select: includeConcurso.especialidad.select }) : null,
  ])
  // efectorRel es obligatoria en el esquema (FK): si faltara, el include también habría fallado.
  return { ...c, efectorRel: efectorRel!, tipoCargo, especialidad, cph, ceetps }
}
