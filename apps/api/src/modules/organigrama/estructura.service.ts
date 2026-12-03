import { normalizarTexto } from '@srrhh/normalizacion'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { esFilaArea, inferirRegimenEmpleoPorTipo, canonizarRegimenEmpleo } from './organigrama.service.js'
import type { CrearNodoOrganigramaBody, ModificarNodoOrganigramaBody } from './organigrama.schema.js'

// G-J3 — alta/modificación puntual de la estructura (dim_organigrama).
// X-6: los nodos creados o modificados acá se marcan con origen = 'manual' y la carga del
// Árbol (procesadores/arbol.ts) los conserva hasta que el Árbol oficial incluya su código.
// Editar un nodo del Árbol oficial también lo deja 'manual': se conserva aunque el Árbol lo elimine
// después, hasta que RRHH lo borre. /organigrama/upload aplica el mismo criterio.

export const ORIGEN_NODO_MANUAL = 'manual'
const SEP = '\\' // separador de path / path_nombres en dim_organigrama

type Nodo = Awaited<ReturnType<typeof prisma.dimOrganigrama.findFirstOrThrow>>

const descNorm = (s: string) => normalizarTexto(s) ?? s

export async function crearNodoOrganigramaService(body: CrearNodoOrganigramaBody) {
  if (esFilaArea(body.tipo)) throw AppError.badRequest('Los nodos de tipo AREA no forman parte de la estructura')

  const existente = await prisma.dimOrganigrama.findUnique({ where: { codigoReparticion: body.codigoReparticion }, select: { id: true } })
  if (existente) throw AppError.conflict(`Ya existe un nodo con código ${body.codigoReparticion}`)

  const padre = await prisma.dimOrganigrama.findUnique({ where: { codigoReparticion: body.padreCodigo } })
  if (!padre) throw AppError.notFound(`El nodo padre ${body.padreCodigo} no existe`)

  const descRep = descNorm(body.descRep)
  const regimen = body.regimenEmpleo ?? inferirRegimenEmpleoPorTipo(body.tipo) ?? padre.regimenEmpleo
  return prisma.dimOrganigrama.create({
    data: {
      lvl: padre.lvl + 1,
      tipo: body.tipo,
      codigoReparticion: body.codigoReparticion,
      descRep,
      sigla: body.sigla ?? padre.sigla,
      padre: padre.codigoReparticion,
      path: `${padre.path}${SEP}${body.codigoReparticion}`,
      pathNombres: `${padre.pathNombres}${SEP}${descRep}`,
      universoTotalizador: body.universoTotalizador ?? padre.universoTotalizador,
      regimenEmpleo: canonizarRegimenEmpleo(descRep, regimen),
      origen: ORIGEN_NODO_MANUAL,
    },
  })
}

export async function modificarNodoOrganigramaService(codigoReparticion: string, body: ModificarNodoOrganigramaBody) {
  const nodo = await prisma.dimOrganigrama.findUnique({ where: { codigoReparticion } })
  if (!nodo) throw AppError.notFound(`El nodo ${codigoReparticion} no existe`)
  if (body.tipo && esFilaArea(body.tipo)) throw AppError.badRequest('Los nodos de tipo AREA no forman parte de la estructura')

  const prefijoPath = `${nodo.path}${SEP}`
  const descendientes: Nodo[] = await prisma.dimOrganigrama.findMany({ where: { path: { startsWith: prefijoPath } } })

  // Nuevo padre: debe existir y no puede ser el propio nodo ni uno de sus descendientes (ciclo).
  let padre: Nodo | null = null
  if (body.padreCodigo && body.padreCodigo !== nodo.padre) {
    if (body.padreCodigo === codigoReparticion || descendientes.some((d) => d.codigoReparticion === body.padreCodigo)) {
      throw AppError.badRequest('El nuevo padre no puede ser el propio nodo ni uno de sus descendientes')
    }
    padre = await prisma.dimOrganigrama.findUnique({ where: { codigoReparticion: body.padreCodigo } })
    if (!padre) throw AppError.notFound(`El nodo padre ${body.padreCodigo} no existe`)
  }

  const descRep = body.descRep ? descNorm(body.descRep) : nodo.descRep
  const tipo = body.tipo ?? nodo.tipo
  const nuevoPath = padre ? `${padre.path}${SEP}${codigoReparticion}` : nodo.path
  const idx = nodo.pathNombres.lastIndexOf(SEP)
  const prefijoNombres = padre ? padre.pathNombres : idx >= 0 ? nodo.pathNombres.slice(0, idx) : null
  const nuevoPathNombres = prefijoNombres === null ? (descRep ?? nodo.pathNombres) : `${prefijoNombres}${SEP}${descRep ?? nodo.pathNombres.slice(idx + 1)}`
  const deltaLvl = padre ? padre.lvl + 1 - nodo.lvl : 0
  const cambiaRuta = padre !== null || descRep !== nodo.descRep

  return prisma.$transaction(async (tx) => {
    const actualizado = await tx.dimOrganigrama.update({
      where: { codigoReparticion },
      data: {
        tipo,
        descRep,
        origen: ORIGEN_NODO_MANUAL,
        ...(padre && { padre: padre.codigoReparticion, lvl: padre.lvl + 1, sigla: padre.sigla }),
        path: nuevoPath,
        pathNombres: nuevoPathNombres,
        ...(body.universoTotalizador && { universoTotalizador: body.universoTotalizador }),
        ...(body.regimenEmpleo && { regimenEmpleo: canonizarRegimenEmpleo(descRep, body.regimenEmpleo) }),
      },
    })
    if (cambiaRuta) {
      for (const d of descendientes) {
        await tx.dimOrganigrama.update({
          where: { id: d.id },
          data: {
            lvl: d.lvl + deltaLvl,
            path: nuevoPath + d.path.slice(nodo.path.length),
            pathNombres: nuevoPathNombres + d.pathNombres.slice(nodo.pathNombres.length),
            ...(padre && { sigla: padre.sigla }),
          },
        })
      }
    }
    return actualizado
  })
}
