import { describe, it, expect, vi } from 'vitest'
import { siguienteCodigoCargoDim } from '../shared/codigoCargoDim.js'
// X-5: siguiente código PREFIX-NNNNN (5 dígitos) sobre dim_cargos.
function mkTx(maxSeq: number | null) {
  return { $executeRaw: vi.fn().mockResolvedValue(1), $queryRaw: vi.fn().mockResolvedValue([{ max_seq: maxSeq }]) }
}
describe('siguienteCodigoCargoDim', () => {
  it('toma el lock del prefijo y devuelve max + 1 con 5 dígitos', async () => {
    const tx = mkTx(10975)
    expect(await siguienteCodigoCargoDim('CPH-P', tx as never)).toBe('CPH-P-10976')
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1)
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1)
  })
  it('sin códigos previos empieza en 00001', async () => {
    expect(await siguienteCodigoCargoDim('ENF', mkTx(null) as never)).toBe('ENF-00001')
  })
  it('escapa el prefijo en la expresión regular y consulta dim_cargos', async () => {
    const tx = mkTx(5)
    await siguienteCodigoCargoDim('R-CPH-G', tx as never)
    const sql = tx.$queryRaw.mock.calls[0]![0] as { strings: string[]; values: unknown[] }
    expect(sql.strings.join('?')).toContain('dim_cargos')
    expect(sql.strings.join('?')).not.toMatch(/FROM\s+cargos\b/)
    expect(sql.values).toContain('^R\\-CPH\\-G-[0-9]{5}$')
  })
})
