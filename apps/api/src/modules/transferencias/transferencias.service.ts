import { normalizarTexto } from '@srrhh/utils'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import type { DeclararTransferenciaBody, TransferenciasQuery } from './transferencias.schema.js'
import { prefijoCodigoMsgc } from '../../shared/acronimoMsgc.js'
import { siguienteCodigoCargoDim } from '../../shared/codigoCargoDim.js'
import { detectarTipo } from '../carga-semanal/carga-semanal.schema.js'

// G-J1 — transferencias declaradas (dim_transferencias_declaradas).
// declarada -> en_padron (la carga semanal cargos_salud trae el CUIL en la sigla
// destino) -> confirmada (se usa el cargo del puesto o se crea en dim_cargos y se vincula a su actividad).

type Fila = Awaited<ReturnType<typeof prisma.dimTransferenciaDeclarada.findFirstOrThrow>>

function aDto(t: Fila) {
  return {
    id: t.id,
    apellido: t.apellido,
    nombre: t.nombre,
    cuil: t.cuil,
    siglaOrigen: t.siglaOrigen,
    siglaDestino: t.siglaDestino,
    estado: t.estado,
    declaradaAt: t.createdAt,
    enPadron: t.estado !== 'declarada',
    aparecioEnPadronAt: t.aparecioEnPadronAt,
    aparecioSesionId: t.aparecioSesionId,
    idSialRolPadron: t.idSialRolPadron,
    codigoRegistro: t.codigoRegistro,
    codigoCargo: t.codigoCargo,
    confirmadaAt: t.confirmadaAt,
  }
}

// --- POST / --- declarar -----------------------------------------------------
export async function declararTransferenciaService(body: DeclararTransferenciaBody, usuarioId?: string) {
  const efectores = await prisma.dimEfectores.findMany({
    where: { sigla: { in: [body.siglaOrigen, body.siglaDestino] } },
    select: { sigla: true },
  })
  const conocidas = new Set(efectores.map((e) => e.sigla))
  for (const s of [body.siglaOrigen, body.siglaDestino]) {
    if (!conocidas.has(s)) throw AppError.badRequest(`La sigla ${s} no existe en el catálogo de efectores`)
  }

  if (body.codigoRegistro) {
    const carrera = await prisma.dimCarreras.findUnique({ where: { codigoRegistro: body.codigoRegistro }, select: { codigoRegistro: true } })
    if (!carrera) throw AppError.badRequest(`La carrera ${body.codigoRegistro} no existe en el catálogo de carreras`)
  }
  const duplicada = await prisma.dimTransferenciaDeclarada.findFirst({
    where: { cuil: body.cuil, siglaDestino: body.siglaDestino, estado: { in: ['declarada', 'en_padron'] } },
    select: { id: true },
  })
  if (duplicada) throw AppError.conflict('Ya hay una transferencia pendiente para ese CUIL hacia esa sigla')

  const creada = await prisma.dimTransferenciaDeclarada.create({
    data: {
      apellido: normalizarTexto(body.apellido) ?? body.apellido,
      nombre: normalizarTexto(body.nombre) ?? body.nombre,
      cuil: body.cuil,
      siglaOrigen: body.siglaOrigen,
      siglaDestino: body.siglaDestino,
      codigoRegistro: body.codigoRegistro ?? null,
      declaradaPorId: usuarioId ?? null,
    },
  })

  // Si el CUIL ya figura en el último padrón cargado, queda detectada de inmediato.
  const ultima = await ultimaSesionConCargosSalud()
  if (ultima) await detectarTransferenciasEnPadron(ultima)

  const actual = await prisma.dimTransferenciaDeclarada.findUniqueOrThrow({ where: { id: creada.id } })
  return aDto(actual)
}

// Última carga semanal confirmada que incluyó un archivo Cargos_salud. Una sesión
// con varios archivos guarda en `tipo` solo el primero (ver B-5 en el sprint 31),
// así que también se mira el nombre de cada archivo.
async function ultimaSesionConCargosSalud(): Promise<string | null> {
  const sesiones = await prisma.dimCargaSesion.findMany({
    where: { estado: 'completado' },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { id: true, tipo: true, archivos: { select: { filename: true } } },
  })
  const hallada = sesiones.find(
    (s) => s.tipo === 'cargos_salud' || s.archivos.some((a) => detectarTipo(a.filename) === 'cargos_salud'),
  )
  return hallada?.id ?? null
}

// --- GET / --- listar --------------------------------------------------------
export async function listTransferenciasService(query: TransferenciasQuery) {
  const filas = await prisma.dimTransferenciaDeclarada.findMany({
    where: {
      ...(query.estado && { estado: query.estado }),
      ...(query.siglaDestino && { siglaDestino: query.siglaDestino }),
    },
    orderBy: { createdAt: 'desc' },
  })
  return filas.map(aDto)
}

// --- Detección en padrón -----------------------------------------------------
// Se llama al confirmar una carga semanal cargos_salud (después de escribir
// dim_puestos y el snapshot de la sesión) y al declarar. Marca como en_padron
// las transferencias declaradas cuyo CUIL figura en el snapshot de la sesión en
// un puesto cuya sigla (dim_puestos.efector) es la sigla destino.
export async function detectarTransferenciasEnPadron(sesionId: string): Promise<number> {
  const pendientes = await prisma.dimTransferenciaDeclarada.findMany({ where: { estado: 'declarada' } })
  if (pendientes.length === 0) return 0

  const snapshot = await prisma.dimCargaPadronSnapshot.findMany({
    where: { sesionId, cuil: { in: [...new Set(pendientes.map((p) => p.cuil))] } },
    select: { cuil: true, idSialRol: true, cargoHasta: true },
  })
  if (snapshot.length === 0) return 0

  const puestos = await prisma.dimPuestos.findMany({
    where: { idSialRol: { in: snapshot.map((s) => s.idSialRol) } },
    select: { idSialRol: true, hospitalSigla: true },
  })
  const siglaPorRol = new Map(puestos.map((p) => [p.idSialRol, (p.hospitalSigla ?? '').toUpperCase()]))

  let detectadas = 0
  const ahora = new Date()
  for (const t of pendientes) {
    const candidatos = snapshot
      .filter((s) => s.cuil === t.cuil && siglaPorRol.get(s.idSialRol) === t.siglaDestino.toUpperCase())
      // prefiere el puesto sin fecha de fin
      .sort((a, b) => Number(a.cargoHasta !== null) - Number(b.cargoHasta !== null))
    const hallado = candidatos[0]
    if (!hallado) continue
    await prisma.dimTransferenciaDeclarada.update({
      where: { id: t.id },
      data: {
        estado: 'en_padron',
        aparecioEnPadronAt: ahora,
        aparecioSesionId: sesionId,
        idSialRolPadron: hallado.idSialRol,
      },
    })
    detectadas++
  }
  return detectadas
}

// --- POST /:id/confirmar --- crear/vincular el cargo en dim_cargos -----------
// X-5: la carrera declarada (o la del puesto si no se declaró) define el formato
// del código en dim_cargos: PREFIX-NNNNN con el acrónimo MSGC (acronimoMsgc.ts) y
// el siguiente número libre. Si no hay regla de acrónimo para esa carrera/literal,
// el código sigue siendo el id_sial_rol del puesto (convención de cargos-salud).
export async function confirmarTransferenciaService(id: string, usuarioId?: string) {
  const t = await prisma.dimTransferenciaDeclarada.findUnique({ where: { id } })
  if (!t) throw AppError.notFound('Transferencia no encontrada')
  if (t.estado === 'confirmada') throw AppError.conflict('La transferencia ya fue confirmada')
  if (t.estado !== 'en_padron' || !t.idSialRolPadron) {
    throw AppError.conflict('La persona todavía no apareció en el padrón semanal en la sigla destino')
  }

  const puesto = await prisma.dimPuestos.findUnique({
    where: { idSialRol: t.idSialRolPadron },
    select: { idSialRol: true, codigoRegistro: true, literalPuesto: true, especialidad: true, hospitalSigla: true },
  })
  if (!puesto) throw AppError.notFound('El puesto del padrón ya no existe en dim_puestos')
  if ((puesto.hospitalSigla ?? '').toUpperCase() !== t.siglaDestino.toUpperCase()) {
    throw AppError.conflict(`El puesto ya no figura en ${t.siglaDestino} (ahora: ${puesto.hospitalSigla ?? 'sin sigla'})`)
  }

  // X-7: la transferencia no valida contra el POU (la validación POU queda en las operaciones de la POU, D2).
  // Solo exige un CUIL cargado en el padrón y un puesto en dim_puestos según lo declarado.

  const cr = t.codigoRegistro ?? puesto.codigoRegistro
  const prefijo = cr ? prefijoCodigoMsgc({ cr, literalPuesto: puesto.literalPuesto ?? '', tieneLineaArbol: false }) : null
  const ahora = new Date()
  return prisma.$transaction(async (tx) => {
    // Cargo ≠ puesto: la carga semanal ya le deja cargo a casi todos los puestos, en su actividad abierta.
    // Ese manda; si no tiene, vale uno con el id_sial_rol como código y, si tampoco, se crea.
    const actividad = await tx.dimActividadHechos.findFirst({
      where: { idSialRol: puesto.idSialRol, fechaHasta: null },
      select: { codigoCargo: true },
    })
    const cargoDeActividad = actividad?.codigoCargo ?? null
    let codigoCargo = cargoDeActividad ?? puesto.idSialRol
    const existente = await tx.dimCargos.findUnique({ where: { codigoCargo }, select: { efector: true } })
    if (!existente && !cargoDeActividad && prefijo) codigoCargo = await siguienteCodigoCargoDim(prefijo, tx)
    if (!existente) {
      await tx.dimCargos.create({
        data: {
          codigoCargo,
          codigoRegistro: cr,
          efector: t.siglaDestino,
          literalPuestoLegacy: puesto.literalPuesto,
          especialidadLegacy: puesto.especialidad,
          estado: DIM_CARGO_ESTADO.VIGENTE,
          subEstado: DIM_CARGO_SUB_ESTADO.OCUPADO,
        },
      })
    } else if ((existente.efector ?? '').toUpperCase() !== t.siglaDestino.toUpperCase()) {
      throw AppError.conflict(`El cargo ${codigoCargo} existe en otro efector (${existente.efector ?? 'sin efector'})`)
    }
    // La actividad sin código queda en el cargo, y el puesto deja de estar pendiente en "Puestos sin cargo".
    if (actividad && !cargoDeActividad) {
      await tx.dimActividadHechos.updateMany({
        where: { idSialRol: puesto.idSialRol, fechaHasta: null, codigoCargo: null },
        data: { codigoCargo },
      })
      await tx.dimIncidencia.updateMany({
        where: { idSialRol: puesto.idSialRol, tipo: 'puesto_nuevo_gestionable', estado: 'pendiente' },
        data: { estado: 'resuelta', codigoCargo, resolucion: `Transferencia confirmada: cargo ${codigoCargo}` },
      })
    }
    // Guarda contra doble confirmación concurrente: solo una pasa de en_padron a confirmada.
    const { count } = await tx.dimTransferenciaDeclarada.updateMany({
      where: { id, estado: 'en_padron' },
      data: { estado: 'confirmada', codigoCargo, confirmadaPorId: usuarioId ?? null, confirmadaAt: ahora },
    })
    if (count === 0) throw AppError.conflict('La transferencia ya fue confirmada')
    return aDto(await tx.dimTransferenciaDeclarada.findUniqueOrThrow({ where: { id } }))
  })
}

// --- DELETE /:id ---------------------------------------------------------------
export async function eliminarTransferenciaService(id: string) {
  const t = await prisma.dimTransferenciaDeclarada.findUnique({ where: { id }, select: { estado: true } })
  if (!t) throw AppError.notFound('Transferencia no encontrada')
  if (t.estado === 'confirmada') throw AppError.conflict('No se puede eliminar una transferencia confirmada')
  await prisma.dimTransferenciaDeclarada.delete({ where: { id } })
}
