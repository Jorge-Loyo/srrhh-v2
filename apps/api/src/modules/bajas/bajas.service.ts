import { Prisma } from '@prisma/client'
import { parse as parseCsv } from 'csv-parse/sync'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { BajasQuery, CamposDiferidosBody, CreateBajaBody, VinculacionQuery } from './bajas.schema.js'
import { createConcursoTx } from '../concursos/concursos.service.js'
import { crearDimConcursoDesdeBaja } from '../dim-incidencias/dim-incidencias.service.js'
import { datosTrasConfirmar } from './bajas.validacion.helpers.js'
import { recalcularSubEstado, recalcularSubEstadoCargo } from '../../dominio/cargos/subEstado.repo.js'
import { tipoConcursoDeCargo } from '../../dominio/incidencias/gestionable.js'

const include = {
  cargo: { include: { hospital: true, escalafon: true } },
  hospital: true,
  persona: true,
  registradoPor: { select: { username: true } },
  // S16-6: concurso asociado para mostrar link en AutorizacionesPage
  concursos: {
    select: {
      id: true,
      tipoConcurso: true,
      concursoCph:   { select: { id: true, estado: true, subEstado: true, subEstado3: true } },
      concursoCeetps: { select: { id: true, estado: true } },
    },
    take: 1,
    orderBy: { createdAt: 'desc' as const },
  },
} satisfies Prisma.BajaInclude

// Set de id_sial presentes en algún snapshot SIAL (cache por request)
async function getSialIdSialSet(): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<{ cargo: string }[]>`
    SELECT DISTINCT cargo FROM baja_sial_registros
  `
  return new Set(rows.map((r) => r.cargo))
}

// --- Validaciones de consistencia baja ↔ cargo -------------------------------
// Códigos de registro (carrera) válidos para Cobertura de Dotación: 37 y 23
// (CPH). El 22 es el duplicado histórico del 37 y se tolera al leer.
export const CODIGOS_REGISTRO_COBERTURA = ['37', '23', '22'] as const

interface CargoParaBaja {
  id: string
  estado: string
  hospitalId: string
  literalPuesto: string | null
}

// Reglas que NO dependen de la DB (testeables sin Prisma).
export function validarBajaContraCargo(
  cargo: CargoParaBaja & { codigoRegistro: { codigo: string } | null },
  datos: { hospitalId: string; generaConcurso?: boolean; motivoConcurso?: string; tieneOcupanteVigente: boolean },
): void {
  // El hospital de la baja es el del cargo: el concurso que se genera hereda ese hospital.
  if (datos.hospitalId !== cargo.hospitalId) {
    throw AppError.badRequest('El hospital de la baja no coincide con el hospital del cargo')
  }
  if (datos.generaConcurso === true && datos.motivoConcurso === 'cobertura_dotacion') {
    const codigo = cargo.codigoRegistro?.codigo ?? null
    if (!codigo || !(CODIGOS_REGISTRO_COBERTURA as readonly string[]).includes(codigo)
      || tipoConcursoDeCargo({ codigoRegistro: codigo, literalPuesto: cargo.literalPuesto }) !== 'cph') {
      throw AppError.badRequest('Cobertura de Dotación solo admite cargos de las carreras 37 y 23')
    }
    if (cargo.estado !== 'vigente') {
      throw AppError.conflict('Cobertura de Dotación solo admite cargos vigentes')
    }
    if (datos.tieneOcupanteVigente) {
      throw AppError.conflict('Cobertura de Dotación solo admite cargos vacantes (el cargo tiene un ocupante vigente)')
    }
  }
}

async function validarBajaSobreCargo(
  cargoId: string,
  datos: { hospitalId: string; generaConcurso?: boolean; motivoConcurso?: string },
): Promise<void> {
  const cargo = await prisma.cargo.findUnique({
    where: { id: cargoId },
    select: {
      id: true, estado: true, hospitalId: true, literalPuesto: true,
      codigoRegistro: { select: { codigo: true } },
    },
  })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  const tieneOcupanteVigente = (await prisma.ocupacion.count({ where: { cargoId, hasta: null } })) > 0
  validarBajaContraCargo(cargo, { ...datos, tieneOcupanteVigente })

  if (datos.generaConcurso === true) {
    // Mismo criterio que createConcursoService: un cargo no admite dos concursos abiertos.
    const [cph, ceetps] = await Promise.all([
      prisma.concursoCph.findFirst({ where: { cargoId, estado: { not: 'finalizado' }, suspendido: false }, select: { id: true } }),
      prisma.concursoCeetps.findFirst({ where: { cargoId, estado: { notIn: ['finalizado', 'desierto'] } }, select: { id: true } }),
    ])
    if (cph || ceetps) throw AppError.conflict('Ya existe un concurso abierto para este cargo')
  }
}

// --- S5-4: listado paginado con filtros -------------------------------------
export async function listBajasService(query: BajasQuery) {
  const { page, limit, hospitalId, estado, search } = query
  const offset = (page - 1) * limit

  const where: Prisma.BajaWhereInput = {
    ...(hospitalId && { hospitalId }),
    ...(estado && { estado }),
    ...(search && {
      OR: [
        { motivo: { contains: search, mode: 'insensitive' } },
        { tipoBaja: { contains: search, mode: 'insensitive' } },
        { tipificadorOrigen: { contains: search, mode: 'insensitive' } },
        { cargo: { codigo: { contains: search, mode: 'insensitive' } } },
        { persona: { apellidoNombre: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  }

  const [total, data, sialSet] = await Promise.all([
    prisma.baja.count({ where }),
    prisma.baja.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
    }),
    getSialIdSialSet(),
  ])

  const dataConSial = data.map((b) => ({
    ...b,
    enSial: b.cargo?.idSial ? sialSet.has(b.cargo.idSial) : false,
  }))

  return { data: dataConSial, meta: { total, page, limit, pages: Math.ceil(total / limit) } }
}

// --- S17-5: GET /vinculacion — bajas confirmadas y su estado de vinculación
// al padrón semanal (ver SPRINT_17_bajas_sgrasv_padron.md) --------------------
export async function listVinculacionService(query: VinculacionQuery) {
  const { search, vinculacion } = query

  const where: Prisma.BajaWhereInput = {
    estado: 'confirmada',
    ...(vinculacion === 'vinculadas' && { snapshotVinculadoId: { not: null } }),
    ...(vinculacion === 'sin_vincular' && { snapshotVinculadoId: null }),
    ...(search && {
      OR: [
        { cargo: { codigo: { contains: search, mode: 'insensitive' } } },
        { hospital: { nombre: { contains: search, mode: 'insensitive' } } },
        { persona: { apellidoNombre: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  }

  const bajas = await prisma.baja.findMany({
    where,
    orderBy: { fechaBaja: 'asc' },
    select: {
      id: true,
      cargoId: true,
      fechaBaja: true,
      estado: true,
      generaConcurso: true,
      padronVinculadoAt: true,
      cargo: { select: { codigo: true } },
      hospital: { select: { nombre: true } },
      persona: { select: { apellidoNombre: true } },
      snapshotVinculado: { select: { id: true, filename: true, fechaAsignada: true } },
      concursos: {
        select: { concursoCph: { select: { id: true } } },
        take: 1,
        orderBy: { createdAt: 'desc' as const },
      },
    },
  })

  return bajas.map((b) => ({
    id: b.id,
    cargoId: b.cargoId,
    cargoCodigo: b.cargo?.codigo ?? null,
    hospitalNombre: b.hospital?.nombre ?? '',
    personaApellidoNombre: b.persona?.apellidoNombre ?? null,
    fechaBaja: b.fechaBaja,
    estado: b.estado,
    generaConcurso: b.generaConcurso,
    concursoId: b.concursos[0]?.concursoCph?.id ?? null,
    padronVinculadoAt: b.padronVinculadoAt,
    snapshotVinculado: b.snapshotVinculado
      ? { id: b.snapshotVinculado.id, filename: b.snapshotVinculado.filename, fechaArchivo: b.snapshotVinculado.fechaAsignada }
      : null,
  }))
}

// --- GET /:id ---------------------------------------------------------------
export async function getBajaService(id: string) {
  const baja = await prisma.baja.findUnique({ where: { id }, include })
  if (!baja) throw AppError.notFound('Baja no encontrada')
  return baja
}

// --- PATCH /:id --- actualizar borrador ------------------------------------
export async function updateBajaService(id: string, body: CreateBajaBody, usuarioId: string) {
  const baja = await prisma.baja.findUnique({ where: { id } })
  if (!baja) throw AppError.notFound('Baja no encontrada')
  if (baja.estado !== 'resolucion_a_la_firma') throw AppError.conflict('Solo se pueden editar bajas en estado resolucion_a_la_firma')
  // 'anulada' tiene su endpoint (POST /:id/anular, que no toca el cargo): por acá
  // aplicaría la lógica de confirmación (cargo no vigente) y dejaría la baja 'confirmada'.
  if (body.estado === 'anulada') throw AppError.badRequest('Para anular una baja usar POST /bajas/:id/anular')
  if (body.estado && body.estado !== 'resolucion_a_la_firma') {
    await validarBajaSobreCargo(baja.cargoId, {
      hospitalId: baja.hospitalId,
      generaConcurso: body.generaConcurso ?? baja.generaConcurso ?? undefined,
      motivoConcurso: body.motivoConcurso,
    })
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.baja.update({
      where: { id },
      data: {
        fechaBaja: body.fechaBaja ? new Date(body.fechaBaja) : baja.fechaBaja,
        tipoBaja: body.tipoBaja ?? baja.tipoBaja,
        motivo: body.motivo ?? baja.motivo,
        tipificadorOrigen: body.tipificadorOrigen ?? baja.tipificadorOrigen,
        eeBaja: body.eeBaja ?? baja.eeBaja,
        partidaPresupuestaria: body.partida ?? baja.partidaPresupuestaria,
        docRespaldatoria: body.docRespaldatoria ?? baja.docRespaldatoria,
        fechaPaseParalelo: body.fechaPaseParalelo ? new Date(body.fechaPaseParalelo) : baja.fechaPaseParalelo,
        cargaHoraria: body.cargaHoraria ?? baja.cargaHoraria,
        generaConcurso: body.generaConcurso,
        especialidad: body.especialidad ?? baja.especialidad,
        observaciones: body.observaciones ?? baja.observaciones,
        ...(body.estado && body.estado !== 'resolucion_a_la_firma' && { estado: body.estado as never }),
      },
      include,
    })

    // Si sale del borrador, aplicar lógica de negocio
    if (body.estado && body.estado !== 'resolucion_a_la_firma') {
      const generaConcurso = body.generaConcurso ?? baja.generaConcurso
      // Especialidad de la baja (la del body, o la ya guardada) — alimenta como
      // semilla la carátula del concurso que se genere.
      const especialidadBaja = body.especialidad ?? baja.especialidad ?? undefined

    if (generaConcurso) {
        // Con concurso: cargo pasa a vigente (sub_estado se recalcula tras crear el concurso)
        await tx.cargo.update({
          where: { id: baja.cargoId },
          data: { estado: 'vigente', estadoDesde: new Date() },
        })
        const fechaVacanteUpdate = (body.fechaBaja && body.fechaBaja !== '')
          ? body.fechaBaja
          : baja.fechaBaja instanceof Date
            ? baja.fechaBaja.toISOString().slice(0, 10)
            : new Date().toISOString().slice(0, 10)
        await createConcursoTx(
          tx,
          {
            cargoId: baja.cargoId,
            hospitalId: baja.hospitalId,
            personaId: baja.personaId ?? undefined,
            origen: 'Baja',
            fechaVacante: fechaVacanteUpdate,
            motivo: body.motivo ?? baja.motivo ?? undefined,
            motivoConcurso: body.motivoConcurso,
            // tipoConcurso null: se define en Etapa 1 del concurso
            tipoConcurso: undefined,
            fechaBaja: fechaVacanteUpdate,
            eeBaja: body.eeBaja ?? baja.eeBaja ?? undefined,
            especialidadSolicitada: especialidadBaja,
          },
          usuarioId,
          id
        )
        // createConcursoTx solo recalcula el sub_estado cuando el concurso ya tiene
        // tipo (CPH/CEETPS); desde una baja el tipo se define en Etapa 1, así que
        // sin esto un cargo que venía no_vigente/validacion_vacante (sub_estado
        // null) quedaba 'vigente' con sub_estado null.
        await recalcularSubEstadoCargo(tx, baja.cargoId)
      } else {
        // Sin concurso: destino del cargo según lo que eligió el operador
        const destino = body.destinoCargo ?? 'no_vigente'
        if (destino === 'vigente_vacante') {
          // Cargo queda vigente vacante (ej. se cubre por designación directa)
          const subEstado = await recalcularSubEstado(tx, baja.cargoId, 'vigente')
          await tx.cargo.update({
            where: { id: baja.cargoId },
            data: { estado: 'vigente', estadoDesde: new Date(), subEstado },
          })
        } else {
          // Cargo pasa a no vigente (baja definitiva)
          await tx.cargo.update({
            where: { id: baja.cargoId },
            data: { estado: 'no_vigente', estadoDesde: new Date(), subEstado: null },
          })
        }
      }

      // En ambos casos la baja queda confirmada automáticamente
      await tx.baja.update({
        where: { id },
        data: { estado: 'confirmada' },
      })
    }

    return updated
  }, { timeout: 20000 })  // sube el default de 5s: la tx confirma baja + crea concurso (muchas queries) y contra Neon remoto pasaba el límite (P2028)
}

// --- POST /:id/anular --- anular un borrador de baja ------------------------
// Una baja en 'resolucion_a_la_firma' es un BORRADOR: nunca confirmó nada, así
// que anularla NO toca el cargo, NO crea concurso, NO inactiva persona. Solo
// lleva la baja a 'anulada'. Se usa un endpoint dedicado (y no el PATCH /:id)
// para no pasar por la rama de confirmación de updateBajaService.
export async function anularBajaService(id: string, _usuarioId: string) {
  const baja = await prisma.baja.findUnique({ where: { id } })
  if (!baja) throw AppError.notFound('Baja no encontrada')
  if (baja.estado !== 'resolucion_a_la_firma') {
    throw AppError.conflict('Solo se pueden anular bajas en estado resolucion a la firma')
  }

  return prisma.$transaction(async (tx) => {
    return tx.baja.update({
      where: { id },
      data: { estado: 'anulada' },
      include,
    })
  })
}

// --- PATCH /:id/campos-diferidos --- completar los 2 campos diferidos --------
// Doc. respaldatoria y Fecha pase paralelo/GT se pueden guardar vacíos al crear
// la baja (los datos a veces llegan con el concurso ya iniciado) y completarse
// después desde la lista. Este update es MÍNIMO a propósito: solo toca esos dos
// campos y NO reusa updateBajaService (que, al salir de resolucion_a_la_firma,
// dispara la lógica de confirmación: crea concurso / cambia estado del cargo).

// Helper puro: arma el `data` del update solo con los 2 campos diferidos.
// '' limpia el campo (null); undefined lo deja sin tocar. Testeable sin Prisma.
export function buildCamposDiferidosData(body: CamposDiferidosBody) {
  const data: { docRespaldatoria?: string | null; fechaPaseParalelo?: Date | null } = {}
  if (body.docRespaldatoria !== undefined) {
    data.docRespaldatoria = body.docRespaldatoria === '' ? null : body.docRespaldatoria
  }
  if (body.fechaPaseParalelo !== undefined) {
    data.fechaPaseParalelo = body.fechaPaseParalelo === '' ? null : new Date(body.fechaPaseParalelo)
  }
  return data
}

export async function updateCamposDiferidosService(id: string, body: CamposDiferidosBody) {
  const baja = await prisma.baja.findUnique({ where: { id } })
  if (!baja) throw AppError.notFound('Baja no encontrada')

  return prisma.baja.update({
    where: { id },
    data: buildCamposDiferidosData(body),
    include,
  })
}

// --- S8B: Validacion de Bajas -----------------------------------------------

export async function listValidacionService() {
  const cargos = await prisma.cargo.findMany({
    where: { estado: 'validacion_vacante' },
    include: {
      hospital: { select: { sigla: true, nombre: true } },
      escalafon: { select: { nombre: true } },
      ocupaciones: {
        // Fix 1 (#5): idSialRol permite cruzar la pata padrón de los cargos
        // 24/07 (idSial NULL) por id_sial_rol.
        include: {
          persona: { select: { id: true, apellidoNombre: true, cuil: true } },
        },
        orderBy: { desde: 'desc' },
        take: 1,
      },
    },
    orderBy: { estadoDesde: 'asc' },
  })

  const hoy = new Date()
  const cargoIds = cargos.map((c) => c.id)
  const idsSial  = cargos.map((c) => c.idSial).filter(Boolean) as string[]

  // Snapshot de bajas SIAL más reciente (pendiente o aprobado)
  // Nota: estado es varchar en DB, no enum — filtrar con queryRaw
  const ultimoSnapshotSial = await prisma.$queryRaw<{ id: string; fecha_archivo: Date }[]>`
    SELECT id, fecha_archivo FROM baja_sial_snapshots
    WHERE estado IN ('pendiente', 'aprobado')
    ORDER BY fecha_archivo DESC
    LIMIT 1
  `.then((rows) => rows[0] ? { id: rows[0].id, fechaArchivo: rows[0].fecha_archivo } : null)

  // Registros del snapshot SIAL más reciente para los idSial de estos cargos
  const registrosSial = ultimoSnapshotSial && idsSial.length > 0
    ? await prisma.bajaSialRegistro.findMany({
        where: { snapshotId: ultimoSnapshotSial.id, cargo: { in: idsSial } },
        select: { cargo: true, motBaja: true, ayn: true, cuil: true },
      })
    : []
  const sialMap = new Map(registrosSial.map((r) => [r.cargo, r]))

  // Bajas manuales registradas para estos cargos
  const bajasManuales = cargoIds.length > 0
    ? await prisma.baja.findMany({
        where: { cargoId: { in: cargoIds } },
        select: { id: true, cargoId: true, estado: true, fechaBaja: true, motivo: true, tipoBaja: true },
        orderBy: { createdAt: 'desc' },
      })
    : []
  const bajaManualMap = new Map<string, typeof bajasManuales[number]>()
  for (const b of bajasManuales) {
    if (!bajaManualMap.has(b.cargoId)) bajaManualMap.set(b.cargoId, b)
  }

  // Diffs de padron eliminados que originaron la validacion_vacante
  const estadosDesdeFechas = [...new Set(
    cargos.map((c) => c.estadoDesde?.toISOString().slice(0, 10)).filter(Boolean) as string[]
  )]
  const snapshotIds = estadosDesdeFechas.length > 0
    ? (await prisma.padronSnapshot.findMany({
        where: {
          estado: { in: ['aprobado', 'pendiente'] },
          fechaAsignada: { in: estadosDesdeFechas.map((f) => new Date(f)) },
        },
        select: { id: true },
      })).map((s) => s.id)
    : []

  const diffsPadron = snapshotIds.length > 0
    ? await prisma.padronDiff.findMany({
        where: { tipo: 'eliminado', snapshotId: { in: snapshotIds } },
        // Fix 1 (#5): idSialRol (columna no-nullable) se lee directo del diff
        // para cruzar los cargos 24/07 cuya baja llega keyed por id_sial_rol.
        select: { valorAnterior: true, snapshotId: true, idSialRol: true },
      })
    : []

  const diffPadronMap = new Map<string, { snapshotId: string }>()
  // Fix 1 (#5): índice paralelo por id_sial_rol SOLO para los diffs 24/07
  // (valorAnterior.desdoblado === true o id_sial parseado null). Los diffs de
  // carreras normales siguen en diffPadronMap y NO se duplican acá.
  const diffPadronPorRol = new Map<string, { snapshotId: string }>()
  for (const d of diffsPadron) {
    try {
      const prev = JSON.parse(d.valorAnterior ?? '{}')
      const idSial = prev.id_sial as string | null
      if (idSial && !diffPadronMap.has(idSial)) diffPadronMap.set(idSial, { snapshotId: d.snapshotId })
      const es2407 = prev.desdoblado === true || idSial == null
      if (es2407 && d.idSialRol && !diffPadronPorRol.has(d.idSialRol)) {
        diffPadronPorRol.set(d.idSialRol, { snapshotId: d.snapshotId })
      }
    } catch { /* ignorar */ }
  }

  return cargos.map(({ ocupaciones, estadoDesde, ...c }) => {
    const bajaManual  = bajaManualMap.get(c.id) ?? null
    const ocupRelevante = ocupaciones[0] ?? null
    // Cargo 24/07: idSial es NULL por construcción → la pata padrón se cruza por
    // id_sial_rol de su única ocupación (orderBy desde desc, take 1). La pata
    // SIAL automática no aplica para 24/07 (baja_sial_registros matchea por
    // id_sial, no por id_sial_rol): queda en false, no se fabrica evidencia.
    const enPadron    = c.idSial
      ? diffPadronMap.has(c.idSial)
      : ocupRelevante?.idSialRol
        ? diffPadronPorRol.has(ocupRelevante.idSialRol)
        : false
    const enSial      = c.idSial ? sialMap.has(c.idSial) : false
    const sialRegistro = c.idSial ? sialMap.get(c.idSial) ?? null : null

    const origen: 'padron' | 'baja_sial' | 'baja_manual' | 'ambos' | 'desconocido' =
      enPadron && enSial ? 'ambos'
      : enPadron         ? 'padron'
      : enSial           ? 'baja_sial'
      : bajaManual       ? 'baja_manual'
      : 'desconocido'

    const ultimaOcup = ocupRelevante

    return {
      ...c,
      estadoDesde: estadoDesde?.toISOString().slice(0, 10) ?? null,
      diasEnValidacion: estadoDesde
        ? Math.floor((hoy.getTime() - estadoDesde.getTime()) / 86_400_000)
        : null,
      ultimaOcupacion: ultimaOcup,
      tienePersonaActiva: ultimaOcup?.hasta == null && ultimaOcup?.persona != null,
      motivoBaja: sialRegistro?.motBaja ?? bajaManual?.motivo ?? null,
      origen,
      bajaManual,
      enPadronPendiente: enPadron,
      enSial,
      sialFecha: ultimoSnapshotSial?.fechaArchivo?.toISOString().slice(0, 10) ?? null,
    }
  })
}

// --- GET /validacion/clasificacion ------------------------------------------
// Clasifica EN VIVO todos los cargos en validacion_vacante (deleted_at NULL)
// según 3 dimensiones booleanas y agrupa por la terna de flags.
//   tiene_baja     = existe alguna fila en `bajas` para el cargo
//   en_concurso    = existe alguna fila en `concursos` OR `concursos_cph` OR
//                    `concursos_ceetps` para el cargo. Se chequean las TRES
//                    relaciones con semántica OR: aunque `concursos` es la tabla
//                    canónica, `ConcursoCph`/`ConcursoCeetps` llevan su propio
//                    cargo_id y pueden existir de cargas que no pasaron por el
//                    flujo base; chequear las tres evita sub-contar.
//   tuvo_ocupacion = existe CUALQUIER fila en `ocupaciones` (con o sin `hasta`)
// No se hardcodean conteos: se cuentan en vivo. Se emiten TODAS las
// combinaciones observadas (hasta 8), no solo las 4 conocidas.

type OrigenCargo = 'padron' | 'organigrama' | 'manual' | 'otro'

// Desglose por tipo de concurso dentro de un grupo. `cph`/`ceetps` cuentan los
// cargos que tienen concurso de ese tipo (un cargo puede tener ambos → cuenta
// en los dos); `sinConcurso` los que no tienen concurso de ningún tipo.
interface PorTipoConcurso {
  cph: number
  ceetps: number
  sinConcurso: number
}

interface GrupoClasificacion {
  clave: string
  tieneBaja: boolean
  enConcurso: boolean
  tuvoOcupacion: boolean
  conteo: number
  etiqueta: string
  conocido: boolean
  porOrigen: Record<OrigenCargo, number>
  // Separación CPH / CEETPS pedida por negocio (pestañas distintas en la UI).
  porTipoConcurso: PorTipoConcurso
}

interface ClasificacionVacantesResponse {
  total: number
  grupos: GrupoClasificacion[]
}

// Etiquetas de negocio de los 4 grupos conocidos, keyed por `${baja}-${concurso}-${ocupacion}`
const ETIQUETAS_CONOCIDAS: Record<string, string> = {
  'false-false-true':
    'Vacante natural: el padrón dejó de reportar al ocupante, sin baja ni concurso formal. Pendiente de validación por RRHH.',
  'false-true-false':
    'Cargo nuevo de carga en concurso: vacante concursada, nunca ocupada.',
  'true-true-true':
    'Flujo completo: baja registrada y concurso en proceso.',
  'true-false-true':
    'Baja registrada sin concurso.',
}

function etiquetaAutomatica(tieneBaja: boolean, enConcurso: boolean, tuvoOcupacion: boolean): string {
  const si = (v: boolean) => (v ? 'sí' : 'no')
  return `Combinación no prevista: baja=${si(tieneBaja)}, concurso=${si(enConcurso)}, ocupación=${si(tuvoOcupacion)}.`
}

function normalizarOrigen(origen: string): OrigenCargo {
  return origen === 'padron' || origen === 'organigrama' || origen === 'manual' ? origen : 'otro'
}

export async function listClasificacionVacantesService(): Promise<ClasificacionVacantesResponse> {
  const cargos = await prisma.cargo.findMany({
    where: { estado: 'validacion_vacante', deletedAt: null },
    select: { id: true, origen: true },
  })

  const cargoIds = cargos.map((c) => c.id)

  if (cargoIds.length === 0) {
    return { total: 0, grupos: [] }
  }

  // Sets de cargoId que cumplen cada dimensión. Una sola query por relación
  // (sin N+1), con distinct por cargoId.
  const [conBaja, conConcurso, conConcursoCph, conConcursoCeetps, conOcupacion] = await Promise.all([
    prisma.baja.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true }, distinct: ['cargoId'] }),
    prisma.concurso.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true }, distinct: ['cargoId'] }),
    prisma.concursoCph.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true }, distinct: ['cargoId'] }),
    prisma.concursoCeetps.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true }, distinct: ['cargoId'] }),
    prisma.ocupacion.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true }, distinct: ['cargoId'] }),
  ])

  const setBaja = new Set(conBaja.map((r) => r.cargoId))
  const setConcursoCph = new Set(conConcursoCph.map((r) => r.cargoId))
  const setConcursoCeetps = new Set(conConcursoCeetps.map((r) => r.cargoId))
  const setConcurso = new Set<string>([
    ...conConcurso.map((r) => r.cargoId),
    ...setConcursoCph,
    ...setConcursoCeetps,
  ])
  const setOcupacion = new Set(conOcupacion.map((r) => r.cargoId))

  const grupos = new Map<string, GrupoClasificacion>()

  for (const cargo of cargos) {
    const tieneBaja = setBaja.has(cargo.id)
    const enConcurso = setConcurso.has(cargo.id)
    const tuvoOcupacion = setOcupacion.has(cargo.id)
    const clave = `${tieneBaja}-${enConcurso}-${tuvoOcupacion}`

    let grupo = grupos.get(clave)
    if (!grupo) {
      const etiquetaConocida = ETIQUETAS_CONOCIDAS[clave]
      grupo = {
        clave,
        tieneBaja,
        enConcurso,
        tuvoOcupacion,
        conteo: 0,
        etiqueta: etiquetaConocida ?? etiquetaAutomatica(tieneBaja, enConcurso, tuvoOcupacion),
        conocido: etiquetaConocida != null,
        porOrigen: { padron: 0, organigrama: 0, manual: 0, otro: 0 },
        porTipoConcurso: { cph: 0, ceetps: 0, sinConcurso: 0 },
      }
      grupos.set(clave, grupo)
    }
    grupo.conteo += 1
    grupo.porOrigen[normalizarOrigen(cargo.origen)] += 1

    // Desglose CPH/CEETPS. Un cargo con concurso de ambos tipos cuenta en los
    // dos; sin concurso de ningún tipo, en `sinConcurso`.
    const esCph = setConcursoCph.has(cargo.id)
    const esCeetps = setConcursoCeetps.has(cargo.id)
    if (esCph) grupo.porTipoConcurso.cph += 1
    if (esCeetps) grupo.porTipoConcurso.ceetps += 1
    if (!esCph && !esCeetps) grupo.porTipoConcurso.sinConcurso += 1
  }

  return {
    total: cargos.length,
    grupos: [...grupos.values()].sort((a, b) => b.conteo - a.conteo),
  }
}

export async function listSoloBajaSialService() {
  // Snapshot SIAL más reciente (pendiente o aprobado)
  const [snapshotSial] = await prisma.$queryRaw<{ id: string; fecha_archivo: Date }[]>`
    SELECT id, fecha_archivo FROM baja_sial_snapshots
    WHERE estado IN ('pendiente', 'aprobado')
    ORDER BY fecha_archivo DESC LIMIT 1
  `
  if (!snapshotSial) return []

  // Snapshot padrón más reciente aprobado
  const [snapshotPadron] = await prisma.$queryRaw<{ id: string; fecha_asignada: Date }[]>`
    SELECT id, fecha_asignada FROM padron_snapshots
    WHERE estado = 'aprobado'
    ORDER BY fecha_asignada DESC LIMIT 1
  `
  if (!snapshotPadron) return []

  // Personas en bajas SIAL que siguen activas en el padrón activo
  // Agrupamos por CUIL para evitar duplicados (una persona puede tener varios cargos en SIAL)
  const rows = await prisma.$queryRaw<{
    cuil_baja: string
    ayn: string
    mot_baja: string | null
    id_sial_rol: string
    hospital_sigla: string
    literal_puesto: string | null
    escalafon: string | null
    cargo_sial: string
    cargo_id: string | null
    cargo_estado: string | null
    cargo_codigo: string | null
  }[]>`
    SELECT DISTINCT ON (REPLACE(bsr.cuil, '-', ''))
      bsr.cuil        AS cuil_baja,
      bsr.ayn,
      bsr.mot_baja,
      ph.id_sial_rol,
      ph.hospital_sigla,
      ph.literal_puesto,
      ph.escalafon,
      bsr.cargo       AS cargo_sial,
      c.id            AS cargo_id,
      c.estado        AS cargo_estado,
      c.codigo        AS cargo_codigo
    FROM baja_sial_registros bsr
    JOIN padron_historico ph
      ON ph.cuil = REPLACE(bsr.cuil, '-', '')
     AND ph.snapshot_id = ${snapshotPadron.id}::uuid
    LEFT JOIN cargos c ON c.id_sial = bsr.cargo
    WHERE bsr.snapshot_id = ${snapshotSial.id}::uuid
    ORDER BY REPLACE(bsr.cuil, '-', ''), bsr.ayn
  `

  return rows.map((r) => ({
    cuil: r.cuil_baja,
    apellidoNombre: r.ayn,
    motivoBaja: r.mot_baja,
    idSialRol: r.id_sial_rol,
    hospitalSigla: r.hospital_sigla,
    literalPuesto: r.literal_puesto,
    escalafon: r.escalafon,
    cargoSial: r.cargo_sial,
    cargoId: r.cargo_id,
    cargoEstado: r.cargo_estado,
    cargoCodigo: r.cargo_codigo,
    sialFecha: snapshotSial.fecha_archivo.toISOString().slice(0, 10),
    padronFecha: snapshotPadron.fecha_asignada.toISOString().slice(0, 10),
  }))
}

export async function listValidacionHistoricoService() {
  // Cargos no_vigente que pasaron por validacion_vacante:
  // cruzamos con diffs de padron eliminados en snapshots aprobados
  const snapshotsAprobados = await prisma.$queryRaw<{ id: string; fecha_archivo: Date }[]>`
    SELECT id, fecha_archivo FROM baja_sial_snapshots
    WHERE estado = 'aprobado'
    ORDER BY fecha_archivo DESC
  `

  const padronSnapshotsAprobados = await prisma.padronSnapshot.findMany({
    where: { estado: 'aprobado' },
    select: { id: true, fechaAsignada: true },
    orderBy: { fechaAsignada: 'desc' },
  })

  const padronSnapshotIds = padronSnapshotsAprobados.map((s) => s.id)

  const diffsPadron = padronSnapshotIds.length > 0
    ? await prisma.padronDiff.findMany({
        where: { tipo: 'eliminado', snapshotId: { in: padronSnapshotIds } },
        select: { valorAnterior: true, snapshotId: true },
      })
    : []

  const idSialEnPadron = new Set<string>()
  for (const d of diffsPadron) {
    try {
      const idSial = JSON.parse(d.valorAnterior ?? '{}').id_sial as string
      if (idSial) idSialEnPadron.add(idSial)
    } catch { /* ignorar */ }
  }

  // Todos los snapshots SIAL aprobados — registros
  const sialSnapshotIds = snapshotsAprobados.map((s) => s.id)
  const registrosSialAprobados = sialSnapshotIds.length > 0
    ? await prisma.bajaSialRegistro.findMany({
        where: { snapshotId: { in: sialSnapshotIds } },
        select: { cargo: true, motBaja: true, snapshotId: true },
        distinct: ['cargo'],
        orderBy: { snapshotId: 'desc' },
      })
    : []
  const sialHistoricoMap = new Map(registrosSialAprobados.map((r) => [r.cargo, r]))

  const cargos = await prisma.cargo.findMany({
    where: {
      estado: 'no_vigente',
      idSial: { in: [...idSialEnPadron] },
    },
    include: {
      hospital: { select: { sigla: true, nombre: true } },
      escalafon: { select: { nombre: true } },
      ocupaciones: {
        include: { persona: { select: { id: true, apellidoNombre: true, cuil: true } } },
        orderBy: { desde: 'desc' },
        take: 1,
      },
    },
    orderBy: { estadoDesde: 'desc' },
    take: 200,
  })

  return cargos.map(({ ocupaciones, estadoDesde, ...c }) => ({
    ...c,
    estadoDesde: estadoDesde?.toISOString().slice(0, 10) ?? null,
    ultimaOcupacion: ocupaciones[0] ?? null,
    motivoBaja: sialHistoricoMap.get(c.idSial ?? '')?.motBaja ?? null,
    enSial: sialHistoricoMap.has(c.idSial ?? ''),
  }))
}

export async function confirmarValidacionService(cargoId: string, actaAdministrativa?: string) {
  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  if (cargo.estado !== 'validacion_vacante') throw AppError.conflict(`El cargo no esta en validacion_vacante (estado actual: ${cargo.estado})`)

  // Fix 1 — Regla 4: la 3ª confirmación (padrón + SIAL + usuario) NO cierra el
  // cargo ni habilita un concurso. El cargo queda en validacion_vacante
  // (pendiente de resolución); el cierre a no_vigente lo hace después el flujo
  // de alta-por-baja según genera_concurso. No se toca `estado` ni
  // `estadoDesde` (conservar estadoDesde mantiene correcto diasEnValidacion).
  return prisma.cargo.update({
    where: { id: cargoId },
    data: datosTrasConfirmar(actaAdministrativa),
  })
}

export async function rechazarValidacionService(cargoId: string) {
  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')
  if (cargo.estado !== 'validacion_vacante') throw AppError.conflict(`El cargo no esta en validacion_vacante (estado actual: ${cargo.estado})`)

  return prisma.$transaction(async (tx) => {
    const ultimaOcup = await tx.ocupacion.findFirst({
      where: { cargoId, hasta: { not: null } },
      orderBy: { hasta: 'desc' },
    })
    if (ultimaOcup) {
      await tx.ocupacion.update({ where: { id: ultimaOcup.id }, data: { hasta: null } })
      await tx.persona.update({ where: { id: ultimaOcup.personaId }, data: { activo: true } })
    }
    // El cargo vuelve a vigente: si se reabrió una ocupación queda 'ocupado';
    // si no, recalcula según concurso/vacante. Se lee tras reabrir la ocupación.
    const subEstado = await recalcularSubEstado(tx, cargoId, 'vigente')
    return tx.cargo.update({
      where: { id: cargoId },
      data: { estado: 'vigente', estadoDesde: null, subEstado },
    })
  })
}

// ─── Importar CSV de bajas CPH ──────────────────────────────────────────────────
// Solo procesa filas de 2026. Match por cargo (id_sial).
// Vincula con BajaSialRegistro del snapshot más reciente para traer motivo.
export async function importarBajasCsvService(buffer: Buffer) {
  const rows: Record<string, string>[] = parseCsv(buffer, {
    columns: true, skip_empty_lines: true, trim: true, relax_quotes: true,
  })

  function fecha(v: string | undefined): Date | null {
    if (!v || v.trim() === '' || v === 'nan') return null
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d
  }
  function str(v: string | undefined): string | null {
    if (!v || v.trim() === '' || v === 'nan') return null
    return v.trim()
  }

  // Cargar mot_baja más reciente por cargo/cuil de todos los snapshots aprobados
  // (un cargo puede estar en snapshots viejos pero no en el más reciente)
  const registrosSial = await prisma.$queryRaw<{ cargo: string; cuil: string; mot_baja: string | null }[]>`
    SELECT DISTINCT ON (cargo) cargo, cuil, mot_baja
    FROM baja_sial_registros bsr
    JOIN baja_sial_snapshots bss ON bss.id = bsr.snapshot_id
    WHERE bss.estado IN ('pendiente', 'aprobado')
    ORDER BY cargo, bss.fecha_archivo DESC
  `
  const sialPorIdSial = new Map(registrosSial.map((r) => [r.cargo, r]))
  const sialPorCuil   = new Map(registrosSial.map((r) => [r.cuil.replace(/-/g, ''), r]))

  let creados = 0, actualizados = 0, noEncontrados = 0, omitidos = 0

  for (const row of rows) {
    // Solo 2026
    const fechaStr = str(row['fecha_de_baja_ampliacion'])
    if (!fechaStr?.startsWith('2026')) { omitidos++; continue }

    const idSial = str(row['cargo'])
    const eeBaja = str(row['ex_baja_ampliacion'])
    if (!idSial) { noEncontrados++; continue }

    const cargo = await prisma.cargo.findFirst({ where: { idSial } })
    if (!cargo) { noEncontrados++; continue }

    const fechaBaja     = fecha(fechaStr)
    const tipoBaja      = str(row['motivo_de_baja'])
    const observaciones = str(row['observaciones'])
    const cuil          = str(row['cuil'])?.replace(/-/g, '')

    // Vincular con BajaSialRegistro para traer motivo (id_sial primero, fallback cuil)
    const sialReg = sialPorIdSial.get(idSial) ?? (cuil ? sialPorCuil.get(cuil) : undefined)
    const motivoSial = sialReg?.mot_baja ?? null

    // Buscar persona por CUIL
    let personaId: string | null = null
    if (cuil) {
      const persona = await prisma.persona.findFirst({ where: { cuil } })
      personaId = persona?.id ?? null
    }

    // Buscar baja existente por cargoId + eeBaja (o solo cargoId si no hay ee)
    const bajaExistente = eeBaja
      ? await prisma.baja.findFirst({ where: { cargoId: cargo.id, eeBaja } })
      : await prisma.baja.findFirst({ where: { cargoId: cargo.id } })

    if (bajaExistente) {
      await prisma.baja.update({
        where: { id: bajaExistente.id },
        data: {
          ...(fechaBaja    && { fechaBaja }),
          ...(tipoBaja     && { tipoBaja }),
          ...(eeBaja       && { eeBaja }),
          ...(personaId    && { personaId }),
          ...(motivoSial   && { motivo: motivoSial }),
          ...(observaciones && { observaciones }),
        },
      })
      actualizados++
    } else {
      await prisma.baja.create({
        data: {
          cargoId:           cargo.id,
          hospitalId:        cargo.hospitalId,
          personaId,
          fechaBaja:         fechaBaja ?? new Date(),
          tipoBaja,
          motivo:            motivoSial,
          eeBaja,
          observaciones,
          generaConcurso:    true,
          estado:            'confirmada',
          tipificadorOrigen: str(row['tipificador_1_origen']) ?? 'Importado CSV',
        },
      })
      creados++
    }
  }

  return { total: rows.length, creados, actualizados, noEncontrados, omitidos }
}

export async function createBajaService(body: CreateBajaBody, usuarioId: string) {
  const cargo = await prisma.cargo.findUnique({ where: { id: body.cargoId } })
  if (!cargo) throw AppError.notFound('Cargo no encontrado')

  const hospital = await prisma.hospital.findUnique({ where: { id: body.hospitalId } })
  if (!hospital) throw AppError.notFound('Hospital no encontrado')

  if (body.personaId) {
    const persona = await prisma.persona.findUnique({ where: { id: body.personaId } })
    if (!persona) throw AppError.notFound('Persona no encontrada')
  }

  if (body.estado === 'anulada') throw AppError.badRequest('Una baja no se puede crear anulada')
  if (body.estado === 'resolucion_a_la_firma') {
    if (body.hospitalId !== cargo.hospitalId) {
      throw AppError.badRequest('El hospital de la baja no coincide con el hospital del cargo')
    }
  } else {
    await validarBajaSobreCargo(body.cargoId, {
      hospitalId: body.hospitalId,
      generaConcurso: body.generaConcurso,
      motivoConcurso: body.motivoConcurso,
    })
  }

  return prisma.$transaction(async (tx) => {
    const baja = await tx.baja.create({
      data: {
        cargoId: body.cargoId,
        hospitalId: body.hospitalId,
        personaId: body.personaId ?? null,
        fechaBaja: body.fechaBaja ? new Date(body.fechaBaja) : new Date(),
        tipoBaja: body.tipoBaja ?? null,
        motivo: body.motivo ?? null,
        tipificadorOrigen: body.tipificadorOrigen ?? null,
        eeBaja: body.eeBaja ?? null,
        partidaPresupuestaria: body.partida ?? null,
        docRespaldatoria: body.docRespaldatoria ?? null,
        fechaPaseParalelo: body.fechaPaseParalelo ? new Date(body.fechaPaseParalelo) : null,
        cargaHoraria: body.cargaHoraria ?? null,
        generaConcurso: body.generaConcurso,
        especialidad: body.especialidad ?? null,
        observaciones: body.observaciones ?? null,
        registradoPorId: usuarioId,
        ...(body.estado && { estado: body.estado as never }),
      },
      include,
    })

    // Borrador iniciado: no tocar el cargo ni crear concurso
    if (body.estado === 'resolucion_a_la_firma') return baja

    // S5-5/S5-7: aplicar lógica de negocio según genera_concurso
    // generaConcurso puede ser undefined si el borrador no pasó por paso 2 —
    // en ese caso tratarlo como false (baja sin concurso) hasta que se confirme
    if (body.generaConcurso === true) {
      // Con concurso: cargo pasa a vigente (sub_estado se recalcula tras crear el concurso)
      await tx.cargo.update({
        where: { id: body.cargoId },
        data: { estado: 'vigente', estadoDesde: new Date() },
      })
      const fechaVacanteCreate = (body.fechaBaja && body.fechaBaja !== '')
        ? body.fechaBaja
        : new Date().toISOString().slice(0, 10)
      await createConcursoTx(
        tx,
        {
          cargoId: body.cargoId,
          hospitalId: body.hospitalId,
          personaId: body.personaId,
          origen: 'Baja',
          fechaVacante: fechaVacanteCreate,
          motivo: body.motivo,
          motivoConcurso: body.motivoConcurso,
          // tipoConcurso null: se define en Etapa 1 del concurso
          tipoConcurso: undefined,
          fechaBaja: fechaVacanteCreate,
          eeBaja: body.eeBaja,
          especialidadSolicitada: body.especialidad ?? undefined,
        },
        usuarioId,
        baja.id
      )
      // Ídem updateBajaService: el concurso sin tipo no recalcula el sub_estado.
      await recalcularSubEstadoCargo(tx, body.cargoId)
      // B-17: el concurso también debe existir en dim_concurso (pestaña Concurso).
      // El código puede haberse recodificado en createConcursoTx (retención: CPH-G-0001 → CPH-G-R-0000N):
      // el concurso dim debe quedar con el código vigente del cargo.
      const cargoActual = await tx.cargo.findUnique({ where: { id: body.cargoId }, select: { codigo: true } })
      await crearDimConcursoDesdeBaja(tx, {
        cargoId: body.cargoId,
        cargoCodigo: cargoActual?.codigo ?? cargo.codigo,
        motivoOrigen: body.motivoConcurso === 'retencion_de_cargo' ? 'retencion_de_cargo' : 'baja',
        codigoRegistroId: cargo.codigoRegistroId,
        hospitalSigla: hospital.sigla,
        eeBaja: body.eeBaja ?? null,
        fechaBaja: new Date(fechaVacanteCreate),
        especialidad: body.especialidad ?? null,
        literalPuesto: cargo.literalPuesto,
      })
    } else {
      // Sin concurso: destino del cargo según lo que eligió el operador
      const destino = body.destinoCargo ?? 'no_vigente'
      if (destino === 'vigente_vacante') {
        const subEstado = await recalcularSubEstado(tx, body.cargoId, 'vigente')
        await tx.cargo.update({
          where: { id: body.cargoId },
          data: { estado: 'vigente', estadoDesde: new Date(), subEstado },
        })
      } else {
        await tx.cargo.update({
          where: { id: body.cargoId },
          data: { estado: 'no_vigente', estadoDesde: new Date(), subEstado: null },
        })
      }
    }

    // S17-2: baja nace confirmada — SGRASV ya tiene la potestad, no necesita
    // autorización del director. El flujo pendiente+autorizacion era incorrecto.
    await tx.baja.update({
      where: { id: baja.id },
      data: { estado: 'confirmada' },
    })

    return tx.baja.findUnique({ where: { id: baja.id }, include })
  }, { timeout: 20000 })  // sube el default de 5s: la tx crea baja + concurso (muchas queries) y contra Neon remoto pasaba el límite (P2028)
}
