import { describe, expect, it, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
import { bajaImpactadaEnSemanales, normalizarExpediente } from '../modules/dim-concursos-comun/bajaImpactada.js'

describe('normalizarExpediente', () => {
  it('ignora espacios, mayúsculas, guiones de relleno y ceros a la izquierda', () => {
    expect(normalizarExpediente('EX-2026-046624599- -GCABA-HGAIP')).toBe('2026-46624599')
    expect(normalizarExpediente(' ex-2026-46624599 - -gcaba-hgaip ')).toBe('2026-46624599')
    expect(normalizarExpediente('2026-46624599')).toBe('2026-46624599')
  })
  it('sin formato año-número deja el texto en mayúsculas y sin espacios', () => {
    expect(normalizarExpediente('cargo pou')).toBe('CARGOPOU')
    expect(normalizarExpediente('  ')).toBeNull()
  })
})

describe('bajaImpactadaEnSemanales', () => {
  const db = (rol: unknown, porDoc: unknown) => ({ dimPuestos: { findUnique: vi.fn().mockResolvedValue(rol), findFirst: vi.fn().mockResolvedValue(porDoc) } }) as never
  const base = { motivoOrigen: 'baja', idSialRolBaja: '001074908-1', eeBaja: 'EX-2026-37716815- -GCABA-HBR' }
  it('no aplica a retención ni ampliación', async () => {
    expect(await bajaImpactadaEnSemanales({ ...base, motivoOrigen: 'retencion' }, db(null, null))).toEqual({ aplica: false, impactada: true })
  })
  it('impactada si el rol figura en las bajas semanales', async () => {
    expect(await bajaImpactadaEnSemanales(base, db({ bajasExist: new Date() }, null))).toEqual({ aplica: true, impactada: true })
  })
  it('impactada si el número del expediente está en el documento de baja', async () => {
    expect(await bajaImpactadaEnSemanales(base, db(null, { idSialRol: 'x' }))).toEqual({ aplica: true, impactada: true })
  })
  it('sin rol ni expediente en las bajas semanales: no impactada', async () => {
    expect(await bajaImpactadaEnSemanales(base, db({ bajasExist: null }, null))).toEqual({ aplica: true, impactada: false })
  })
})
