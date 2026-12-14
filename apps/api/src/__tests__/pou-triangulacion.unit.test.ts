import { describe, it, expect, vi } from 'vitest'

const { query } = vi.hoisted(() => ({ query: vi.fn(async (_sql: string) => []) }))
vi.mock('../shared/prisma.js', () => ({ prisma: { $queryRawUnsafe: query } }))

import { triangularPouService } from '../modules/pou/pou.service.js'

describe('triangularPouService', () => {
  it('no pide la columna fecha_vacante, que no existe en cargos', async () => {
    await triangularPouService()
    const sql = query.mock.calls[0][0]
    expect(sql).not.toContain('c.fecha_vacante')
    expect(sql).toContain('NULL::date')
  })
})
