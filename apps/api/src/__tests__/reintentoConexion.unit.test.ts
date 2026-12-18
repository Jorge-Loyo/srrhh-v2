import { describe, expect, it, vi } from 'vitest'
import { crearReintento } from '../shared/reintentoConexion.js'

const errP = (code: string) => Object.assign(new Error('x'), { code })
const sinEspera = async () => {}

describe('crearReintento (P1001 / P1017 / P2024)', () => {
  it('reintenta cuando Neon cerró la conexión (P1017)', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi.fn().mockRejectedValueOnce(errP('P1017')).mockResolvedValueOnce('ok')
    expect(await r(fn, false)).toBe('ok')
  })
  it('reconoce el cierre por el mensaje del motor cuando no trae código', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi.fn().mockRejectedValueOnce(new Error('Error in PostgreSQL connection: Error { kind: Closed, cause: None }')).mockResolvedValueOnce('ok')
    expect(await r(fn, false)).toBe('ok')
  })
  it('reintenta en P1001 y termina bien', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi.fn().mockRejectedValueOnce(errP('P1001')).mockResolvedValueOnce('ok')
    expect(await r(fn, false)).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('lee el código también en errorCode (error de inicialización)', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('x'), { errorCode: 'P1001' }))
      .mockResolvedValueOnce('ok')
    expect(await r(fn, false)).toBe('ok')
  })

  it('no reintenta otros códigos', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi.fn().mockRejectedValue(errP('P2002'))
    await expect(r(fn, false)).rejects.toMatchObject({ code: 'P2002' })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('máximo 2 reintentos (3 llamadas) y espera creciente', async () => {
    const esperas: number[] = []
    const r = crearReintento({ dormir: async (ms: number) => void esperas.push(ms), log: vi.fn(), azar: () => 0 })
    const fn = vi.fn().mockRejectedValue(errP('P2024'))
    await expect(r(fn, false)).rejects.toMatchObject({ code: 'P2024' })
    expect(fn).toHaveBeenCalledTimes(3)
    expect(esperas).toEqual([1000, 3000])
  })

  it('un log por reintento con código e intento', async () => {
    const log = vi.fn()
    const r = crearReintento({ dormir: sinEspera, log })
    const fn = vi.fn().mockRejectedValueOnce(errP('P1001')).mockRejectedValueOnce(errP('P2024')).mockResolvedValueOnce(1)
    await r(fn, false)
    expect(log).toHaveBeenCalledTimes(2)
    expect(log.mock.calls[0][0]).toMatchObject({ codigo: 'P1001', intento: 1 })
    expect(log.mock.calls[1][0]).toMatchObject({ codigo: 'P2024', intento: 2 })
  })

  it('nunca reintenta dentro de una transacción', async () => {
    const r = crearReintento({ dormir: sinEspera, log: vi.fn() })
    const fn = vi.fn().mockRejectedValue(errP('P1001'))
    await expect(r(fn, true)).rejects.toMatchObject({ code: 'P1001' })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('tope de reintentos simultáneos: los que sobran fallan directo', async () => {
    let liberar!: () => void
    const pausa = new Promise<void>((res) => (liberar = res))
    const r = crearReintento({ dormir: () => pausa, log: vi.fn(), maxSimultaneos: 2 })
    const mk = () => vi.fn().mockRejectedValueOnce(errP('P1001')).mockResolvedValueOnce('ok')
    const fns = [mk(), mk(), mk()]
    const ps = fns.map((f) => r(f, false).then((v: unknown) => v, (e: unknown) => e))
    await Promise.resolve()
    await new Promise((res) => setTimeout(res, 0))
    liberar()
    const res = await Promise.all(ps)
    expect(res.filter((x: unknown) => x === 'ok')).toHaveLength(2)
    expect(res.filter((x: unknown) => x instanceof Error)).toHaveLength(1)
  })
})
