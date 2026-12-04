import type { Prisma, PrismaClient } from '@prisma/client'

type Db = Prisma.TransactionClient | PrismaClient

/**
 * Concurso "abierto" de un cargo: no_iniciado / autorizado / activo. Un suspendido es un concurso
 * cerrado (su cargo pasa a No vigente) y un finalizado ya designó: ninguno bloquea.
 */
export const ESTADOS_CONCURSO_ABIERTO = ['no_iniciado', 'autorizado', 'activo'] as const

/** Concurso abierto del cargo en dim_concurso (o null). `excluirConcursoId` deja afuera al propio concurso. */
export async function concursoAbiertoDeCargo(
  db: Db,
  codigoCargo: string,
  excluirConcursoId?: string,
): Promise<{ id: string } | null> {
  return db.dimConcurso.findFirst({
    where: {
      codigoCargo,
      estado: { in: [...ESTADOS_CONCURSO_ABIERTO] },
      ...(excluirConcursoId ? { id: { not: excluirConcursoId } } : {}),
    },
    select: { id: true },
  })
}
