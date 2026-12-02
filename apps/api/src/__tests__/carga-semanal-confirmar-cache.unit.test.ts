import { describe, it, expect, vi, beforeEach } from 'vitest'

// Al confirmar una carga cambian los datos del organigrama: su caché se descarta,
// también si la confirmación falla a mitad (pudo haber escrito algo).

const invalidar = vi.fn()
const aplicarBajas = vi.fn()

vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimCargaSesion: { findUnique: vi.fn(async () => null), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    dimCargaPadronSnapshot: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
    dimCargaDiff: { groupBy: vi.fn(async () => []), count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
    $queryRaw: vi.fn(async () => []),
  },
}))
vi.mock('../modules/carga-semanal/carga-semanal.service.js', () => ({
  marcarSesionError: vi.fn(),
  marcarSesionCompletada: vi.fn(),
  registrarResumenParcial: vi.fn(),
}))
vi.mock('../modules/carga-semanal/procesadores/bajas-salud.js', () => ({ aplicarCambiosBajasSalud: aplicarBajas }))
vi.mock('../modules/organigrama/organigrama.service.js', () => ({ invalidarCacheVacantes: invalidar }))

const { despacharConfirmar } = await import('../modules/carga-semanal/procesadores/index.js')

const confirmar = () =>
  despacharConfirmar('s1', ['bajas_salud'], new Map([['bajas_salud', Buffer.from('')]]), {} as never)

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('despacharConfirmar — caché del organigrama', () => {
  it('lo invalida al terminar', async () => {
    await confirmar()
    expect(invalidar).toHaveBeenCalledTimes(1)
  })

  it('lo invalida aunque la carga falle', async () => {
    aplicarBajas.mockRejectedValueOnce(new Error('se cortó'))
    await expect(confirmar()).rejects.toThrow('se cortó')
    expect(invalidar).toHaveBeenCalledTimes(1)
  })
})
