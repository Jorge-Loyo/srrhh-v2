import { describe, it, expect, vi, beforeEach } from 'vitest'
// D2: el selector del wizard lista dim_cargos (universo pou/estructura) y devuelve los ids de catálogo
// que necesita la solicitud. Todo con mocks, sin base.
const db = vi.hoisted(() => ({
  dimCargos: { findMany: vi.fn(), count: vi.fn() },
  dimActividadHechos: { findMany: vi.fn() },
  dimPersonas: { findMany: vi.fn() },
  hospital: { findMany: vi.fn() },
  codigoRegistro: { findMany: vi.fn() },
  puestoCargo: { findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: db }))
const { listDimCargosService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')
const q = (extra: Record<string, unknown> = {}) => ({ page: 1, limit: 40, ...extra }) as never
const fila = {
  codigoCargo: 'CPH-P-00001', efector: 'hgat', codigoRegistro: '37', estado: 'Vigente', subEstado: 'Vacante',
  dimCarrera: null, dimTipoCargo: { nombre: 'Médico' }, dimEspecialidad: { nombre: 'Cardiología' },
  literalPuestoLegacy: null, especialidadLegacy: null,
}
beforeEach(() => {
  vi.clearAllMocks()
  db.dimCargos.findMany.mockResolvedValue([fila])
  db.dimCargos.count.mockResolvedValue(1)
  db.dimActividadHechos.findMany.mockResolvedValue([])
  db.dimPersonas.findMany.mockResolvedValue([])
  db.dimPuestos.findMany.mockResolvedValue([])
  db.$queryRaw.mockResolvedValue([])
  db.hospital.findMany.mockResolvedValue([{ id: 'h1', sigla: 'HGAT' }])
  db.codigoRegistro.findMany.mockResolvedValue([{ codigo: '37', escalafonId: 'e1', escalafon: { nombre: 'CPH' } }])
  db.puestoCargo.findMany.mockResolvedValue([
    { id: 'p-pof', escalafonId: 'e1', nombre: 'MÉDICO', modalidad: 'pof' },
    { id: 'p-pou', escalafonId: 'e1', nombre: 'Médico', modalidad: 'pou' },
  ])
})
describe('listDimCargosService con universo (selector D2)', () => {
  it('pou: filtra modalidad POU y devuelve hospital, escalafón y puesto POU del catálogo', async () => {
    const r = await listDimCargosService(q({ universo: 'pou', estado: 'vigente' }))
    expect(db.dimCargos.findMany.mock.calls[0]![0].where.AND).toContainEqual({ modalidad: 'POU' })
    expect(r.rows[0]).toMatchObject({ codigoCargo: 'CPH-P-00001', hospitalId: 'h1', escalafonId: 'e1', escalafon: 'CPH', puestoCargoId: 'p-pou', ocupante: null })
  })
  it('estructura: filtra por prefijos de conducción o CR 25/60', async () => {
    await listDimCargosService(q({ universo: 'estructura' }))
    const or = db.dimCargos.findMany.mock.calls[0]![0].where.AND.find((c: { OR?: unknown[] }) => c.OR).OR
    expect(or).toContainEqual({ codigoCargo: { startsWith: 'CPH-D-' } })
    expect(or).toContainEqual({ codigoRegistro: { in: ['25', '60'] } })
  })
  it('sin universo no consulta catálogos legacy ni agrega ids', async () => {
    const r = await listDimCargosService(q())
    expect(db.hospital.findMany).not.toHaveBeenCalled()
    expect(r.rows[0]).not.toHaveProperty('hospitalId')
  })
})
