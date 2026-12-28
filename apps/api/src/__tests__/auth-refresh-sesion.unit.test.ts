import { describe, it, expect, vi, beforeEach } from 'vitest'

// Renovación de sesión (cada F5): usuario, rol y permisos se piden juntos por el id del usuario. Con include
// eran 4 consultas en fila (~0,7–1,9 s contra Neon) y frenaban la carga de toda la página.
const prismaMock = {
  usuario: { findUnique: vi.fn() },
  role: { findFirst: vi.fn() },
  permiso: { findMany: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { refreshService } = await import('../modules/auth/auth.service.js')

const USUARIO = { id: 'u1', username: 'ana', email: null, cuil: null, nombre: 'Ana', apellido: 'Paz', roleId: 'r1', hospitalId: null, activo: true }
const ROL = { id: 'r1', slug: 'supervision', nombre: 'Supervisión' }
const firmar = (p: object) => JSON.stringify(p)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.usuario.findUnique.mockResolvedValue(USUARIO)
  prismaMock.role.findFirst.mockResolvedValue(ROL)
  prismaMock.permiso.findMany.mockResolvedValue([{ modulo: 'cargos', accion: 'ver' }])
})

describe('refreshService', () => {
  it('arma la sesión con el rol y sus permisos', async () => {
    const r = await refreshService('u1', firmar)
    expect(r.user).toMatchObject({ id: 'u1', rol: 'Supervisión', rolSlug: 'supervision', roleId: 'r1', permisos: [{ modulo: 'cargos', accion: 'ver' }] })
    expect(JSON.parse(r.accessToken)).toEqual({ id: 'u1', username: 'ana', roleId: 'r1', rolSlug: 'supervision', hospitalId: null })
    expect(prismaMock.permiso.findMany.mock.calls[0]![0].where).toEqual({ roles: { some: { role: { usuarios: { some: { id: 'u1' } } } } } })
  })

  it('pide usuario, rol y permisos sin esperar uno al otro', async () => {
    let resolver!: (v: unknown) => void
    prismaMock.usuario.findUnique.mockReturnValue(new Promise((r) => { resolver = r }))
    const p = refreshService('u1', firmar)
    await Promise.resolve()
    expect(prismaMock.role.findFirst).toHaveBeenCalled()
    expect(prismaMock.permiso.findMany).toHaveBeenCalled()
    resolver(USUARIO)
    await p
  })

  it('usuario inexistente o inactivo: sesión inválida', async () => {
    prismaMock.usuario.findUnique.mockResolvedValue({ ...USUARIO, activo: false })
    await expect(refreshService('u1', firmar)).rejects.toThrow(/Sesión inválida/)
    prismaMock.usuario.findUnique.mockResolvedValue(null)
    await expect(refreshService('u1', firmar)).rejects.toThrow(/Sesión inválida/)
  })

  it('admin: todos los permisos del catálogo', async () => {
    prismaMock.role.findFirst.mockResolvedValue({ ...ROL, slug: 'admin' })
    prismaMock.permiso.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'p1', modulo: 'a', accion: 'x' }, { id: 'p2', modulo: 'b', accion: 'y' }])
    const r = await refreshService('u1', firmar)
    expect(r.user.permisos).toEqual([{ modulo: 'a', accion: 'x' }, { modulo: 'b', accion: 'y' }])
  })
})
