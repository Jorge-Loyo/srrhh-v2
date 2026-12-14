import { describe, it, expect, vi, beforeEach } from 'vitest'

// Áreas programáticas, CeSAC y unidades fijas: el personal sale de los puestos vigentes del padrón
// (dim_puestos.cod_rep = repartición), no de las ocupaciones legacy, que dejaron de actualizarse.
const prismaMock = {
  cesac: { findUnique: vi.fn() },
  unidadFijaApayC: { findUnique: vi.fn() },
  areaProgramatica: { findUnique: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/organigrama/conduccion.dim.js', () => ({ listarConductoresDim: vi.fn(async () => []) }))

const servicio = await import('../modules/areas-programaticas/areas-programaticas.service.js')

const sql = () => prismaMock.$queryRaw.mock.calls[0][0].strings.join('?') as string
const persona = (cuil: string) => ({ personaId: cuil, nombreApellido: cuil, cuil, puesto: 'medico', escalafon: 'CPH' })

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.$queryRaw.mockResolvedValue([])
})

describe('ocupación desde dim_puestos', () => {
  it.each([
    ['listado de áreas', () => servicio.listAreasProgramaticasService()],
    ['listado de unidades fijas', () => servicio.listUnidadesFijasService()],
  ])('%s cuenta los puestos vigentes de cada repartición', async (_n, llamar) => {
    await llamar()
    expect(sql()).toContain('dim_puestos')
    expect(sql()).toContain('cod_rep')
    expect(sql()).not.toContain('ocupaciones')
  })

  it('el detalle de un CeSAC lista el personal de su repartición', async () => {
    prismaMock.cesac.findUnique.mockResolvedValue({
      id: 'c1', numero: 9, codigoReparticion: 'N1',
      areaProgramatica: { id: 'a', nombre: 'AP', hospital: { id: 'h', sigla: 'HZ', nombre: 'Hospital Z' } },
    })
    prismaMock.$queryRaw.mockResolvedValue([persona('201'), persona('202')])

    const r = await servicio.getCesacByIdService('c1')

    expect(r.cargosVigentes).toBe(2)
    expect(sql()).toContain('dim_puestos')
    expect(prismaMock.$queryRaw.mock.calls[0][0].values).toContain('N1')
  })

  it('una unidad sin repartición no tiene personal y no consulta', async () => {
    prismaMock.unidadFijaApayC.findUnique.mockResolvedValue({ id: 'u1', nombre: 'U', tipo: 't', nivelOrganico: 'n', codigoReparticion: null })

    const r = await servicio.getUnidadFijaByIdService('u1')

    expect(r.cargosVigentes).toBe(0)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })
})
