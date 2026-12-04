import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'

// M2/M3 + D11 en aplicarCambiosCargosSalud: la actividad y el cargo nuevo usan el código del mapeo MSGC
// cuando el id_sial_rol figura en él, y la situación de revista se guarda normalizada.
const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  utils: { json_to_sheet: (r: unknown[]) => unknown; book_new: () => unknown; book_append_sheet: (wb: unknown, ws: unknown, n: string) => void }
  write: (wb: unknown, o: Record<string, unknown>) => Buffer
}

const p = {
  dimCargaDiff: { findMany: vi.fn(), createMany: vi.fn() },
  dimActividadHechos: { updateMany: vi.fn(), findMany: vi.fn(), createMany: vi.fn() },
  dimMapeoCargo: { findMany: vi.fn() },
  dimCargos: { findMany: vi.fn(), createMany: vi.fn() },
  dimIncidencia: { createMany: vi.fn() },
  dimCargaPadronSnapshot: { createMany: vi.fn() },
  dimCargaKpisPeriodo: { upsert: vi.fn() },
  $executeRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: p }))
vi.mock('../modules/carga-semanal/procesadores/gestionables.js', () => ({
  clasificarGestionablesBulk: vi.fn(async () => new Map()), // ninguno gestionable → cargo directo
}))
vi.mock('../modules/transferencias/transferencias.service.js', () => ({ detectarTransferenciasEnPadron: vi.fn(async () => 0) }))

const { aplicarCambiosCargosSalud } = await import('../modules/carga-semanal/procesadores/cargos-salud.js')

function xlsx(filas: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Hoja1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}
const fila = (id: string, sitRev: string) => ({
  CARGO: id, CUIL: '20-11111111-1', AYN: 'Perez Juan', SIGLA: 'HZ', COD_REG: '24', LIT_PUESTO: 'Administrativo', SIT_REV: sitRev,
})

beforeEach(() => {
  vi.clearAllMocks()
  p.dimCargaDiff.findMany.mockResolvedValue([
    { tablaAfectada: 'dim_puestos', tipoDiff: 'nuevo', clave: 'R1' },
    { tablaAfectada: 'dim_puestos', tipoDiff: 'nuevo', clave: 'R2' },
  ])
  p.dimActividadHechos.findMany.mockResolvedValue([])
  p.dimCargos.findMany.mockResolvedValue([])
  p.dimMapeoCargo.findMany.mockResolvedValue([{ idSialRol: 'R1', codigoCargo: 'EG-00107' }])
  p.$executeRaw.mockResolvedValue(1)
})

describe('aplicarCambiosCargosSalud — mapeo MSGC y situación de revista', () => {
  it('usa el código del mapeo para el cargo y la actividad; sin mapeo, cargo y actividad llevan el mismo código', async () => {
    await aplicarCambiosCargosSalud('s1', xlsx([fila('R1', 'ACTIVO'), fila('R2', 'ACTIVO')]), {} as any)
    const act = p.dimActividadHechos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(act.find((a: any) => a.idSialRol === 'R1').codigoCargo).toBe('EG-00107')
    // Antes la actividad quedaba sin código mientras el cargo automático se creaba con 'R2' (2026-12-04).
    expect(act.find((a: any) => a.idSialRol === 'R2').codigoCargo).toBe('R2')
    const cargos = p.dimCargos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(cargos.find((c: any) => c.codigoRegistro === '24' && c.codigoCargo === 'EG-00107')).toBeTruthy()
    expect(cargos.map((c: any) => c.codigoCargo).sort()).toEqual(['EG-00107', 'R2'])
  })

  it('si el código del mapeo ya existe en dim_cargos, el cargo nuevo usa el id_sial_rol (no se pierde por skipDuplicates)', async () => {
    p.dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'EG-00107' }])
    await aplicarCambiosCargosSalud('s1', xlsx([fila('R1', 'ACTIVO')]), {} as any)
    const cargos = p.dimCargos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(cargos.map((c: any) => c.codigoCargo)).toEqual(['R1'])
    const act = p.dimActividadHechos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(act.find((a: any) => a.idSialRol === 'R1').codigoCargo).toBe('R1')
  })
  it('dos puestos nuevos con el mismo código del mapeo en un lote: el segundo usa su id_sial_rol en cargo y actividad', async () => {
    p.dimMapeoCargo.findMany.mockResolvedValue([
      { idSialRol: 'R1', codigoCargo: 'EG-00107' },
      { idSialRol: 'R2', codigoCargo: 'EG-00107' },
    ])
    await aplicarCambiosCargosSalud('s1', xlsx([fila('R1', 'ACTIVO'), fila('R2', 'ACTIVO')]), {} as any)
    const cargos = p.dimCargos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(cargos.map((c: any) => c.codigoCargo).sort()).toEqual(['EG-00107', 'R2'])
    const act = p.dimActividadHechos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(act.find((a: any) => a.idSialRol === 'R1').codigoCargo).toBe('EG-00107')
    expect(act.find((a: any) => a.idSialRol === 'R2').codigoCargo).toBe('R2')
  })

  it('guarda la situación de revista normalizada en actividad y snapshot', async () => {
    await aplicarCambiosCargosSalud('s1', xlsx([fila('R1', 'RETENCION_DE_CARGO'), fila('R2', 'Comisión')]), {} as any)
    const act = p.dimActividadHechos.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(act.find((a: any) => a.idSialRol === 'R1').situacionRevista).toBe('retencion de cargo')
    expect(act.find((a: any) => a.idSialRol === 'R2').situacionRevista).toBe('comision')
    const snap = p.dimCargaPadronSnapshot.createMany.mock.calls.flatMap((c: any) => c[0].data)
    expect(snap.map((s: any) => s.situacionRevista).sort()).toEqual(['comision', 'retencion de cargo'])
  })
})
