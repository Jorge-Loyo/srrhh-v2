import { describe, it, expect, vi } from 'vitest'

vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const { asignarCodigosCargoAutomatico } = await import('../modules/carga-semanal/procesadores/cargos-salud.js')

type Fila = { codReg: string | null; litPuesto: string | null }
const filas = (m: Record<string, Fila>) => new Map(Object.entries(m)) as unknown as Parameters<typeof asignarCodigosCargoAutomatico>[1]

describe('asignarCodigosCargoAutomatico — el cargo automático nunca usa el número de carrera', () => {
  it('usa el prefijo de la carrera y el siguiente número libre, consecutivo por prefijo', async () => {
    const db = { $queryRaw: vi.fn(async () => [{ max: 3074 }]) }
    const codigos = new Map<string, string>()
    await asignarCodigosCargoAutomatico(
      ['A-1', 'A-2'],
      filas({ 'A-1': { codReg: '24', litPuesto: '3ro. y 4to. ano basica' }, 'A-2': { codReg: '24', litPuesto: '1er. ano basica' } }),
      codigos,
      db as never,
    )
    const a1 = codigos.get('A-1')!
    const a2 = codigos.get('A-2')!
    expect(a1).toMatch(/^[A-Z]+(-[A-Z]+)*-03075$/)
    expect(a2).toMatch(/-03076$/)
    expect(db.$queryRaw).toHaveBeenCalledTimes(1)
  })
  it('sin regla para la carrera queda el id_sial_rol, nunca el código de registro', async () => {
    const codigos = new Map<string, string>()
    await asignarCodigosCargoAutomatico(['X-9'], filas({ 'X-9': { codReg: '99', litPuesto: 'algo' } }), codigos, { $queryRaw: vi.fn() } as never)
    expect(codigos.get('X-9')).toBe('X-9')
    expect(codigos.get('X-9')).not.toBe('99')
  })
})
