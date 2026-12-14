// Vencimientos de puestos de conducción y estructura (fecha de fin del puesto en el último padrón) y alertas por
// rol: cada alerta notifica al rol cuando a un puesto le faltan `dias` días o menos (decisión de Jorge, 12/2026).
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'

export type TipoVencimiento = 'conduccion' | 'estructura'

// Conducción: jefaturas y direcciones (por código del cargo o literal del puesto). Estructura: cargos de la
// estructura organizativa (AS / GER / EG-D / EG-G / RG-CG, gerentes, coordinadores y direcciones generales).
const SQL_ESTRUCTURA = Prisma.sql`(
  coalesce(act.codigo_cargo, '') ~ '^(R-)?(AS|GER|EG-D|EG-G|RG-CG)-'
  OR coalesce(pu.literal_puesto, '') ~* '(gerente|coordinador|director general)')`
const SQL_CONDUCCION = Prisma.sql`(
  coalesce(act.codigo_cargo, '') ~ '^(R-)?(CPH-J-POF|CPH-J-POU|CPH-D|CPH-SD|ENF-J|TEC-J|EG-J|RES-J|SGAII-J)-'
  OR coalesce(pu.literal_puesto, '') ~* '^(jefe|director|subdirector|sub director)'
  OR pu.jcat IS NOT NULL)`

function base(f: { efector?: string; codigoRegistro?: string; buscar?: string }) {
  const texto = f.buscar ? `%${f.buscar}%` : null
  return Prisma.sql`
    WITH v AS (
      SELECT pu.id_sial_rol, pu.literal_puesto, pu.especialidad, pu.codigo_registro, pu.jcat, pu.efector, pu.desc_rep,
             pu.puesto_desde, pu.puesto_hasta, pu.situacion_revista, pu.padron_exist,
             act.cuil, act.codigo_cargo, per.apellido_nombre, ef.nombre AS efector_nombre,
             CASE WHEN ${SQL_ESTRUCTURA} THEN 'estructura' ELSE 'conduccion' END AS tipo,
             (pu.puesto_hasta - CURRENT_DATE)::int AS dias
      FROM dim_puestos pu
      LEFT JOIN LATERAL (SELECT a.cuil, a.codigo_cargo FROM dim_actividad_hechos a
        WHERE a.id_sial_rol = pu.id_sial_rol AND a.fecha_hasta IS NULL ORDER BY a.fecha_desde DESC LIMIT 1) act ON true
      LEFT JOIN dim_personas per ON per.cuil = act.cuil
      LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
      WHERE pu.padron_exist = (SELECT max(padron_exist) FROM dim_puestos)
        AND pu.puesto_hasta IS NOT NULL
        AND (${SQL_CONDUCCION} OR ${SQL_ESTRUCTURA})
        ${f.efector ? Prisma.sql`AND pu.efector = ${f.efector}` : Prisma.empty}
        ${f.codigoRegistro ? Prisma.sql`AND pu.codigo_registro = ${f.codigoRegistro}` : Prisma.empty}
        ${texto ? Prisma.sql`AND (pu.id_sial_rol ILIKE ${texto} OR per.apellido_nombre ILIKE ${texto} OR act.cuil ILIKE ${texto} OR act.codigo_cargo ILIKE ${texto})` : Prisma.empty}
    )`
}

export interface FilaVencimiento {
  idSialRol: string
  literalPuesto: string | null
  especialidad: string | null
  codigoRegistro: string | null
  efector: string | null
  efectorNombre: string | null
  descRep: string | null
  puestoDesde: Date | null
  puestoHasta: Date
  situacionRevista: string | null
  cuil: string | null
  apellidoNombre: string | null
  codigoCargo: string | null
  tipo: TipoVencimiento
  dias: number
}

export async function getVencimientosService(q: {
  page: number; limit: number; efector?: string; codigoRegistro?: string; buscar?: string
  rango: 'vencidos' | '30' | '90' | '365' | 'todos'; tipo?: TipoVencimiento
}) {
  const filtroRango = q.rango === 'vencidos' ? Prisma.sql`AND dias < 0`
    : q.rango === 'todos' ? Prisma.empty
    : Prisma.sql`AND dias BETWEEN 0 AND ${Number(q.rango)}`
  const filtroTipo = q.tipo ? Prisma.sql`AND tipo = ${q.tipo}` : Prisma.empty
  const [rows, conteo] = await Promise.all([
    prisma.$queryRaw<(FilaVencimiento & { total: number })[]>(Prisma.sql`${base(q)}
      SELECT id_sial_rol AS "idSialRol", literal_puesto AS "literalPuesto", especialidad, codigo_registro AS "codigoRegistro",
        efector, efector_nombre AS "efectorNombre", desc_rep AS "descRep", puesto_desde AS "puestoDesde", puesto_hasta AS "puestoHasta",
        situacion_revista AS "situacionRevista", cuil, apellido_nombre AS "apellidoNombre", codigo_cargo AS "codigoCargo", tipo, dias,
        count(*) OVER ()::int AS total
      FROM v WHERE true ${filtroRango} ${filtroTipo}
      ORDER BY puesto_hasta, efector, id_sial_rol
      LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`),
    prisma.$queryRaw<{ vencidos: number; d30: number; d90: number; d365: number; todos: number }[]>(Prisma.sql`${base(q)}
      SELECT count(*) FILTER (WHERE dias < 0)::int AS vencidos,
        count(*) FILTER (WHERE dias BETWEEN 0 AND 30)::int AS d30,
        count(*) FILTER (WHERE dias BETWEEN 0 AND 90)::int AS d90,
        count(*) FILTER (WHERE dias BETWEEN 0 AND 365)::int AS d365,
        count(*)::int AS todos
      FROM v WHERE true ${filtroTipo}`),
  ])
  const total = rows[0]?.total ?? 0
  const c = conteo[0]
  return {
    rows: rows.map(({ total: _t, ...r }) => r),
    total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit),
    conteos: { vencidos: c?.vencidos ?? 0, d30: c?.d30 ?? 0, d90: c?.d90 ?? 0, d365: c?.d365 ?? 0, todos: c?.todos ?? 0 },
  }
}

// ─── Alertas por rol ─────────────────────────────────────────────────────────
export interface AlertaBody { rolSlug: string; dias: number; tipo?: TipoVencimiento | null; efector?: string | null; activa?: boolean }

export async function listAlertasVencimientoService() {
  const [alertas, roles] = await Promise.all([
    prisma.dimAlertaVencimiento.findMany({
      orderBy: [{ rolSlug: 'asc' }, { dias: 'desc' }],
      include: { rol: { select: { nombre: true } } },
    }),
    prisma.role.findMany({ where: { activo: true }, select: { slug: true, nombre: true }, orderBy: { nombre: 'asc' } }),
  ])
  return { alertas, roles }
}

async function validarAlerta(b: Partial<AlertaBody>) {
  if (b.rolSlug) {
    const rol = await prisma.role.findUnique({ where: { slug: b.rolSlug }, select: { id: true } })
    if (!rol) throw AppError.badRequest('El rol no existe')
  }
  if (b.efector) {
    const ef = await prisma.dimEfectores.findUnique({ where: { sigla: b.efector }, select: { sigla: true } })
    if (!ef) throw AppError.badRequest('El efector no existe')
  }
}

export async function crearAlertaVencimientoService(b: AlertaBody, usuarioId: string | null) {
  await validarAlerta(b)
  return prisma.dimAlertaVencimiento.create({
    data: { rolSlug: b.rolSlug, dias: b.dias, tipo: b.tipo ?? null, efector: b.efector || null, activa: b.activa ?? true, createdById: usuarioId },
  })
}

export async function actualizarAlertaVencimientoService(id: string, b: Partial<AlertaBody>) {
  await validarAlerta(b)
  const previa = await prisma.dimAlertaVencimiento.findUnique({ where: { id } })
  if (!previa) throw AppError.notFound('Alerta no encontrada')
  return prisma.dimAlertaVencimiento.update({
    where: { id },
    data: {
      ...(b.rolSlug !== undefined && { rolSlug: b.rolSlug }),
      ...(b.dias !== undefined && { dias: b.dias }),
      ...(b.tipo !== undefined && { tipo: b.tipo }),
      ...(b.efector !== undefined && { efector: b.efector || null }),
      ...(b.activa !== undefined && { activa: b.activa }),
    },
  })
}

export async function eliminarAlertaVencimientoService(id: string) {
  await prisma.dimAlertaVencimiento.delete({ where: { id } }).catch(() => { throw AppError.notFound('Alerta no encontrada') })
  return { ok: true }
}

const fmt = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/')

/**
 * Crea las notificaciones de vencimiento: para cada alerta activa, cada puesto (del tipo y efector de la alerta) al
 * que le faltan entre 0 y `dias` días. Una sola notificación por alerta, rol y fecha de fin (si el padrón renueva la
 * fecha, la nueva vuelve a avisar). Idempotente: se puede llamar en cada consulta de notificaciones.
 */
export async function materializarAlertasVencimientoPuestos(): Promise<number> {
  const alertas = await prisma.dimAlertaVencimiento.findMany({ where: { activa: true } })
  if (!alertas.length) return 0
  const maxDias = Math.max(...alertas.map((a) => a.dias))
  const puestos = await prisma.$queryRaw<{ id_sial_rol: string; literal_puesto: string | null; efector: string | null; puesto_hasta: Date; apellido_nombre: string | null; codigo_cargo: string | null; tipo: TipoVencimiento; dias: number }[]>(
    Prisma.sql`${base({})} SELECT id_sial_rol, literal_puesto, efector, puesto_hasta, apellido_nombre, codigo_cargo, tipo, dias FROM v WHERE dias BETWEEN 0 AND ${maxDias}`)
  const data: Prisma.NotificacionCreateManyInput[] = []
  for (const a of alertas) {
    for (const p of puestos) {
      if (p.dias > a.dias) continue
      if (a.tipo && p.tipo !== a.tipo) continue
      if (a.efector && p.efector !== a.efector) continue
      const faltan = p.dias === 1 ? '1 día' : `${p.dias} días`
      const cuando = p.dias === 0 ? 'vence hoy' : `vence en ${faltan}`
      data.push({
        tipo: 'vencimiento_puesto',
        rolSlug: a.rolSlug,
        titulo: `Vencimiento de ${p.tipo === 'estructura' ? 'cargo de estructura' : 'conducción'}: ${p.efector ?? ''} (${p.dias === 0 ? 'hoy' : faltan})`.slice(0, 200),
        mensaje: `${p.apellido_nombre ?? p.id_sial_rol} — ${p.literal_puesto ?? 'puesto'}${p.codigo_cargo ? ` (${p.codigo_cargo})` : ''} en ${p.efector ?? '—'}: ${cuando} (${fmt(p.puesto_hasta)}). Alerta de ${a.dias} días.`,
        origenTipo: 'vencimiento_puesto',
        origenKey: `venc:${a.id}:${p.id_sial_rol}:${p.puesto_hasta.toISOString().slice(0, 10)}`,
      })
    }
  }
  let creadas = 0
  for (let i = 0; i < data.length; i += 1000) {
    creadas += (await prisma.notificacion.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true })).count
  }
  return creadas
}
