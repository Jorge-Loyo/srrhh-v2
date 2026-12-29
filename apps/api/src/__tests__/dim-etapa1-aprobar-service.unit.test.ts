import { describe, it, expect, vi, beforeEach } from 'vitest'
// Aprobar la etapa 1 pasando por aprobarAutorizacionService (el camino real de POST /autorizaciones/:id/aprobar).
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), findFirst: fn(), update: fn() },
  dimCargos: { findUnique: fn(), update: fn(), create: fn() },
  dimEfectores: { findMany: fn() },
  dimGestionables: { findUnique: fn() },
  dimTiposCargos: { findUnique: fn() },
  dimEspecialidades: { findUnique: fn(), count: fn() },
  dimAutorizacion: { findUnique: fn(), findMany: fn(), create: fn(), update: fn(), updateMany: fn(), count: fn() },
  dimActividadHechos: { findFirst: fn() },
  dimConcursoCph: { update: fn() },
  dimConcursoCeetps: { update: fn() },
  dimGestionConcurso: { updateMany: fn() },
  dimSorteoJuradoCph: { count: fn() }, dimInscriptoCph: { count: fn() }, dimOrdenMeritoCph: { count: fn() },
  dimMiembroJuradoCeetps: { count: fn() }, dimInscriptoCeetps: { count: fn() }, dimOrdenMeritoCeetps: { count: fn() },
  dimConcursoDesierto: { count: fn() },
  usuario: { findUnique: fn() },
  role: { findMany: fn() },
  tareaPendiente: { updateMany: fn() },
  $executeRaw: fn(),
  $queryRaw: fn(),
  $transaction: fn(),
}
const LEGACY = ['cargo', 'concurso', 'concursoCph', 'concursoCeetps', 'persona', 'ocupacion', 'hospital', 'baja']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
// La regla de la baja impactada en las bajas semanales tiene su propio test (baja-impactada.unit.test.ts).
vi.mock('../dominio/concursos/bajaImpactada.js', async (orig) => ({
  ...(await orig<typeof import('../dominio/concursos/bajaImpactada.js')>()),
  bajaImpactadaEnSemanales: async () => ({ aplica: false, impactada: true }),
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({
  cerrarTareasDeConcurso: vi.fn(), crearTareaPendiente: vi.fn(), mensajeTareaRechazo: (o?: string) => `rechazo ${o ?? ''}`,
}))
vi.mock('../dominio/tareas/pendientes.js', () => ({
  cerrarTareasDeConcurso: vi.fn(), crearTareaPendiente: vi.fn(), mensajeTareaRechazo: (o?: string) => `rechazo ${o ?? ''}`,
}))
const { aprobarAutorizacionService } = await import('../modules/autorizaciones/autorizaciones.service.js')
const UPDATED = new Date('2026-12-01T10:00:00.000Z')
const ID = '11111111-1111-4111-8111-111111111111'
const concurso = {
  id: ID, tipo: 'ceetps', estado: 'activo', etapa: 1, updatedAt: UPDATED, motivoOrigen: 'alta_por_baja',
  codigoCargo: 'ENF-00100', efector: 'HGAIP', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null,
  eeConcurso: 'EX-2026-1', eeBaja: 'EX-BAJA', observaciones: null,
  tipoCargo: { id: 10, nombre: 'Enfermero', codigoRegistro: '87' }, especialidad: null, cph: null,
  ceetps: { subEstado: 'a-caratulado', suspendido: false, fechaAutorizacion: null, ifAutorizacion: null, expedienteConcurso: 'EX-2026-1', fechaBaja: null, tipoGestion: null },
}
const CARGO = { codigoCargo: 'ENF-00100', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGAIP', modalidad: 'POF', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null, cargoIdSistema: null, literalPuestoLegacy: 'Enfermero', especialidadLegacy: null }
const autSgrasv = {
  id: 'a1', tipo: 'concurso_ceetps', referenciaTipo: 'dim_concurso', referenciaId: ID, estado: 'pendiente',
  resolverPorRolSlug: 'sgrasv', solicitadoPorId: 'u1',
  payload: { version: 1, paso: 'sgrasv', requiereDirector: true, cambios: [], propuesta: { eeConcurso: 'EX-2026-1', efector: 'HGNPM' } },
}
beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.role.findMany.mockImplementation(async () => [{ slug: 'sgrasv' }])
  db.dimConcurso.findUnique.mockResolvedValue(concurso)
  db.dimConcurso.findFirst.mockResolvedValue(null)
  db.dimCargos.findUnique.mockResolvedValue(CARGO)
  db.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP', activo: true }, { sigla: 'HGNPM', activo: true }])
  db.dimTiposCargos.findUnique.mockResolvedValue({ id: 10, nombre: 'Enfermero', activo: true, codigoRegistro: '87' })
  db.dimAutorizacion.update.mockResolvedValue({ id: 'a1' })
  db.dimAutorizacion.findMany.mockResolvedValue([{ estado: 'aprobada' }])
  db.dimAutorizacion.count.mockResolvedValue(1)
  db.dimAutorizacion.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'a2', ...data }))
  db.dimActividadHechos.findFirst.mockResolvedValue(null)
  db.usuario.findUnique.mockResolvedValue({ role: { id: 'r1', slug: 'rol' } })
  for (const m of [db.dimSorteoJuradoCph, db.dimInscriptoCph, db.dimOrdenMeritoCph, db.dimMiembroJuradoCeetps, db.dimInscriptoCeetps, db.dimOrdenMeritoCeetps, db.dimConcursoDesierto]) m.count.mockResolvedValue(0)
  db.dimEspecialidades.count.mockResolvedValue(0)
  db.$executeRaw.mockResolvedValue(1)
  db.$queryRaw.mockResolvedValue([{ max_seq: 100 }])
  db.dimCargos.create.mockResolvedValue({})
})
describe('aprobarAutorizacionService con autorizaciones dim_concurso', () => {
  it('no cae en la rama legacy: SGRASV aprueba y se crea el paso del Director', async () => {
    db.dimAutorizacion.findUnique.mockResolvedValue(autSgrasv)
    await aprobarAutorizacionService('a1', 'u2', 'sgrasv')
    expect(db.dimAutorizacion.create.mock.calls[0]![0].data).toMatchObject({ referenciaTipo: 'dim_concurso', resolverPorRolSlug: 'sgrasv' })
    expect(db.dimCargos.update).not.toHaveBeenCalled()
  })
  it('cadena completa SGRASV -> Director: cargo viejo No vigente y cargo nuevo con el efector nuevo', async () => {
    db.dimAutorizacion.findUnique.mockResolvedValue(autSgrasv)
    await aprobarAutorizacionService('a1', 'u2', 'sgrasv')
    const paso2 = db.dimAutorizacion.create.mock.calls[0]![0].data
    expect(paso2.payload).toMatchObject({ paso: 'director' })
    db.dimAutorizacion.findUnique.mockResolvedValue({ ...paso2, id: 'a2', estado: 'pendiente' })
    await aprobarAutorizacionService('a2', 'u3', paso2.resolverPorRolSlug)
    expect(db.dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { estado: 'No vigente', subEstado: null } })
    expect(db.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ efector: 'HGNPM', estado: 'Vigente' })
    expect(db.dimConcurso.update.mock.calls.at(-1)![0].data).toMatchObject({ efector: 'HGNPM', etapa: 2 })
  })
})
