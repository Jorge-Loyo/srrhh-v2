import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { slugsDescendientes, crearTareaPendiente } from '../tareas/tareas.service.js'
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

const COLUMNAS_ORDEN = ['no_iniciado', 'activo', 'finalizado', 'suspendido'] as const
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
  cph: { subEstado: string | null } | null
  ceetps: { subEstado: string | null; expedienteConcurso: string | null } | null
  etiquetas: { etiqueta: { id: string; nombre: string; color: string | null } }[]
}) {
  const dias = diasDesde(c.updatedAt)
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
  }
}

const CONCURSO_INCLUDE = {
  efectorRel: { select: { nombre: true } },
  cph:        { select: { subEstado: true } },
  tipoCargo:  { select: { nombre: true } },
  especialidad: { select: { nombre: true } },
  ceetps:     { select: { subEstado: true, expedienteConcurso: true } },
  etiquetas:  { include: { etiqueta: true } },
} as const

// ─── GET /kanban — vista sgrasv: columnas por estado, tarjetas agrupadas por usuario asignado ──

export async function getKanbanDimSgrasvService() {
  // 1. Supervisores con efectores dim asignados
  const supervisores = await prisma.usuario.findMany({
    where: { activo: true },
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

  // 4. Todos los concursos dim activos (no finalizados/suspendidos)
  const concursos = await prisma.dimConcurso.findMany({
    where: { estado: { notIn: ['finalizado', 'suspendido'] } },
    include: CONCURSO_INCLUDE,
    orderBy: { createdAt: 'desc' },
  })

  // 5. Armar columnas por estado, agrupadas por usuario
  type Tarjeta = ReturnType<typeof toTarjeta>
  const sinAsignar: Record<Columna, Tarjeta[]> = {
    no_iniciado: [], activo: [], finalizado: [], suspendido: [],
  }
  const porUsuario = new Map<string, Record<Columna, Tarjeta[]>>()
  for (const sup of supervisores) {
    porUsuario.set(sup.id, { no_iniciado: [], activo: [], finalizado: [], suspendido: [] })
  }

  for (const c of concursos) {
    const tarjeta = toTarjeta(c)
    const col = (COLUMNAS_ORDEN.includes(c.estado as Columna) ? c.estado : 'no_iniciado') as Columna
    const usuarioId = asigMap.get(c.id) ?? efectorMap.get(c.efector) ?? null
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
      OR: [
        ...(efectores.length   ? [{ efector: { in: efectores } }]       : []),
        ...(asignadosIds.length ? [{ id: { in: asignadosIds } }]         : []),
      ],
    },
    include: CONCURSO_INCLUDE,
    orderBy: { createdAt: 'desc' },
  })

  const cols: Record<Columna, ReturnType<typeof toTarjeta>[]> = {
    no_iniciado: [], activo: [], finalizado: [], suspendido: [],
  }
  for (const c of concursos) {
    const col = (COLUMNAS_ORDEN.includes(c.estado as Columna) ? c.estado : 'no_iniciado') as Columna
    cols[col].push(toTarjeta(c))
  }

  return { columnas: COLUMNAS_ORDEN, tarjetas: cols }
}

// ─── POST /asignar ────────────────────────────────────────────────────────────

export async function asignarDimConcursoService(
  body: AsignarDimConcursoBody,
  solicitanteId: string,
  solicitanteRolSlug: string,
) {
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
  }

  return prisma.concursoAsignado.upsert({
    where: { referenciaId_referenciaTipo: { referenciaId: body.dimConcursoId, referenciaTipo: 'dim_concurso' } },
    create: { referenciaId: body.dimConcursoId, referenciaTipo: 'dim_concurso', usuarioId: body.usuarioId, asignadoPorId: solicitanteId },
    update: { usuarioId: body.usuarioId, asignadoPorId: solicitanteId, updatedAt: new Date() },
  })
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

  return prisma.dimUsuarioEfector.upsert({
    where: { usuarioId_efector: { usuarioId: body.usuarioId, efector: body.efector } },
    create: { usuarioId: body.usuarioId, efector: body.efector },
    update: {},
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
