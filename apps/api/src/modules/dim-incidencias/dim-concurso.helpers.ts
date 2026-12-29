import type { Prisma, TipoConcurso } from '@prisma/client'
import { AppError } from '../../shared/errors/AppError.js'
import { egFueraDeAnexoII, esCargoNoConcursable } from '../../dominio/jefaturaBase.js'

type Tx = Prisma.TransactionClient

export interface CrearConcursoDimInput {
  codigoCargo: string | null
  /** Efector y carrera a usar cuando el cargo no existe en dim_cargos (incidencias sin cargo). */
  respaldo?: { efector: string; codigoRegistro: string }
  /** Puesto y especialidad por id; si se omite se toman del cargo de dim_cargos. */
  ids?: { tipoCargoid: number | null; especialidadId: number | null }
  motivoOrigen: string
  observaciones?: string | null
  eeBaja?: string | null
  fechaBaja?: Date | null
  sesionId?: string | null
  /** Columnas extra de dim_concurso (doc respaldatoria, partida, etc.). */
  extras?: Partial<Prisma.DimConcursoUncheckedCreateInput>
}

/**
 * Crea dim_concurso + hijo dim_concurso_cph|ceetps para un cargo de dim_cargos.
 * El tipo sale de dim_gestionables.tipo_concurso de la carrera del cargo.
 * Sin cargo en dim_cargos solo se puede crear si se pasa `respaldo` (efector y carrera de la incidencia). El respaldo tiene prioridad sobre los datos del cargo.
 */
export async function crearConcursoDimTx(tx: Tx, input: CrearConcursoDimInput) {
  if (esCargoNoConcursable(input.codigoCargo)) {
    throw AppError.badRequest(`El cargo ${input.codigoCargo} es una jefatura ENF-J/TEC-J/SGAII-J/EG-J: se designa, no se concursa`)
  }
  const cargo = input.codigoCargo
    ? await tx.dimCargos.findUnique({
        where:  { codigoCargo: input.codigoCargo },
        select: { codigoCargo: true, efector: true, codigoRegistro: true, tipoCargoid: true, especialidadId: true, literalPuestoLegacy: true, dimTipoCargo: { select: { nombre: true } } },
      })
    : null
  const puesto = cargo?.dimTipoCargo?.nombre ?? cargo?.literalPuestoLegacy
  if (cargo && egFueraDeAnexoII(cargo.codigoCargo, puesto)) {
    throw AppError.badRequest(`El cargo ${cargo.codigoCargo} (${puesto ?? 'sin puesto'}) no está en el Anexo II de la carrera 83: no se concursa`)
  }
  if (!cargo && !input.respaldo) throw AppError.notFound(`Cargo ${input.codigoCargo ?? ''} no encontrado`.trim())
  const efector = input.respaldo?.efector ?? cargo?.efector
  const codigoRegistro = input.respaldo?.codigoRegistro ?? cargo?.codigoRegistro
  if (!efector || !codigoRegistro) {
    throw AppError.badRequest(`El cargo ${input.codigoCargo} no tiene efector o carrera definidos`)
  }

  const gestionable = await tx.dimGestionables.findUnique({ where: { codigoRegistro } })
  if (!gestionable?.tipoConcurso) {
    throw AppError.badRequest(`La carrera ${codigoRegistro} no tiene tipo de concurso definido`)
  }
  const tipo = gestionable.tipoConcurso.toLowerCase() as TipoConcurso

  const concurso = await tx.dimConcurso.create({
    data: {
      tipo,
      motivoOrigen:   input.motivoOrigen,
      efector,
      codigoRegistro,
      tipoCargoid:    input.ids ? input.ids.tipoCargoid : cargo?.tipoCargoid ?? null,
      especialidadId: input.ids ? input.ids.especialidadId : cargo?.especialidadId ?? null,
      codigoCargo:    cargo?.codigoCargo ?? input.codigoCargo,
      observaciones:  input.observaciones ?? undefined,
      eeBaja:         input.eeBaja ?? undefined,
      sesionId:       input.sesionId ?? undefined,
      estado:         'no_iniciado',
      ...input.extras,
    },
  })

  const hijo = { concursoId: concurso.id, fechaBaja: input.fechaBaja ?? undefined }
  if (tipo === 'cph') await tx.dimConcursoCph.create({ data: hijo })
  else await tx.dimConcursoCeetps.create({ data: hijo })

  return concurso
}
