import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { Prisma } from '@prisma/client'
import { slugsDescendientes } from '../tareas/tareas.service.js'
import { crearTareaPendiente } from '../../dominio/tareas/pendientes.js'
import { resolverSlugPorPermiso } from '../../dominio/autorizaciones/resolutores.js'
import { crearNotificacion } from '../../dominio/notificaciones/crear.js'
import type { AsignarDimConcursoBody, GestionEfectorBody, CrearTareaDimBody } from './dim-kanban.schema.js'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function diasDesde(fecha: Date) {
  return Math.floor((Date.now() - fecha.getTime()) / 86_400_000)
}

function colorBadge(dias: number): 'verde' | 'naranja' | 'rojo' {
  if (dias < 7)   return 'verde'
  if (dias <= 30) return 'naranja'
  return 'rojo'
}

// Solo concursos en curso: los finalizados y suspendidos no se gestionan en el kanban.
const COLUMNAS_ORDEN = ['no_iniciado', 'autorizado', 'activo'] as const
const columnasVacias = (): Record<Columna, ReturnType<typeof toTarjeta>[]> => ({ no_iniciado: [], autorizado: [], activo: [] })
type Columna = (typeof COLUMNAS_ORDEN)[number]

function toTarjeta(c: {
  id: string
  tipo: string
  estado: string
  motivoOrigen: string
  efector: string
  codigoRegistro: string
  eeBaja: string | null
  tipoCargo: { nombre: string } | null
  especialidad: { nombre: string } | null
  codigoCargo: string | null
  fechaInicio: Date | null
  updatedAt: Date
  efectorRel: { nombre: string | null }
  cph: { subEstado: string | null; designadoRefCuil: string | null; designadoRefNombre: string | null; personaDesignadaId: string | null; personaDesignada: { cuil: string; apellidoNombre: string } | null } | null
  ceetps: { subEstado: string | null; expedienteConcurso: string | null; personaDesignadaId: string | null; personaDesignada: { cuil: string; apellidoNombre: string } | null } | null
  etiquetas: { etiqueta: { id: string; nombre: string; color: string | null } }[]
}) {
  const dias = diasDesde(c.updatedAt)
  // Designado: la persona designada (ambos tipos) o, en CPH, el CUIL de referencia cargado a mano.
  const pers = c.cph?.personaDesignada ?? c.ceetps?.personaDesignada ?? null
  const designadoCuil = pers?.cuil ?? c.cph?.designadoRefCuil ?? null
  const designadoNombre = pers?.apellidoNombre ?? c.cph?.designadoRefNombre ?? null
  const designado = !!(designadoCuil || c.cph?.personaDesignadaId || c.ceetps?.personaDesignadaId)
  return {
    id:             c.id,
    tipo:           c.tipo,
    estado:         c.estado,
    motivoOrigen:   c.motivoOrigen,
    efector:        c.efector,
    efectorNombre:  c.efectorRel.nombre,
    codigoRegistro: c.codigoRegistro,
    literalPuesto:  c.tipoCargo?.nombre ?? '',
    especialidad:   c.especialidad?.nombre ?? null,
    codigoCargo:    c.codigoCargo,
    fechaInicio:    c.fechaInicio,
    subEstado:      c.cph?.subEstado ?? c.ceetps?.subEstado ?? null,
    eeBaja:         c.eeBaja ?? null,
    expediente:     c.ceetps?.expedienteConcurso ?? null,
    etiquetas:      c.etiquetas.map((e) => e.etiqueta),
    diasSinMovimiento: dias,
    colorBadge:     colorBadge(dias),
    // Fase del concurso en el kanban de cada usuario: designado = ya tiene cargado el CUIL de quien lo va a ocupar;
    // caratulado = en curso (autorizado / activo) sin designado; no iniciado.
    fase:           (designado ? 'designado' : c.estado === 'no_iniciado' ? 'no_iniciado' : 'caratulado') as 'no_iniciado' | 'caratulado' | 'designado',
    designadoCuil,
    designadoNombre,
  }
}

const CONCURSO_INCLUDE = {
  efectorRel: { select: { nombre: true } },
  cph:        { select: { subEstado: true, designadoRefCuil: true, designadoRefNombre: true, personaDesignadaId: true, personaDesignada: { select: { cuil: true, apellidoNombre: true } } } },
  tipoCargo:  { select: { nombre: true } },
  especialidad: { select: { nombre: true } },
  ceetps:     { select: { subEstado: true, expedienteConcurso: true, personaDesignadaId: true, personaDesignada: { select: { cuil: true, apellidoNombre: true } } } },
  etiquetas:  { include: { etiqueta: true } },
} as const

// ─── GET /kanban — vista sgrasv: columnas por estado, tarjetas agrupadas por usuario asignado ──

/**
 * Roles cuyos usuarios aparecen en el kanban: los hijos directos del rol que mira (SGRASV ve a Supervisión de
 * Concursos). El admin, o un rol sin hijos, ve a los hijos del rol que resuelve como SGRASV.
 */
async function rolesSupervisados(rolSlug: string): Promise<string[]> {
  const hijosDe = async (padre: string) =>
    (await prisma.roleJerarquia.findMany({ where: { rolPadreSlug: padre }, select: { rolHijoSlug: true } })).map((r) => r.rolHijoSlug)
  const propios = rolSlug === 'admin' ? [] : await hijosDe(rolSlug)
  if (propios.length) return propios
  const sgrasv = await resolverSlugPorPermiso(prisma as unknown as Prisma.TransactionClient, 'autorizaciones', 'resolver_sgrasv')
  return hijosDe(sgrasv)
}

export async function getKanbanDimSgrasvService(rolSlug: string) {
  // 1. Usuarios de los roles hijos (Supervisión de Concursos) con sus efectores
  const roles = await rolesSupervisados(rolSlug)
  const supervisores = await prisma.usuario.findMany({
    where: { activo: true, role: { slug: { in: roles } } },
    select: {
      id: true, nombre: true, apellido: true, username: true,
      role: { select: { slug: true, nombre: true } },
      dimEfectores: { select: { efector: true } },
    },
    orderBy: [{ apellido: 'asc' }],
  })

  // 2. Asignaciones explícitas dim_concurso
  const asignaciones = await prisma.concursoAsignado.findMany({
    where: { referenciaTipo: 'dim_concurso' },
    select: { referenciaId: true, usuarioId: true },
  })
  const asigMap = new Map(asignaciones.map((a) => [a.referenciaId, a.usuarioId]))

  // 3. Mapa efector → usuarioId (para asignación por efector)
  const efectorMap = new Map<string, string>()
  for (const sup of supervisores) {
    for (const { efector } of sup.dimEfectores) {
      efectorMap.set(efector, sup.id)
    }
  }

  // 4. Concursos en curso (no iniciado, autorizado, activo): SGRASV reparte los no asignados entre los supervisores
  const concursos = await prisma.dimConcurso.findMany({
    where: { estado: { in: [...COLUMNAS_ORDEN] } },
    include: CONCURSO_INCLUDE,
    orderBy: { createdAt: 'desc' },
  })

  // 5. Armar columnas por estado, agrupadas por usuario
  type Tarjeta = ReturnType<typeof toTarjeta>
  const sinAsignar: Record<Columna, Tarjeta[]> = columnasVacias()
  const porUsuario = new Map<string, Record<Columna, Tarjeta[]>>()
  for (const sup of supervisores) {
    porUsuario.set(sup.id, columnasVacias())
  }

  for (const c of concursos) {
    const tarjeta = toTarjeta(c)
    const col = (COLUMNAS_ORDEN.includes(c.estado as Columna) ? c.estado : 'no_iniciado') as Columna
    // La asignación explícita manda (también "sin asignar"); si no hay, el responsable del efector.
    const usuarioId = asigMap.has(c.id) ? asigMap.get(c.id)! : efectorMap.get(c.efector) ?? null
    if (usuarioId && porUsuario.has(usuarioId)) {
      porUsuario.get(usuarioId)![col].push(tarjeta)
    } else {
      sinAsignar[col].push(tarjeta)
    }
  }

  return {
    columnas: COLUMNAS_ORDEN,
    sinAsignar,
    supervisores: supervisores.map((sup) => ({
      id:       sup.id,
      nombre:   sup.nombre,
      apellido: sup.apellido,
      username: sup.username,
      rolSlug:  sup.role.slug,
      efectores: sup.dimEfectores.map((e) => e.efector),
      tarjetas: porUsuario.get(sup.id)!,
    })),
  }
}

// ─── GET /kanban-propio — vista supervisor: solo sus concursos ────────────────

export async function getKanbanDimPropioService(usuarioId: string) {
  // Efectores asignados al usuario
  const misEfectores = await prisma.dimUsuarioEfector.findMany({
    where: { usuarioId },
    select: { efector: true },
  })
  const efectores = misEfectores.map((e) => e.efector)

  // Asignaciones directas
  const asignados = await prisma.concursoAsignado.findMany({
    where: { referenciaTipo: 'dim_concurso', usuarioId },
    select: { referenciaId: true },
  })
  const asignadosIds = asignados.map((a) => a.referenciaId)

  const concursos = await prisma.dimConcurso.findMany({
    where: {
      estado: { in: [...COLUMNAS_ORDEN] },
      OR: [
        ...(efectores.length   ? [{ efector: { in: efectores } }]       : []),
        ...(asignadosIds.length ? [{ id: { in: asignadosIds } }]         : []),
      ],
    },
    include: CONCURSO_INCLUDE,
    orderBy: { createdAt: 'desc' },
  })

  const cols = columnasVacias()
  for (const c of concursos) {
    const col = (COLUMNAS_ORDEN.includes(c.estado as Columna) ? c.estado : 'no_iniciado') as Columna
    cols[col].push(toTarjeta(c))
  }

  // Es supervisor si su rol es hijo del rol SGRASV (Supervisión de Concursos): solo a ellos se les muestra en Tareas.
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { role: { select: { slug: true } } } })
  const esSupervisor = !!u && (await rolesSupervisados('admin')).includes(u.role.slug)
  return { columnas: COLUMNAS_ORDEN, tarjetas: cols, esSupervisor, efectores }
}

// ─── POST /asignar ────────────────────────────────────────────────────────────

export async function asignarDimConcursoService(
  body: AsignarDimConcursoBody,
  solicitanteId: string,
  solicitanteRolSlug: string,
) {
  let destinoRol: string | null = null
  if (body.usuarioId !== null) {
    const descendientes = await slugsDescendientes(solicitanteRolSlug)
    const destino = await prisma.usuario.findUnique({
      where: { id: body.usuarioId },
      select: { role: { select: { slug: true } } },
    })
    if (!destino) throw AppError.notFound('Usuario destino no encontrado')
    if (solicitanteRolSlug !== 'admin' && !descendientes.includes(destino.role.slug)) {
      throw AppError.forbidden('Solo podés asignar a usuarios bajo tu jerarquía')
    }
    destinoRol = destino.role.slug
  }

  const previa = await prisma.concursoAsignado.findUnique({
    where: { referenciaId_referenciaTipo: { referenciaId: body.dimConcursoId, referenciaTipo: 'dim_concurso' } },
    select: { usuarioId: true },
  })
  const r = await prisma.concursoAsignado.upsert({
    where: { referenciaId_referenciaTipo: { referenciaId: body.dimConcursoId, referenciaTipo: 'dim_concurso' } },
    create: { referenciaId: body.dimConcursoId, referenciaTipo: 'dim_concurso', usuarioId: body.usuarioId, asignadoPorId: solicitanteId },
    update: { usuarioId: body.usuarioId, asignadoPorId: solicitanteId, updatedAt: new Date() },
  })

  // Aviso al supervisor que recibe el concurso (solo a él, no a todo su rol).
  if (body.usuarioId && destinoRol && previa?.usuarioId !== body.usuarioId) {
    const c = await prisma.dimConcurso.findUnique({
      where: { id: body.dimConcursoId },
      select: { tipo: true, efector: true, codigoCargo: true, tipoCargo: { select: { nombre: true } }, especialidad: { select: { nombre: true } } },
    })
    if (c) {
      const que = [c.especialidad?.nombre ?? c.tipoCargo?.nombre, c.codigoCargo].filter(Boolean).join(' · ')
      await crearNotificacion({
        tipo: 'concurso_asignado',
        rolSlug: destinoRol,
        usuarioId: body.usuarioId,
        titulo: `Se te asignó un concurso ${c.tipo.toUpperCase()} — ${c.efector}`,
        mensaje: `Tenés a cargo el concurso ${que || body.dimConcursoId.slice(0, 8)} del efector ${c.efector}.`,
        origenTipo: 'dim_concurso',
        origenId: body.dimConcursoId,
      })
    }
  }
  return r
}

// ─── GET /mis-efectores ───────────────────────────────────────────────────────

export async function getMisEfectoresService(usuarioId: string) {
  return prisma.dimUsuarioEfector.findMany({
    where: { usuarioId },
    include: { efectorRel: { select: { nombre: true, tipo: true } } },
  })
}

// ─── POST /efectores — asignar efector a usuario (solo sgrasv/admin) ─────────

export async function asignarEfectorService(
  body: GestionEfectorBody,
  solicitanteRolSlug: string,
) {
  const descendientes = await slugsDescendientes(solicitanteRolSlug)
  const destino = await prisma.usuario.findUnique({
    where: { id: body.usuarioId },
    select: { role: { select: { slug: true } } },
  })
  if (!destino) throw AppError.notFound('Usuario no encontrado')
  if (solicitanteRolSlug !== 'admin' && !descendientes.includes(destino.role.slug)) {
    throw AppError.forbidden('Solo podés asignar efectores a usuarios bajo tu jerarquía')
  }

  const efector = await prisma.dimEfectores.findUnique({ where: { sigla: body.efector }, select: { sigla: true, activo: true } })
  if (!efector) throw AppError.notFound(`Efector ${body.efector} no encontrado`)
  if (!efector.activo) throw AppError.conflict(`El efector ${body.efector} no está activo`)
  // Un efector tiene un solo responsable dentro del mismo rol: si ya lo tenía otro usuario del rol, pasa a este.
  return prisma.$transaction(async (tx) => {
    const otros = await tx.dimUsuarioEfector.findMany({
      where: { efector: body.efector, usuarioId: { not: body.usuarioId }, usuario: { role: { slug: destino.role.slug } } },
      select: { usuarioId: true },
    })
    if (otros.length) await tx.dimUsuarioEfector.deleteMany({ where: { efector: body.efector, usuarioId: { in: otros.map((o) => o.usuarioId) } } })
    const r = await tx.dimUsuarioEfector.upsert({
      where: { usuarioId_efector: { usuarioId: body.usuarioId, efector: body.efector } },
      create: { usuarioId: body.usuarioId, efector: body.efector },
      update: {},
    })
    return { ...r, quitadoDe: otros.map((o) => o.usuarioId) }
  }).then(async (r) => {
    // Aviso al supervisor: queda responsable del efector y de sus concursos en curso.
    const enCurso = await prisma.dimConcurso.count({ where: { efector: body.efector, estado: { in: [...COLUMNAS_ORDEN] } } })
    await crearNotificacion({
      tipo: 'concurso_asignado',
      rolSlug: destino.role.slug,
      usuarioId: body.usuarioId,
      titulo: `Se te asignó el efector ${body.efector}`,
      mensaje: `Quedás a cargo de los concursos del efector ${body.efector} (${enCurso} en curso hoy).`,
    })
    return r
  })
}

// ─── DELETE /efectores — quitar efector de usuario ───────────────────────────

export async function quitarEfectorService(
  body: GestionEfectorBody,
  solicitanteRolSlug: string,
) {
  const descendientes = await slugsDescendientes(solicitanteRolSlug)
  const destino = await prisma.usuario.findUnique({
    where: { id: body.usuarioId },
    select: { role: { select: { slug: true } } },
  })
  if (!destino) throw AppError.notFound('Usuario no encontrado')
  if (solicitanteRolSlug !== 'admin' && !descendientes.includes(destino.role.slug)) {
    throw AppError.forbidden('Solo podés quitar efectores a usuarios bajo tu jerarquía')
  }

  await prisma.dimUsuarioEfector.deleteMany({
    where: { usuarioId: body.usuarioId, efector: body.efector },
  })
}

// ─── POST /tareas — crear tarea dim para un usuario ───────────────────────────

export async function crearTareaDimService(
  body: CrearTareaDimBody,
  creadaPorId: string,
) {
  const concurso = await prisma.dimConcurso.findUnique({
    where: { id: body.dimConcursoId },
    select: { id: true },
  })
  if (!concurso) throw AppError.notFound('Concurso dim no encontrado')

  return crearTareaPendiente(prisma, {
    tipo:                  'notificacion_dim_concurso',
    usuarioDestinatarioId: body.usuarioDestinatarioId,
    referenciaTipo:        'dim_concurso',
    referenciaId:          body.dimConcursoId,
    mensaje:               body.mensaje,
    creadaPorId,
  })
}
