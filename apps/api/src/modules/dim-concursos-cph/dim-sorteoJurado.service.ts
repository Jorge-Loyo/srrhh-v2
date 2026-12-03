import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { DimGenerarSorteoJuradoBody } from './dim-concursos-cph.schema.js'

export async function getDimJuradoVigenteService(concursoId: string) {
  return prisma.dimSorteoJuradoCph.findFirst({
    where: { concursoId },
    orderBy: { createdAt: 'desc' },
    include: { miembros: { orderBy: { orden: 'asc' } } },
  })
}

export async function generarDimSorteoJuradoService(
  concursoId: string,
  body: DimGenerarSorteoJuradoBody,
  usuarioId: string | null,
) {
  const concurso = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    include: { cph: true, especialidad: { select: { nombre: true } } },
  })
  if (!concurso || concurso.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  if (concurso.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  if (!concurso.cph?.tipoGestion) throw AppError.conflict('El concurso no tiene definido el Tipo de gestión')

  const confirmado = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId, confirmado: true } })
  if (confirmado) throw AppError.conflict('El sorteo ya fue confirmado. Cancelá la confirmación para volver a sortear.')

  // Cancelar borrador anterior
  await prisma.dimSorteoJuradoCph.deleteMany({ where: { concursoId, confirmado: false } })

  // Pool: personas con ocupación activa en el efector (o en todo el sistema si centralizado)
  const esCentralizado = concurso.cph.tipoGestion === 'centralizado'
  const especialidades = [
    ...(concurso.cph.especialidadSolicitada ? [concurso.cph.especialidadSolicitada] : []),
    ...(concurso.especialidad?.nombre ? [concurso.especialidad.nombre] : []),
    ...(body.especialidadesAdicionales ?? []),
  ]

  type PersonaPool = {
    personaId: string
    apellidoNombre: string
    cuil: string
    hospitalId: string | null
    hospitalNombre: string | null
    puesto: string | null
    reparticion: string | null
    especialidad: string | null
    antiguedadAnios: number | null
    esConduccion: boolean
    cumpleEspecialidad: boolean
  }

  const pool = await prisma.$queryRaw<PersonaPool[]>`
    SELECT DISTINCT
      p.id                  AS "personaId",
      p.apellido_nombre     AS "apellidoNombre",
      p.cuil,
      h.id                  AS "hospitalId",
      h.nombre              AS "hospitalNombre",
      c.literal_puesto      AS "puesto",
      c.descripcion_repa    AS "reparticion",
      COALESCE(ep.nombre, c.especialidad_legacy) AS "especialidad",
      EXTRACT(YEAR FROM AGE(NOW(), p.antiguedad_desde))::int AS "antiguedadAnios",
      (c.codigo ~ '^((R-|TTR-)?(CPH-J-|CPH-J$|CPH-D|CPH-SD|EG-J|EG-D|EG-G|RG-CG|ENF-J|TEC-J|GER))')::boolean AS "esConduccion",
      (COALESCE(ep.nombre, c.especialidad_legacy) = ANY(${especialidades}::text[]))::boolean AS "cumpleEspecialidad"
    FROM personas p
    JOIN ocupaciones o ON o.persona_id = p.id AND o.hasta IS NULL
    JOIN cargos c ON c.id = o.cargo_id
    LEFT JOIN hospitales h ON h.id = c.hospital_id
    LEFT JOIN especialidades_puesto ep ON ep.id = c.especialidad_puesto_id
    WHERE p.activo = true
      AND (${esCentralizado} OR h.sigla = ${concurso.efector})
      AND EXTRACT(YEAR FROM AGE(NOW(), p.antiguedad_desde)) >= ${body.antiguedadMinimaAnios}
    ORDER BY p.apellido_nombre
  `

  if (pool.length < body.cantTitulares + body.cantSuplentes) {
    throw AppError.conflict(`Pool insuficiente: se necesitan ${body.cantTitulares + body.cantSuplentes} candidatos, hay ${pool.length}`)
  }

  // Sorteo determinístico con semilla
  const semilla = body.semilla ?? Math.random().toString(36).slice(2)
  let seed = semilla.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
  const rand = () => { seed = (seed * 1664525 + 1013904223) & 0xffffffff; return (seed >>> 0) / 0xffffffff }
  const shuffled = [...pool].sort(() => rand() - 0.5)
  const seleccionados = shuffled.slice(0, body.cantTitulares + body.cantSuplentes)

  return prisma.$transaction(async (tx) => {
    const sorteo = await tx.dimSorteoJuradoCph.create({
      data: {
        concursoId,
        fechaSorteo: new Date(),
        semilla,
        criterios: {
          cantTitulares: body.cantTitulares,
          cantSuplentes: body.cantSuplentes,
          antiguedadMinimaAnios: body.antiguedadMinimaAnios,
          especialidadesAdicionales: body.especialidadesAdicionales ?? [],
          expedienteEspecialidades: body.expedienteEspecialidades ?? null,
        },
        ambito: esCentralizado ? 'sistema' : 'hospital',
        observaciones: body.observaciones ?? null,
        generadoPorId: usuarioId,
      },
    })

    await tx.dimMiembroJuradoCph.createMany({
      data: seleccionados.map((m, i) => ({
        sorteoId: sorteo.id,
        personaId: m.personaId,
        rol: i < body.cantTitulares ? 'titular' : 'suplente',
        orden: i + 1,
        apellidoNombre: m.apellidoNombre,
        cuil: m.cuil,
        hospitalId: m.hospitalId,
        hospitalNombre: m.hospitalNombre,
        puesto: m.puesto,
        reparticion: m.reparticion,
        especialidad: m.especialidad,
        ambito: esCentralizado ? 'sistema' : 'hospital',
        cumpleEspecialidad: m.cumpleEspecialidad,
        esConduccion: m.esConduccion,
        antiguedadAnios: m.antiguedadAnios,
      })),
    })

    await tx.dimConcursoCph.update({ where: { concursoId }, data: { sorteoJurado: new Date() } })

    return tx.dimSorteoJuradoCph.findUnique({
      where: { id: sorteo.id },
      include: { miembros: { orderBy: { orden: 'asc' } } },
    })
  })
}

export async function confirmarDimSorteoService(concursoId: string, usuarioId: string | null) {
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo para este concurso')
  if (sorteo.confirmado) throw AppError.conflict('El sorteo ya está confirmado')
  return prisma.dimSorteoJuradoCph.update({
    where: { id: sorteo.id },
    data: { confirmado: true, confirmadoAt: new Date(), confirmadoPorId: usuarioId },
    include: { miembros: { orderBy: { orden: 'asc' } } },
  })
}

export async function revertirConfirmacionDimSorteoService(concursoId: string) {
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo para este concurso')
  if (!sorteo.confirmado) throw AppError.conflict('El sorteo no está confirmado')
  return prisma.dimSorteoJuradoCph.update({
    where: { id: sorteo.id },
    data: { confirmado: false, confirmadoAt: null, confirmadoPorId: null },
    include: { miembros: { orderBy: { orden: 'asc' } } },
  })
}

export async function cancelarDimSorteoService(concursoId: string) {
  const sorteo = await prisma.dimSorteoJuradoCph.findFirst({ where: { concursoId, confirmado: false }, orderBy: { createdAt: 'desc' } })
  if (!sorteo) throw AppError.notFound('No hay sorteo borrador para cancelar')
  await prisma.dimSorteoJuradoCph.delete({ where: { id: sorteo.id } })
  return { ok: true }
}
