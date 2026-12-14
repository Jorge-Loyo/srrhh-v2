import { describe, it, expect, vi } from 'vitest'

// La carga semanal reconoce al designado de un concurso abierto por el CUIL guardado en dim_*, también en CEETPS.
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))

const { justificarPuestos } = await import('../modules/carga-semanal/procesadores/actividades-faltantes.js')

describe('justificarPuestos', () => {
  it('busca el CUIL designado en concursos CPH y CEETPS', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ id: 'R1', doc: null, doc_col: null, concurso: 'activo EX-1' }])

    const r = await justificarPuestos([{ idSialRol: 'R1', cuil: '20111111112' } as never], { $queryRaw: queryRaw } as never)

    const sql = queryRaw.mock.calls[0][0].strings.join('?') as string
    expect(sql).toContain('cph.designado_ref_cuil = x.cuil')
    expect(sql).toContain('ce.designado_ref_cuil = x.cuil')
    expect(r.get('R1')?.concurso).toBe('activo EX-1')
  })
})
