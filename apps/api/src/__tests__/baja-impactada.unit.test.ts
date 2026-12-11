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
  const db = (rol: unknown, porDoc: unknown, sial: unknown = null, porResol: unknown[] = []) => ({
    dimPuestos: { findUnique: vi.fn().mockResolvedValue(rol), findFirst: vi.fn().mockResolvedValue(porDoc), findMany: vi.fn().mockResolvedValue(porResol) },
    bajaSialRegistro: { findFirst: vi.fn().mockResolvedValue(sial) },
  }) as never
  const base = { motivoOrigen: 'baja', idSialRolBaja: '001074908-1', eeBaja: 'EX-2026-37716815- -GCABA-HBR' }
  it('no aplica a retención ni ampliación', async () => {
    expect(await bajaImpactadaEnSemanales({ ...base, motivoOrigen: 'retencion' }, db(null, null))).toEqual({ aplica: false, impactada: true })
  })
  it('impactada si el rol figura en las bajas semanales', async () => {
    expect(await bajaImpactadaEnSemanales(base, db({ bajasExist: new Date() }, null))).toMatchObject({ aplica: true, impactada: true })
  })
  it('el documento de baja no cuenta: solo el rol', async () => {
    expect(await bajaImpactadaEnSemanales(base, db(null, { idSialRol: 'x' }))).toMatchObject({ aplica: true, impactada: false })
  })
  it('sin rol ni expediente en las bajas semanales: no impactada', async () => {
    expect(await bajaImpactadaEnSemanales(base, db({ bajasExist: null }, null))).toMatchObject({ aplica: true, impactada: false })
  })
  it('Bajas SIAL también confirma la baja del rol', async () => {
    expect(await bajaImpactadaEnSemanales(base, db({ bajasExist: null }, null, { id: 's1' }))).toMatchObject({ aplica: true, impactada: true })
  })
  it('sin rol: la resolución del concurso que coincide con una única baja semanal la confirma (y da el rol)', async () => {
    const c = { motivoOrigen: 'baja', idSialRolBaja: null, eeBaja: 'RESOL/4860/MSGC/2026' }
    expect(await bajaImpactadaEnSemanales(c, db(null, null, null, [{ idSialRol: '001685753-4' }]))).toEqual({ aplica: true, impactada: true, idSialRol: '001685753-4' })
    expect(await bajaImpactadaEnSemanales(c, db(null, null, null, [{ idSialRol: 'a' }, { idSialRol: 'b' }]))).toMatchObject({ impactada: false })
  })
  it('sin rol con expediente EX: no se cruza por documento', async () => {
    const c = { motivoOrigen: 'baja', idSialRolBaja: null, eeBaja: 'EX-2026-1-GCABA' }
    expect(await bajaImpactadaEnSemanales(c, db(null, null, null, [{ idSialRol: 'x' }]))).toMatchObject({ impactada: false })
  })
  it('CARGO POU no espera baja', async () => {
    expect(await bajaImpactadaEnSemanales({ motivoOrigen: 'baja', idSialRolBaja: null, eeBaja: 'CARGO POU' }, db(null, null))).toEqual({ aplica: false, impactada: true })
  })
})
