import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { generarPdfGrupoSolicitudesAltaService } from '../solicitudes-alta/solicitudes-alta.pdf.js'
import type { GestionesConcursoQuery } from './dim-gestiones-concurso.schema.js'

const ESTADOS_SOLICITUD = ['aprobada', 'rechazada'] as const

function normalizar(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

// Reproduce la regla de unificadorPuesto del legacy ('Suplente de Guardia' / 'Jefaturas') a partir del
// literal del puesto, porque dim_* no guarda el unificador.
export function esSuplenteDeGuardia(puesto: string | null | undefined): boolean {
  return /sup.*guardia/.test(normalizar(puesto))
}
// Puestos de conducción en los documentos (Jorge, 14/12/2026): con su nivel y la repartición que conducen.
// "jefe division (04)" + "div anatomia patologica" → "Jefe de División (04) - Div anatomia patologica".
const NOMBRE_CONDUCCION: [RegExp, string][] = [
  [/^jefe (de )?division\b/, 'Jefe de División'],
  [/^jefe (de )?departamento\b/, 'Jefe de Departamento'],
  [/^jefe (de )?seccion\b/, 'Jefe de Sección'],
  [/^jefe (de )?unidad\b/, 'Jefe de Unidad'],
  [/^jefe (de )?servicio\b/, 'Jefe de Servicio'],
  [/^sub-?director\b/, 'Subdirector'],
  [/^director\b/, 'Director'],
]
export function puestoParaDocumento(
  puesto: string | null | undefined,
  reparticion: string | null | undefined,
): string | null {
  if (!puesto) return puesto ?? null
  if (!/\(\s*\d+\s*\)\s*$/.test(puesto)) return puesto
  const nivel = /\(\s*(\d+)\s*\)\s*$/.exec(puesto)![1]
  const sinNivel = puesto.replace(/\s*\(\s*\d+\s*\)\s*$/, '').trim()
  const n = normalizar(sinNivel)
  const nombre = `${
    NOMBRE_CONDUCCION.find(([re]) => re.test(n))?.[1] ??
    sinNivel.charAt(0).toUpperCase() + sinNivel.slice(1).toLowerCase()
  } (${nivel})`
  const rep = reparticion?.trim()
  return rep ? `${nombre} - ${rep.charAt(0).toUpperCase()}${rep.slice(1)}` : nombre
}
/** Código del cargo al que reemplaza un R-/TTR-: de ahí sale la repartición de la jefatura. */
export function codigoBaseDeReemplazo(codigo: string): string {
  return codigo.replace(/^(R-|TTR-)/, '').replace(/-(TTR|R)$/, '')
}
/**
 * Repartición de un cargo que todavía no tuvo ocupante (un TTR/R- o una vacante nueva): la asignada a mano o,
 * si no hay, la del último puesto de su cargo base (el que se retiene o se reemplaza).
 */
async function reparticionDeCargoSinActividad(codigoCargo: string): Promise<string | null> {
  const asignada = await prisma.$queryRaw<{ nombre: string | null }[]>(Prisma.sql`
    SELECT og.desc_rep AS nombre FROM dim_cargos_reparticion r
    LEFT JOIN dim_organigrama og ON og.codigo_reparticion = r.codigo_reparticion
    WHERE r.codigo_cargo = ${codigoCargo} LIMIT 1`)
  if (asignada[0]?.nombre) return asignada[0].nombre
  const cargo = await prisma.dimCargos.findUnique({ where: { codigoCargo }, select: { cargoBaseCodigo: true, cargoRetenidoCodigo: true } })
  const base = cargo?.cargoBaseCodigo ?? cargo?.cargoRetenidoCodigo ?? codigoBaseDeReemplazo(codigoCargo)
  if (!base || base === codigoCargo) return null
  const act = await prisma.dimActividadHechos.findFirst({
    where: { codigoCargo: base },
    orderBy: [{ fechaDesde: 'desc' }, { id: 'desc' }],
    select: { idSialRol: true },
  })
  if (!act) return null
  return (await prisma.dimPuestos.findUnique({ where: { idSialRol: act.idSialRol }, select: { descRep: true } }))?.descRep ?? null
}
/** Fecha de calendario AAAA-MM-DD (sin hora, para que no la corra la zona horaria). */
function aDia(d: Date | string | null): string | null {
  if (!d) return null
  return (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10)
}

/**
 * Fecha que va en los documentos de inicio (Jorge, 15/12/2026): siempre la del padrón o Bajas SIAL, nunca otra.
 *  - Baja: el fin del puesto de la baja (dim_puestos.puesto_hasta, que carga Cargos Salud o Bajas Salud).
 *  - Retención: el día en que la persona empezó el cargo por el que retiene: el otro puesto suyo con el mismo
 *    documento de respaldo de la situación de revista (o, si no hay, el último que empezó).
 *  - Cobertura y ampliación no tienen fecha en el padrón: null (se usa la del documento de origen).
 */
export async function fechaBajaDelPadron(
  motivoOrigen: string | null,
  idSialRol: string | null,
): Promise<string | null> {
  if (!idSialRol) return null
  const m = (motivoOrigen ?? '').toLowerCase()
  const puesto = await prisma.dimPuestos.findUnique({
    where: { idSialRol },
    select: { puestoHasta: true, situacionRevista: true, srDocRespald: true },
  })
  if (!puesto) return null
  // Retención: por el motivo, o porque el rol sigue en el padrón en retención (sin fecha de fin).
  const esRetencion =
    m.startsWith('retencion') ||
    (!puesto.puestoHasta && (puesto.situacionRevista ?? '').toLowerCase().startsWith('retencion'))
  if (!esRetencion)
    return m.startsWith('cobertura') || m === 'ampliacion' ? null : aDia(puesto.puestoHasta)
  const filas = await prisma.$queryRaw<{ desde: Date | null }[]>(Prisma.sql`
    SELECT p2.puesto_desde AS desde
    FROM dim_actividad_hechos a
    JOIN dim_actividad_hechos o ON o.cuil = a.cuil AND o.id_sial_rol <> a.id_sial_rol AND o.fecha_hasta IS NULL
    JOIN dim_puestos p2 ON p2.id_sial_rol = o.id_sial_rol
    WHERE a.id_sial_rol = ${idSialRol} AND a.cuil IS NOT NULL AND p2.puesto_desde IS NOT NULL
    ORDER BY (p2.sr_doc_respald = ${puesto.srDocRespald ?? ''} OR p2.doc_respald_alta = ${puesto.srDocRespald ?? ''}) DESC, p2.puesto_desde DESC
    LIMIT 1`)
  return aDia(filas[0]?.desde ?? null)
}
export function esJefaturaPuesto(puesto: string | null | undefined): boolean {
  return /^jef[ea]\b/.test(normalizar(puesto))
}

/**
 * Carga horaria de los enfermeros (carrera 87) para los documentos de inicio: Enfermero ATP 18 hs, Enfermero ATC
 * 35 hs. Manda la especialidad (Enfermeros ATP / ATC); si no la dice, el código del cargo (ENF-ATP- es ATP, ENF- es
 * ATC); sin código, un puesto de enfermería va como ATC. Las jefaturas (ENF-J-) y los no enfermeros no llevan.
 */
export function cargaHorariaEnfermeria(c: {
  codigoRegistro: string | null
  codigoCargo: string | null
  puesto: string | null
  especialidad: string | null
}): { horas: number; regimen: 'ATP' | 'ATC' } | null {
  if (c.codigoRegistro !== '87') return null
  const ATP = { horas: 18, regimen: 'ATP' as const }
  const ATC = { horas: 35, regimen: 'ATC' as const }
  const esp = normalizar(c.especialidad)
  if (/\batp\b/.test(esp)) return ATP
  if (/\batc\b/.test(esp)) return ATC
  const codigo = (c.codigoCargo ?? '').toUpperCase()
  if (codigo.startsWith('ENF-ATP-')) return ATP
  if (codigo.startsWith('ENF-J-')) return null
  if (codigo.startsWith('ENF-')) return ATC
  if (codigo) return null
  const puesto = normalizar(c.puesto)
  if (
    puesto.includes('enfermer') &&
    !puesto.startsWith('auxiliar') &&
    !puesto.startsWith('cuidador') &&
    !/^jef/.test(puesto)
  )
    return ATC
  return null
}

export const DOCUMENTOS_INICIO = ['validacion', 'autorizacion'] as const
export type DocumentoInicio = (typeof DOCUMENTOS_INICIO)[number]

/** Guarda la versión editada de un documento de inicio (reemplaza la anterior). */
export async function guardarDocumentoEditadoService(
  concursoId: string,
  documento: DocumentoInicio,
  contenido: unknown,
  usuarioId: string,
) {
  const c = await prisma.dimConcurso.findUnique({ where: { id: concursoId }, select: { id: true } })
  if (!c) throw AppError.notFound('Concurso no encontrado')
  const r = await prisma.dimConcursoDocumento.upsert({
    where: { concursoId_documento: { concursoId, documento } },
    create: {
      concursoId,
      documento,
      contenido: contenido as Prisma.InputJsonValue,
      editadoPorId: usuarioId,
    },
    update: { contenido: contenido as Prisma.InputJsonValue, editadoPorId: usuarioId },
  })
  return { documento: r.documento, contenido: r.contenido, updatedAt: r.updatedAt }
}

/** Borra la versión editada: el documento vuelve a generarse con los datos del concurso. */
export async function borrarDocumentoEditadoService(
  concursoId: string,
  documento: DocumentoInicio,
) {
  await prisma.dimConcursoDocumento.deleteMany({ where: { concursoId, documento } })
  return { documento }
}

/** concursoId de una gestión (para editar sus documentos desde Cobertura de vacantes). */
export async function concursoDeGestion(id: string): Promise<string> {
  const g = await prisma.dimGestionConcurso.findUnique({
    where: { id },
    select: { concursoId: true, tipo: true },
  })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo === 'ampliacion')
    throw AppError.conflict('La ampliación no tiene documentos de gestión')
  if (!g.concursoId) throw AppError.conflict('La gestión no tiene concurso asociado')
  return g.concursoId
}

function whereEstado(
  estado: NonNullable<GestionesConcursoQuery['estado']>,
): Prisma.DimGestionConcursoWhereInput {
  if (estado === 'autorizada_director') {
    // La solicitud de ampliación queda 'pendiente' tras la autorización del director y antes del SGRASV.
    return { concursoId: null, solicitudAlta: { is: { estado: 'pendiente' } } }
  }
  if ((ESTADOS_SOLICITUD as readonly string[]).includes(estado)) {
    return {
      concursoId: null,
      solicitudAlta: { is: { estado: estado as (typeof ESTADOS_SOLICITUD)[number] } },
    }
  }
  return {
    concurso: {
      is: {
        estado: estado as 'no_iniciado' | 'autorizado' | 'activo' | 'finalizado' | 'suspendido',
      },
    },
  }
}

function estadoDerivado(
  concurso: { estado: string } | null,
  solicitud: { estado: string } | null,
): string | null {
  if (concurso) return concurso.estado
  if (!solicitud) return null
  return solicitud.estado === 'pendiente' ? 'autorizada_director' : solicitud.estado
}

export async function listGestionesConcursoService(query: GestionesConcursoQuery) {
  const { page, limit, efector, codigoRegistro, estado, tipo, search } = query
  // Buscador: CUIL de la persona de la baja, expediente (documento de origen, de baja o de concurso) o código de cargo.
  let idsBusqueda: string[] | null = null
  if (search) {
    const like = `%${search}%`
    const cuil = search.replace(/\D/g, '')
    const filas = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT g.id::text AS id FROM dim_gestiones_concurso g
      LEFT JOIN dim_concurso co ON co.id = g.concurso_id
      LEFT JOIN dim_concurso_ceetps k ON k.concurso_id = co.id
      WHERE g.documento_origen ILIKE ${like} OR g.codigo_cargo ILIKE ${like}
        OR co.ee_concurso ILIKE ${like} OR co.ee_baja ILIKE ${like} OR k.expediente_concurso ILIKE ${like}
        ${
          cuil.length >= 6
            ? Prisma.sql`OR EXISTS (
          SELECT 1 FROM dim_actividad_hechos a
          WHERE (a.id_sial_rol = co.id_sial_rol_baja OR a.codigo_cargo = g.codigo_cargo OR a.codigo_cargo_base = g.codigo_cargo)
            AND a.cuil LIKE ${`%${cuil}%`})`
            : Prisma.empty
        }
      LIMIT 500`)
    idsBusqueda = filas.map((f) => f.id)
  }
  const where: Prisma.DimGestionConcursoWhereInput = {
    ...(idsBusqueda && { id: { in: idsBusqueda } }),
    ...(efector && { efector }),
    ...(codigoRegistro && { codigoRegistro }),
    ...(tipo && { tipo }),
    ...(estado && whereEstado(estado)),
  }
  const [total, items] = await Promise.all([
    prisma.dimGestionConcurso.count({ where }),
    prisma.dimGestionConcurso.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        efectorRel: { select: { sigla: true, nombre: true } },
        carrera: { select: { litCodReg: true } },
        concurso: {
          select: {
            id: true,
            estado: true,
            tipo: true,
            cph: { select: { fechaAutorizacion: true } },
            ceetps: { select: { fechaAutorizacion: true } },
          },
        },
        solicitudAlta: { select: { estado: true, expediente: true } },
      },
    }),
  ])
  // ¿La baja ya figura en Bajas SIAL? Se mira el puesto de la última actividad del cargo
  // (dim_puestos.bajas_exist lo marca la carga de Bajas Salud). Solo aplica a altas por baja y retenciones.
  const codigos = [
    ...new Set(
      items
        .filter((g) => g.tipo === 'alta_por_baja' || g.tipo === 'retencion_de_cargo')
        .map((g) => g.codigoCargo)
        .filter((c): c is string => !!c),
    ),
  ]
  const enBajaSial = new Map<string, boolean>()
  if (codigos.length) {
    const r = await prisma.$queryRaw<
      { codigo_cargo: string; bajas_exist: Date | null }[]
    >(Prisma.sql`
      SELECT DISTINCT ON (a.codigo_cargo) a.codigo_cargo, p.bajas_exist
      FROM dim_actividad_hechos a JOIN dim_puestos p ON p.id_sial_rol = a.id_sial_rol
      WHERE a.codigo_cargo IN (${Prisma.join(codigos)})
      ORDER BY a.codigo_cargo, a.fecha_desde DESC, a.id DESC`)
    for (const x of r) enBajaSial.set(x.codigo_cargo, x.bajas_exist !== null)
  }
  const rows = items.map((g) => {
    const fechaAut =
      g.concurso?.cph?.fechaAutorizacion ?? g.concurso?.ceetps?.fechaAutorizacion ?? null
    return {
      id: g.id,
      createdAt: g.createdAt,
      tipo: g.tipo,
      documentoOrigen: g.documentoOrigen,
      codigoCargo: g.codigoCargo,
      puesto: g.puesto,
      especialidad: g.especialidad,
      efector: g.efectorRel,
      carrera: g.carrera
        ? { codigoRegistro: g.codigoRegistro, litCodReg: g.carrera.litCodReg }
        : null,
      concurso: g.concurso
        ? { id: g.concurso.id, estado: g.concurso.estado, tipo: g.concurso.tipo }
        : null,
      // null = no aplica (cobertura, ampliación) o el cargo no tiene actividad.
      enBajaSial:
        g.codigoCargo && enBajaSial.has(g.codigoCargo) ? enBajaSial.get(g.codigoCargo)! : null,
      estado: estadoDerivado(g.concurso, g.solicitudAlta),
      tieneAutorizacion: g.concurso
        ? fechaAut !== null
        : g.solicitudAlta !== null && g.solicitudAlta.estado !== 'rechazada',
      expediente: g.solicitudAlta?.expediente ?? null,
    }
  })
  return { rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
}

export async function getGestionDocumentosService(id: string) {
  const g = await prisma.dimGestionConcurso.findUnique({ where: { id } })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo === 'ampliacion') {
    throw AppError.conflict(
      'La ampliación no tiene documentos de gestión: usar /documento-solicitud',
    )
  }
  if (!g.concursoId) throw AppError.conflict('La gestión no tiene concurso asociado')
  return armarDocumentosDeConcurso(g.concursoId, {
    puesto: g.puesto,
    especialidad: g.especialidad,
    cantidad: g.cantidad,
  })
}

/**
 * Datos dim para los PDF de validación y autorización de un concurso (los usan la gestión de origen y el
 * wizard de etapa 1). La persona de la baja sale de id_sial_rol_baja; si no resuelve, del último ocupante.
 */
export async function armarDocumentosDeConcurso(
  concursoId: string,
  g: { puesto?: string | null; especialidad?: string | null; cantidad?: number } | null = null,
) {
  const c = await prisma.dimConcurso.findUnique({
    where: { id: concursoId },
    include: {
      cph: true,
      ceetps: true,
      efectorRel: { select: { sigla: true, nombre: true, nombreCompleto: true } },
      tipoCargo: { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
    },
  })
  if (!c) throw AppError.notFound('Concurso de la gestión no encontrado')

  let persona: { cuil: string; apellidoNombre: string | null } | null = null
  let cuil: string | null = null
  if (c.idSialRolBaja) {
    const act = await prisma.dimActividadHechos.findFirst({
      where: { idSialRol: c.idSialRolBaja, cuil: { not: null } },
      orderBy: { fechaDesde: 'desc' },
      select: { cuil: true },
    })
    cuil = act?.cuil ?? null
  }
  if (!cuil && c.codigoCargo) {
    const act = await prisma.dimActividadHechos.findFirst({
      where: { codigoCargo: c.codigoCargo, cuil: { not: null } },
      orderBy: { fechaDesde: 'desc' },
      select: { cuil: true },
    })
    cuil = act?.cuil ?? null
  }
  // Retención de cargo: el concurso va sobre el reemplazante R-, que está vacante y no tiene actividad. La persona del
  // documento es quien retiene: el ocupante del cargo retenido (el que el reemplazante apunta).
  if (!cuil && c.codigoCargo) {
    const retenido = (
      await prisma.dimCargos.findUnique({
        where: { codigoCargo: c.codigoCargo },
        select: { cargoRetenidoCodigo: true },
      })
    )?.cargoRetenidoCodigo
    if (retenido) {
      const act = await prisma.dimActividadHechos.findFirst({
        where: { codigoCargo: retenido, cuil: { not: null } },
        orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
        select: { cuil: true },
      })
      cuil = act?.cuil ?? null
    }
  }
  if (cuil) {
    const p = await prisma.dimPersonas.findUnique({
      where: { cuil },
      select: { cuil: true, apellidoNombre: true },
    })
    persona = p ?? { cuil, apellidoNombre: null }
  }

  // Repartición de la baja (o de la última actividad del cargo): los puestos de conducción se escriben con ella.
  let reparticion: string | null = null
  const rolBaja =
    c.idSialRolBaja ??
    (c.codigoCargo
      ? (
          await prisma.dimActividadHechos.findFirst({
            where: { codigoCargo: c.codigoCargo },
            orderBy: [{ fechaDesde: 'desc' }, { id: 'desc' }],
            select: { idSialRol: true },
          })
        )?.idSialRol
      : null)
  if (rolBaja)
    reparticion =
      (
        await prisma.dimPuestos.findUnique({
          where: { idSialRol: rolBaja },
          select: { descRep: true },
        })
      )?.descRep ?? null
  if (!reparticion && c.codigoCargo) reparticion = await reparticionDeCargoSinActividad(c.codigoCargo)

  // ENF 35 hs dividido en dos cargos de 18 hs: el principal y sus hermanos (concurso_principal_id), con su expediente.
  const principalId = c.concursoPrincipalId ?? c.id
  const grupo = await prisma.dimConcurso.findMany({
    where: { OR: [{ id: principalId }, { concursoPrincipalId: principalId }] },
    orderBy: [{ codigoCargo: 'asc' }],
    select: {
      id: true,
      codigoCargo: true,
      eeConcurso: true,
      ceetps: { select: { expedienteConcurso: true } },
    },
  })
  const expedientesDivision =
    grupo.length >= 2
      ? grupo.map((x) => ({
          codigoCargo: x.codigoCargo,
          eeConcurso: x.eeConcurso ?? x.ceetps?.expedienteConcurso ?? null,
        }))
      : []

  const detalle = c.cph ?? c.ceetps
  const puesto = g?.puesto ?? c.tipoCargo?.nombre ?? null
  const especialidad = g?.especialidad ?? c.especialidad?.nombre ?? null
  const fechaAutorizacion = detalle?.fechaAutorizacion ?? null
  const carga = cargaHorariaEnfermeria({
    codigoRegistro: c.codigoRegistro,
    codigoCargo: c.codigoCargo,
    puesto,
    especialidad,
  })
  const editados = await prisma.dimConcursoDocumento.findMany({
    where: { concursoId },
    select: { documento: true, contenido: true, updatedAt: true },
  })
  const edicion = (d: DocumentoInicio) => {
    const e = editados.find((x) => x.documento === d)
    return e ? { contenido: e.contenido, updatedAt: e.updatedAt } : null
  }
  return {
    concursoId: c.id,
    concursoTipo: c.tipo,
    motivoOrigen: c.motivoOrigen,
    codigoCargo: c.codigoCargo,
    cargaHoraria: carga?.horas ?? null,
    regimenEnfermeria: carga?.regimen ?? null,
    editados: { validacion: edicion('validacion'), autorizacion: edicion('autorizacion') },
    // Los documentos usan el nombre completo del efector ("HGACD - Hospital General de Agudos ...").
    efector: c.efectorRel && {
      sigla: c.efectorRel.sigla,
      nombre: c.efectorRel.nombreCompleto || c.efectorRel.nombre,
    },
    codigoRegistro: c.codigoRegistro,
    puesto: puestoParaDocumento(puesto, reparticion),
    especialidad,
    puestoSolicitado: detalle?.puestoSolicitado
      ? puestoParaDocumento(detalle.puestoSolicitado, reparticion)
      : null,
    especialidadSolicitada: c.cph?.especialidadSolicitada ?? null,
    persona,
    eeBaja: c.eeBaja,
    // La fecha del padrón / Bajas SIAL manda sobre la cargada a mano (ver fechaBajaDelPadron).
    fechaBaja:
      (await fechaBajaDelPadron(c.motivoOrigen, c.idSialRolBaja ?? rolBaja ?? null)) ??
      aDia(detalle?.fechaBaja ?? null),
    tipoBaja: c.tipoBaja,
    partidaPresupuestaria: c.partidaPresupuestaria,
    eeConcurso: c.eeConcurso ?? c.ceetps?.expedienteConcurso ?? null,
    fechaAutorizacion,
    cantidadCargos: c.ceetps?.cantidadCargos ?? g?.cantidad ?? 1,
    esSuplente: esSuplenteDeGuardia(puesto),
    esJefatura: esJefaturaPuesto(puesto),
    expedientesDivision,
    tieneAutorizacion: fechaAutorizacion !== null,
  }
}

export async function getGestionDocumentoSolicitudService(id: string) {
  const g = await prisma.dimGestionConcurso.findUnique({
    where: { id },
    include: { solicitudAlta: { select: { expediente: true } } },
  })
  if (!g) throw AppError.notFound('Gestión de concurso no encontrada')
  if (g.tipo !== 'ampliacion') {
    throw AppError.conflict('Solo la ampliación tiene documento de solicitud: usar /documentos')
  }
  const expediente = g.solicitudAlta?.expediente
  if (!expediente)
    throw AppError.conflict('La solicitud de ampliación no tiene expediente asociado')
  return generarPdfGrupoSolicitudesAltaService(expediente)
}
