import { describe, it, expect, vi, beforeEach } from 'vitest'
// Admin = derecho de director (y de cualquier resolutor): ve todas las
// pendientes y puede rechazar altas/bajas dirigidas a otros roles.
const dimAutorizacion = { findUnique: vi.fn(), update: vi.fn(), count: vi.fn(), findMany: vi.fn() }
const dimSolicitudAlta = { update: vi.fn(), findUnique: vi.fn(async () => ({ observaciones: null })) }
const baja = { update: vi.fn(), findUnique: vi.fn() }
const usuario = { findUnique: vi.fn() }
const tx = { dimAutorizacion, dimSolicitudAlta, baja, usuario }
vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimAutorizacion,
    dimSolicitudAlta,
    baja,
    usuario,
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({
  crearNotificacion: vi.fn(async () => ({ id: 'n' })),
}))
vi.mock('../dominio/notificaciones/crear.js', () => ({
  crearNotificacion: vi.fn(async () => ({ id: 'n' })),
}))
vi.mock('../modules/tareas/tareas.service.js', () => ({
  crearTareaPendiente: vi.fn(),
  mensajeTareaRechazo: vi.fn(() => 'motivo'),
}))
vi.mock('../dominio/tareas/pendientes.js', () => ({
  crearTareaPendiente: vi.fn(),
  mensajeTareaRechazo: vi.fn(() => 'motivo'),
}))

const svc = await import('../modules/autorizaciones/autorizaciones.service.js')

beforeEach(() => {
  vi.clearAllMocks()
  dimAutorizacion.count.mockResolvedValue(0)
  dimAutorizacion.findMany.mockResolvedValue([])
  usuario.findUnique.mockResolvedValue(null)
})

describe('listado / contador de pendientes', () => {
  it('admin no filtra por resolverPorRolSlug', async () => {
    await svc.listAutorizacionesService('admin', { page: 1, limit: 20 } as never)
    const where = dimAutorizacion.findMany.mock.calls[0]![0].where
    expect(where).toEqual({ estado: 'pendiente' })
    await svc.countPendientesService('admin')
    expect(dimAutorizacion.count.mock.calls.at(-1)![0].where).toEqual({ estado: 'pendiente' })
  })

  it('no-admin sigue filtrando por su propio rol', async () => {
    await svc.listAutorizacionesService('director', { page: 1, limit: 20 } as never)
    expect(dimAutorizacion.findMany.mock.calls[0]![0].where).toMatchObject({
      resolverPorRolSlug: 'director',
      estado: 'pendiente',
    })
    await svc.countPendientesService('sgrasv_x')
    expect(dimAutorizacion.count.mock.calls.at(-1)![0].where).toEqual({
      resolverPorRolSlug: 'sgrasv_x',
      estado: 'pendiente',
    })
  })
})

describe('rechazar — gate por rol', () => {
  const base = { estado: 'pendiente', referenciaId: 'r1', resolverPorRolSlug: 'director', solicitadoPorId: null }

  it('admin rechaza alta_cargo dirigida a director', async () => {
    dimAutorizacion.findUnique.mockResolvedValue({ id: 'a1', tipo: 'alta_cargo', ...base })
    dimAutorizacion.update.mockResolvedValue({ id: 'a1', estado: 'rechazada' })
    await svc.rechazarAutorizacionService('a1', 'uAdmin', 'admin', 'no')
    expect(dimSolicitudAlta.update).toHaveBeenCalled()
    expect(dimAutorizacion.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ resueltoPorId: 'uAdmin' }) }),
    )
  })

  it('admin rechaza baja_cargo dirigida a director', async () => {
    dimAutorizacion.findUnique.mockResolvedValue({ id: 'a2', tipo: 'baja_cargo', ...base })
    dimAutorizacion.update.mockResolvedValue({ id: 'a2' })
    baja.findUnique.mockResolvedValue(null)
    await svc.rechazarAutorizacionService('a2', 'uAdmin', 'admin')
    expect(baja.update).toHaveBeenCalled()
  })

  it('un rol sin relación (sgrasv/viewer) no resuelve un alta del director', async () => {
    dimAutorizacion.findUnique.mockResolvedValue({ id: 'a1', tipo: 'alta_cargo', ...base })
    await expect(svc.rechazarAutorizacionService('a1', 'u2', 'sgrasv_x', 'no')).rejects.toMatchObject({ statusCode: 403 })
    await expect(svc.aprobarAutorizacionService('a1', 'u3', 'viewer')).rejects.toMatchObject({ statusCode: 403 })
    expect(dimSolicitudAlta.update).not.toHaveBeenCalled()
  })
})
