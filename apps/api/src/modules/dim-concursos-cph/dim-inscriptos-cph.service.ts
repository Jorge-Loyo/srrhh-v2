// Etapa 3 del wizard CPH sobre dim_*: inscriptos, examen, presentados y orden de mérito.
// Mismas precondiciones y mensajes 409 que concursos-cph/inscriptos.service.ts (legacy, no se importa).
import * as XLSX from 'xlsx'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { TX_OPTS_LARGA } from '../../shared/txOpts.js'
import type { DimInscriptoBody, DimInscriptoPatchBody } from '../../dominio/concursos/dim-concursos-cph.schema.js'
import { dimAssertEtapa2Habilitada, recalcularDimConcursoCph } from './dim-recalcular.js'

function toDate(v: string | null | undefined): Date | null {
  return v ? new Date(v) : null
}
// CUIL/CUIT guardado solo con dígitos; vacío = null.
function normCuil(v: string | null | undefined): string | null {
  const d = (v ?? '').replace(/\D/g, '')
  return d || null
}
async function assertConcursoCph(concursoId: string) {
  const c = await prisma.dimConcurso.findUnique({ where: { id: concursoId }, select: { tipo: true, estado: true } })
  if (!c || c.tipo !== 'cph') throw AppError.notFound('Concurso CPH no encontrado')
  if (c.estado === 'finalizado') throw AppError.conflict('El concurso ya está finalizado')
  return c
}
// Valida el concurso, aplica el bloqueo de nuevo cargo sin autorizar y devuelve el hijo dim_concurso_cph.
async function cargarCph(concursoId: string) {
  await assertConcursoCph(concursoId)
  await dimAssertEtapa2Habilitada(concursoId)
  const cph = await prisma.dimConcursoCph.findUnique({ where: { concursoId } })
  if (!cph) throw AppError.notFound('Concurso CPH no encontrado')
  return cph
}
type Tx = Parameters<typeof recalcularDimConcursoCph>[0]
// Recuenta los inscriptos y persiste qInscriptos (autocalculado) junto con el recálculo de subEstado/estado.
async function recalcularCantidad(tx: Tx, concursoId: string) {
  const total = await tx.dimInscriptoCph.count({ where: { concursoId } })
  await recalcularDimConcursoCph(tx, concursoId, { qInscriptos: total })
  return total
}
async function assertInscripto(concursoId: string, inscriptoId: string) {
  const inscripto = await prisma.dimInscriptoCph.findUnique({ where: { id: inscriptoId } })
  if (!inscripto || inscripto.concursoId !== concursoId) throw AppError.notFound('Inscripto no encontrado')
  return inscripto
}

export async function listDimInscriptosCphService(concursoId: string) {
  await assertConcursoCph(concursoId)
  return prisma.dimInscriptoCph.findMany({
    where: { concursoId },
    orderBy: [{ ordenMerito: { nulls: 'last', sort: 'asc' } }, { apellido: 'asc' }],
  })
}

export async function createDimInscriptoCphService(concursoId: string, body: DimInscriptoBody) {
  await cargarCph(concursoId)
  const cuil = normCuil(body.cuil)
  // Vincular persona si el cuil existe en el padrón
  let personaId: string | undefined
  if (cuil) {
    const persona = await prisma.persona.findUnique({ where: { cuil }, select: { id: true } })
    if (persona) personaId = persona.id
  }
  return prisma.$transaction(async (tx) => {
    const inscripto = await tx.dimInscriptoCph.create({
      data: {
        concursoId,
        ...(personaId && { personaId }),
        apellido: body.apellido,
        nombre: body.nombre,
        dni: body.dni ?? null,
        cuil,
        sexo: body.sexo ?? null,
        fechaNacimiento: toDate(body.fechaNacimiento),
        nacionalidad: body.nacionalidad ?? null,
        telefono: body.telefono ?? null,
        email: body.email ?? null,
        titulo: body.titulo ?? null,
        matricula: body.matricula ?? null,
        especialidad: body.especialidad ?? null,
        observaciones: body.observaciones ?? null,
      },
    })
    await recalcularCantidad(tx, concursoId)
    return inscripto
  }, TX_OPTS_LARGA)
}

export async function updateDimInscriptoCphService(concursoId: string, inscriptoId: string, body: DimInscriptoPatchBody) {
  await cargarCph(concursoId)
  await assertInscripto(concursoId, inscriptoId)
  return prisma.dimInscriptoCph.update({
    where: { id: inscriptoId },
    data: {
      ...(body.apellido !== undefined && { apellido: body.apellido }),
      ...(body.nombre !== undefined && { nombre: body.nombre }),
      ...(body.dni !== undefined && { dni: body.dni }),
      ...(body.cuil !== undefined && { cuil: normCuil(body.cuil) }),
      ...(body.sexo !== undefined && { sexo: body.sexo }),
      ...(body.fechaNacimiento !== undefined && { fechaNacimiento: toDate(body.fechaNacimiento) }),
      ...(body.nacionalidad !== undefined && { nacionalidad: body.nacionalidad }),
      ...(body.telefono !== undefined && { telefono: body.telefono }),
      ...(body.email !== undefined && { email: body.email }),
      ...(body.titulo !== undefined && { titulo: body.titulo }),
      ...(body.matricula !== undefined && { matricula: body.matricula }),
      ...(body.especialidad !== undefined && { especialidad: body.especialidad }),
      ...(body.presentoExamen !== undefined && { presentoExamen: body.presentoExamen }),
      ...(body.nota !== undefined && { nota: body.nota }),
      ...(body.ordenMerito !== undefined && { ordenMerito: body.ordenMerito }),
      ...(body.observaciones !== undefined && { observaciones: body.observaciones }),
    },
  })
}

export async function deleteDimInscriptoCphService(concursoId: string, inscriptoId: string) {
  await cargarCph(concursoId)
  await assertInscripto(concursoId, inscriptoId)
  await prisma.$transaction(async (tx) => {
    await tx.dimInscriptoCph.delete({ where: { id: inscriptoId } })
    await recalcularCantidad(tx, concursoId)
  }, TX_OPTS_LARGA)
  return { ok: true }
}

// ── Importación Excel/CSV ────────────────────────────────────────────────────
// Acepta .xlsx/.xls/.csv. Encabezados flexibles (acentos, mayúsculas, sinónimos); solo apellido y nombre
// son obligatorios, las filas sin ambos se ignoran.
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
type CampoTextoInscripto = keyof DimInscriptoBody
const HEADERS: Record<string, CampoTextoInscripto> = {
  apellido: 'apellido',
  apellidos: 'apellido',
  nombre: 'nombre',
  nombres: 'nombre',
  dni: 'dni',
  documento: 'dni',
  'nro documento': 'dni',
  'numero de documento': 'dni',
  cuil: 'cuil',
  cuit: 'cuil',
  sexo: 'sexo',
  genero: 'sexo',
  'fecha de nacimiento': 'fechaNacimiento',
  'fecha nacimiento': 'fechaNacimiento',
  nacimiento: 'fechaNacimiento',
  nacionalidad: 'nacionalidad',
  telefono: 'telefono',
  'telefono celular': 'telefono',
  celular: 'telefono',
  tel: 'telefono',
  email: 'email',
  correo: 'email',
  mail: 'email',
  'correo electronico': 'email',
  titulo: 'titulo',
  matricula: 'matricula',
  'matricula profesional': 'matricula',
  especialidad: 'especialidad',
  observaciones: 'observaciones',
  observacion: 'observaciones',
}
// Convierte un valor de celda de fecha (string o serial de Excel) a YYYY-MM-DD.
function celdaAFecha(v: unknown): string | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
  }
  const s = String(v).trim()
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  return null
}

export async function importarDimInscriptosCphService(concursoId: string, buffer: Buffer) {
  await cargarCph(concursoId)
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw AppError.badRequest('El archivo no tiene hojas de datos')
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })

  let ignorados = 0
  const datos: DimInscriptoBody[] = []
  for (const fila of filas) {
    const registro: Partial<Record<CampoTextoInscripto, string>> = {}
    for (const [col, valor] of Object.entries(fila)) {
      const campo = HEADERS[norm(col)]
      if (!campo) continue
      const val = campo === 'fechaNacimiento' ? celdaAFecha(valor) : String(valor ?? '').trim()
      if (val) registro[campo] = val
    }
    if (!registro.apellido || !registro.nombre) {
      ignorados++
      continue
    }
    datos.push({ apellido: registro.apellido, nombre: registro.nombre, ...registro })
  }

  return prisma.$transaction(async (tx) => {
    if (datos.length > 0) {
      await tx.dimInscriptoCph.createMany({
        data: datos.map((d) => ({
          concursoId,
          apellido: d.apellido,
          nombre: d.nombre,
          dni: d.dni ?? null,
          cuil: normCuil(d.cuil),
          sexo: d.sexo ?? null,
          fechaNacimiento: toDate(d.fechaNacimiento),
          nacionalidad: d.nacionalidad ?? null,
          telefono: d.telefono ?? null,
          email: d.email ?? null,
          titulo: d.titulo ?? null,
          matricula: d.matricula ?? null,
          especialidad: d.especialidad ?? null,
        })),
      })
    }
    const total = await recalcularCantidad(tx, concursoId)
    return { creados: datos.length, ignorados, total }
  }, TX_OPTS_LARGA)
}

// ── Inscripción / examen ─────────────────────────────────────────────────────
// "Publicar fechas de inscripción": guarda desde/hasta (si vienen) y cierra el período.
export async function cerrarInscripcionDimCphService(
  concursoId: string,
  body: { fechaInscDesde?: string | null; fechaInscHasta?: string | null },
) {
  const c = await cargarCph(concursoId)
  const fechaInscDesde = body.fechaInscDesde ? new Date(body.fechaInscDesde) : c.fechaInscDesde
  const fechaInscHasta = body.fechaInscHasta ? new Date(body.fechaInscHasta) : c.fechaInscHasta
  if (!fechaInscDesde || !fechaInscHasta) {
    throw AppError.conflict('Cargá las fechas de inscripción (desde y hasta) antes de publicarlas.')
  }
  if (c.fechaExamen) throw AppError.conflict('El examen ya fue publicado; las inscripciones ya están cerradas.')
  if (c.inscripcionCerrada) throw AppError.conflict('Las fechas de inscripción ya fueron publicadas.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, {
      fechaInscDesde,
      fechaInscHasta,
      inscripcionCerrada: true,
      fechaCierreInscripcion: new Date(),
    })
    return cph
  }, TX_OPTS_LARGA)
}

// Reabre el período de inscripción, solo si el examen todavía no fue publicado.
export async function reabrirInscripcionDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.inscripcionCerrada) throw AppError.conflict('Las inscripciones no están cerradas.')
  if (c.fechaExamen) throw AppError.conflict('No se puede reabrir: el examen ya fue publicado.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { inscripcionCerrada: false, fechaCierreInscripcion: null })
    return cph
  }, TX_OPTS_LARGA)
}

// "Publicar examen": exige inscripción publicada y fecha de examen.
export async function publicarExamenDimCphService(concursoId: string, fechaExamenStr?: string | null) {
  const c = await cargarCph(concursoId)
  if (!c.inscripcionCerrada) throw AppError.conflict('Publicá primero las fechas de inscripción.')
  const fechaExamen = fechaExamenStr ? new Date(fechaExamenStr) : c.fechaExamen
  if (!fechaExamen) throw AppError.conflict('Cargá la fecha de examen antes de publicarla.')
  if (c.fechaExamen) throw AppError.conflict('El examen ya fue publicado.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { fechaExamen })
    return cph
  }, TX_OPTS_LARGA)
}

// Despublica el examen: solo si los presentados no están confirmados.
export async function despublicarExamenDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.fechaExamen) throw AppError.conflict('El examen no está publicado.')
  if (c.presentadosConfirmados) throw AppError.conflict('Revertí primero la confirmación de presentados.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { fechaExamen: null })
    return cph
  }, TX_OPTS_LARGA)
}

// ── Presentados ──────────────────────────────────────────────────────────────
export async function confirmarPresentadosDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.fechaExamen) throw AppError.conflict('Cargá la fecha de examen antes de confirmar los presentados.')
  if (c.presentadosConfirmados) throw AppError.conflict('Los presentados ya fueron confirmados.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { presentadosConfirmados: true })
    return cph
  }, TX_OPTS_LARGA)
}

export async function revertirPresentadosDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.presentadosConfirmados) throw AppError.conflict('Los presentados no están confirmados.')
  if (c.ordenMeritoConfirmado) throw AppError.conflict('Revertí primero la confirmación del orden de mérito.')
  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { presentadosConfirmados: false })
    return cph
  }, TX_OPTS_LARGA)
}

// ── Orden de mérito ──────────────────────────────────────────────────────────
// Requiere presentados confirmados y todos los presentados con posición única. Crea el OM vigente por 6 meses
// (reemplaza cualquier OM previo del concurso).
export async function confirmarOrdenMeritoDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.presentadosConfirmados) throw AppError.conflict('Confirmá primero los presentados al examen.')
  if (c.ordenMeritoConfirmado) throw AppError.conflict('El orden de mérito ya fue confirmado.')

  const presentados = await prisma.dimInscriptoCph.findMany({
    where: { concursoId, presentoExamen: true },
    orderBy: { ordenMerito: 'asc' },
  })
  if (presentados.length === 0) throw AppError.conflict('No hay inscriptos presentados para armar el orden de mérito.')
  const sinPos = presentados.filter((p) => p.ordenMerito == null)
  if (sinPos.length > 0) throw AppError.conflict(`Faltan asignar ${sinPos.length} posición(es) del orden de mérito.`)
  const posiciones = presentados.map((p) => p.ordenMerito as number)
  if (new Set(posiciones).size !== posiciones.length) throw AppError.conflict('Hay posiciones repetidas en el orden de mérito.')
  // P6: el OM dim exige CUIL de 11 dígitos (único por OM); el legacy usaba '00000000000'.
  const cuiles = presentados.map((p) => normCuil(p.cuil))
  const sinCuil = presentados.filter((_, i) => cuiles[i]?.length !== 11)
  if (sinCuil.length > 0) {
    throw AppError.conflict(
      `Cargá el CUIL (11 dígitos) de: ${sinCuil.map((p) => `${p.apellido}, ${p.nombre}`).join('; ')}.`,
    )
  }
  if (new Set(cuiles).size !== cuiles.length) throw AppError.conflict('Hay presentados con el mismo CUIL.')

  const padre = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    select: { eeConcurso: true, especialidad: { select: { nombre: true } } },
  })
  const fechaPublicacion = new Date()
  const fechaVencimiento = new Date(fechaPublicacion)
  fechaVencimiento.setMonth(fechaVencimiento.getMonth() + 6)
  const especialidadOm = c.especialidadSolicitada ?? padre?.especialidad?.nombre ?? 'SIN ESPECIALIDAD'

  return prisma.$transaction(async (tx) => {
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, {
      ordenMeritoConfirmado: true,
      fechaOrdenMerito: fechaPublicacion,
    })
    await tx.dimOrdenMeritoCph.deleteMany({ where: { concursoId } })
    await tx.dimOrdenMeritoCph.create({
      data: {
        concursoId,
        especialidad: especialidadOm,
        puesto: c.puestoSolicitado ?? null,
        expediente: padre?.eeConcurso ?? null,
        fechaPublicacion,
        fechaVencimiento,
        estado: 'vigente',
        integrantes: {
          create: presentados.map((p, i) => ({
            personaId: p.personaId ?? null,
            cuil: cuiles[i] as string,
            apellidoNombre: `${p.apellido}, ${p.nombre}`,
            especialidad: p.especialidad,
            posicion: p.ordenMerito as number,
          })),
        },
      },
    })
    return cph
  }, TX_OPTS_LARGA)
}

export async function revertirOrdenMeritoDimCphService(concursoId: string) {
  const c = await cargarCph(concursoId)
  if (!c.ordenMeritoConfirmado) throw AppError.conflict('El orden de mérito no está confirmado.')
  // No revertir si algún integrante ya fue tomado por otro concurso (rompería la trazabilidad).
  const usados = await prisma.dimOrdenMeritoIntegranteCph.count({
    where: { ordenMerito: { concursoId }, designado: true },
  })
  if (usados > 0) {
    throw AppError.conflict('No se puede revertir: ya hay integrantes de este orden de mérito designados en otros concursos.')
  }
  return prisma.$transaction(async (tx) => {
    await tx.dimOrdenMeritoCph.deleteMany({ where: { concursoId } })
    const { cph } = await recalcularDimConcursoCph(tx, concursoId, { ordenMeritoConfirmado: false, fechaOrdenMerito: null })
    return cph
  }, TX_OPTS_LARGA)
}
