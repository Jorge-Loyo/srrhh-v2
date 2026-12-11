// Guards compartidos por las escrituras de jurado e inscriptos CEETPS: mismas
// reglas que el PATCH del concurso. Sobre dim_* desde el 11/12/2026
// (Doc/Planificacion/Sprints/CEETPS_MODULO_SOBRE_DIM.md).
import { prisma } from '../../shared/prisma.js'
import {
  cargarCeetpsDim,
  cargarCeetpsDimEditable,
  concursoDeDatos,
  type ConcursoCeetpsDim,
  type Db,
} from './dim/ceetpsDim.js'

/**
 * Datos del concurso que usan jurado e inscriptos. `datosId` es el concurso cuyo jurado, inscriptos,
 * lugares y puntajes mínimos se usan: el propio o, en la división 1 → 2, el principal (D6).
 */
export interface ConcursoParaPasos {
  id: string
  datosId: string
  juradoCantTitulares: number | null
  juradoCantSuplentes: number | null
  puntajeMinimoExamen: number | null
  puntajeMinimoCv: number | null
  puntajeMinimoEntrevista: number | null
}

async function paraPasos(db: Db, c: ConcursoCeetpsDim): Promise<ConcursoParaPasos> {
  const datos = await concursoDeDatos(db, c)
  return {
    id: c.id,
    datosId: datos.id,
    juradoCantTitulares: datos.ceetps.juradoCantTitulares,
    juradoCantSuplentes: datos.ceetps.juradoCantSuplentes,
    puntajeMinimoExamen: datos.ceetps.puntajeMinimoExamen,
    puntajeMinimoCv: datos.ceetps.puntajeMinimoCv,
    puntajeMinimoEntrevista: datos.ceetps.puntajeMinimoEntrevista,
  }
}

/** 404 si el concurso CEETPS no existe. */
export async function cargarConcursoCeetps(id: string, db: Db = prisma) {
  return paraPasos(db, await cargarCeetpsDim(db, id))
}

/**
 * Concurso CEETPS que se puede modificar: 404 si no existe, 409 si está
 * finalizado, desierto, suspendido o todavía en la etapa 1 (jurado e
 * inscriptos son Etapa 2+).
 */
export async function cargarConcursoCeetpsEditable(id: string, db: Db = prisma) {
  return paraPasos(db, await cargarCeetpsDimEditable(db, id))
}
