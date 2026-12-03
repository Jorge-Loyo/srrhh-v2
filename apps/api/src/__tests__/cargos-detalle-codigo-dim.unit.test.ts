import { describe, it, expect, vi, beforeEach } from 'vitest'

// O-31: el detalle del cargo (legacy) informa el código equivalente en dim_cargos, que es el que
// entiende /retenciones/cadena. Se cruza por el id_sial_rol del ocupante actual.
const db = {
  cargo: { findUnique: vi.fn() },
  ocupacion: { findFirst: vi.fn() },
  concursoCph: { findMany: vi.fn() },
  concursoCeetps: { findMany: vi.fn() },
  dimActividadHechos: { findFirst: vi.fn() },
  dimCargos: { findUnique: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: db }))

const { getCargoByIdService } = await import('../modules/cargos/cargos.service.js')

const ocupacion = { id: 'o1', personaId: 'p1', idSialRol: '123-1', hasta: null, situacionRevista: 'activo' }
const cargo = (ocupaciones: unknown[]) => ({ id: 'c1', codigo: 'CPH-D-000007', ocupaciones, etiquetas: [] })

beforeEach(() => {
  vi.resetAllMocks()
  db.cargo.findUnique.mockResolvedValue(cargo([ocupacion]))
  db.concursoCph.findMany.mockResolvedValue([])
  db.concursoCeetps.findMany.mockResolvedValue([])
  db.dimActividadHechos.findFirst.mockResolvedValue({ codigoCargo: 'CPH-D-00004' })
  db.dimCargos.findUnique.mockResolvedValue({ codigoCargo: 'CPH-D-00004' })
})

describe('getCargoByIdService — codigoCargoDim', () => {
  it('toma el código de la actividad abierta del ocupante actual', async () => {
    const r = await getCargoByIdService('c1')
    expect(r.codigoCargoDim).toBe('CPH-D-00004')
    expect(db.dimActividadHechos.findFirst.mock.calls[0]![0].where).toMatchObject({ idSialRol: '123-1', fechaHasta: null })
  })

  it('null si el cargo no tiene ocupante', async () => {
    db.cargo.findUnique.mockResolvedValue(cargo([]))
    expect((await getCargoByIdService('c1')).codigoCargoDim).toBeNull()
    expect(db.dimActividadHechos.findFirst).not.toHaveBeenCalled()
  })

  it('null si el código de la actividad no existe en dim_cargos', async () => {
    db.dimCargos.findUnique.mockResolvedValue(null)
    expect((await getCargoByIdService('c1')).codigoCargoDim).toBeNull()
  })
})
