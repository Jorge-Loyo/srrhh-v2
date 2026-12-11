// =============================================================================
// Jurado de concursos CEETPS (Etapa 2) — asignación manual, reemplaza el sorteo.
// =============================================================================
// Primero se fijan los lugares (titulares y suplentes); después se asignan
// personas con un cargo vigente, activo y ocupado, hasta completarlos. Los datos
// de la persona (nombre, CUIL, hospital, puesto) se congelan al asignar.
//
// Sobre dim_* desde el 11/12/2026 (CEETPS_MODULO_SOBRE_DIM.md): los miembros viven en
// dim_miembro_jurado_ceetps y los lugares en dim_concurso_ceetps. La persona se
// identifica por CUIL (D3); en la división 1 → 2 el jurado es el del principal (D6).
import type { DimMiembroJuradoCeetps } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { AgregarMiembroJuradoBody, CantidadesJuradoBody } from './jurado.schema.js'
import { cargarConcursoCeetps, cargarConcursoCeetpsEditable } from './concursoEditable.js'
import { personaConCargoVigente } from './dim/personasDim.js'

type Rol = 'titular' | 'suplente'

const ORDEN_MIEMBROS = [{ rol: 'desc' as const }, { orden: 'asc' as const }] // titular antes que suplente

/** Miembro con la forma del Sprint 27: personaId es el CUIL (el buscador de personas usa el CUIL como id). */
function aMiembro(m: DimMiembroJuradoCeetps) {
  return {
    id: m.id,
    concursoCeetpsId: m.concursoId,
    personaId: m.cuil,
    rol: m.rol,
    orden: m.orden,
    apellidoNombre: m.apellidoNombre,
    cuil: m.cuil,
    hospitalNombre: m.hospitalNombre,
    puesto: m.puesto,
    observaciones: m.observaciones,
    createdAt: m.createdAt,
  }
}

export async function getJuradoCeetpsService(concursoId: string) {
  const c = await cargarConcursoCeetps(concursoId)
  const miembros = await prisma.dimMiembroJuradoCeetps.findMany({
    where: { concursoId: c.datosId },
    orderBy: ORDEN_MIEMBROS,
  })
  return { cantTitulares: c.juradoCantTitulares, cantSuplentes: c.juradoCantSuplentes, miembros: miembros.map(aMiembro) }
}

function contarPorRol(miembros: { rol: string }[], rol: Rol) {
  return miembros.filter((m) => m.rol === rol).length
}

export async function setCantidadesJuradoService(concursoId: string, body: CantidadesJuradoBody) {
  const c = await cargarConcursoCeetpsEditable(concursoId)
  const miembros = await prisma.dimMiembroJuradoCeetps.findMany({ where: { concursoId: c.datosId } })
  const titulares = contarPorRol(miembros, 'titular')
  const suplentes = contarPorRol(miembros, 'suplente')
  if (body.cantTitulares < titulares || body.cantSuplentes < suplentes) {
    throw AppError.conflict(
      `Ya hay ${titulares} titular(es) y ${suplentes} suplente(s) asignados. Quitá miembros antes de reducir los lugares.`,
    )
  }
  await prisma.dimConcursoCeetps.update({
    where: { concursoId: c.datosId },
    data: { juradoCantTitulares: body.cantTitulares, juradoCantSuplentes: body.cantSuplentes },
  })
  return getJuradoCeetpsService(concursoId)
}

export async function agregarMiembroJuradoService(concursoId: string, body: AgregarMiembroJuradoBody) {
  const cuil = body.personaId
  await prisma.$transaction(async (tx) => {
    const c = await cargarConcursoCeetpsEditable(concursoId, tx)
    const lugares = body.rol === 'titular' ? c.juradoCantTitulares : c.juradoCantSuplentes
    if (c.juradoCantTitulares == null || c.juradoCantSuplentes == null) {
      throw AppError.conflict('Primero definí cuántos titulares y suplentes tiene el jurado.')
    }
    const miembros = await tx.dimMiembroJuradoCeetps.findMany({ where: { concursoId: c.datosId } })
    // Sin restricción única en la base (ver migración): se controla acá.
    if (miembros.some((m) => m.cuil === cuil)) {
      throw AppError.conflict('La persona ya forma parte de este jurado.')
    }
    const delRol = miembros.filter((m) => m.rol === body.rol)
    if (delRol.length >= (lugares ?? 0)) {
      throw AppError.conflict(`Ya están cubiertos los lugares de ${body.rol}.`)
    }
    const persona = await personaConCargoVigente(tx, cuil)
    if (!persona) {
      throw AppError.conflict('La persona no tiene un cargo vigente ocupado: no puede integrar el jurado.')
    }
    const orden = delRol.reduce((max, m) => Math.max(max, m.orden), 0) + 1
    await tx.dimMiembroJuradoCeetps.create({
      data: {
        concursoId: c.datosId,
        personaId: null, // apunta a la tabla vieja `personas`; la persona se identifica por CUIL
        rol: body.rol,
        orden,
        apellidoNombre: persona.apellidoNombre,
        cuil: persona.cuil,
        hospitalNombre: persona.hospitalNombre,
        puesto: persona.puesto,
      },
    })
  })
  return getJuradoCeetpsService(concursoId)
}

export async function quitarMiembroJuradoService(concursoId: string, miembroId: string) {
  await prisma.$transaction(async (tx) => {
    const c = await cargarConcursoCeetpsEditable(concursoId, tx)
    const miembro = await tx.dimMiembroJuradoCeetps.findFirst({ where: { id: miembroId, concursoId: c.datosId } })
    if (!miembro) throw AppError.notFound('Miembro del jurado no encontrado')
    await tx.dimMiembroJuradoCeetps.delete({ where: { id: miembroId } })
    // Renumerar el rol para que el orden quede 1, 2, 3... sin huecos.
    const restantes = await tx.dimMiembroJuradoCeetps.findMany({
      where: { concursoId: c.datosId, rol: miembro.rol },
      orderBy: { orden: 'asc' },
    })
    for (const [i, m] of restantes.entries()) {
      if (m.orden !== i + 1) {
        await tx.dimMiembroJuradoCeetps.update({ where: { id: m.id }, data: { orden: i + 1 } })
      }
    }
  })
  return getJuradoCeetpsService(concursoId)
}
