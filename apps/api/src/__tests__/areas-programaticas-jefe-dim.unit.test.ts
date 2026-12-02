import { describe, it, expect, vi, beforeEach } from 'vitest'

// El jefe de un CeSAC / unidad fija se toma del mismo origen que el árbol del
// organigrama (dim_*), no de las tablas legacy.

const listarConductoresDim = vi.fn()
const cesac = { findUnique: vi.fn() }
const queryRaw = vi.fn()

vi.mock('../shared/prisma.js', () => ({ prisma: { cesac, $queryRaw: queryRaw } }))
vi.mock('../modules/organigrama/conduccion.dim.js', () => ({ listarConductoresDim }))

const { getCesacByIdService } = await import('../modules/areas-programaticas/areas-programaticas.service.js')

const conductor = (nombre: string, extra: Record<string, unknown> = {}) => ({
  nombre, cuil: `cuil-${nombre}`, literalPuesto: 'jefe', situacionRevista: 'activo',
  codigoRegistro: '37', jcat: 'P65', escalafon: null, codigoCargo: null, codigoCargoDim: null, ...extra,
})

const pedir = async () => (await getCesacByIdService('c1')).jefe

beforeEach(() => {
  vi.clearAllMocks()
  queryRaw.mockResolvedValue([])
  cesac.findUnique.mockResolvedValue({
    id: 'c1', numero: 9, codigoReparticion: 'N1',
    areaProgramatica: { id: 'a', nombre: 'AP', hospital: { id: 'h', sigla: 'HZ', nombre: 'Hospital Z' } },
  })
})

describe('jefe de CeSAC desde dim_*', () => {
  it('es el conductor activo de mayor jerarquía de su repartición', async () => {
    listarConductoresDim.mockResolvedValue([
      conductor('Seccion', { jcat: 'P65' }),
      conductor('Retenido', { jcat: 'P60', situacionRevista: 'retencion de cargo' }),
      conductor('Unidad', { jcat: 'P64' }),
    ])

    expect(await pedir()).toEqual({ nombre: 'Unidad', cuil: 'cuil-Unidad', cargo: 'jefe' })
    expect(listarConductoresDim).toHaveBeenCalledWith(['N1'])
  })

  it('sin conductor activo no hay jefe', async () => {
    listarConductoresDim.mockResolvedValue([])
    expect(await pedir()).toBeNull()
  })

  it('sin repartición propia no consulta', async () => {
    cesac.findUnique.mockResolvedValue({
      id: 'c1', numero: 9, codigoReparticion: null,
      areaProgramatica: { id: 'a', nombre: 'AP', hospital: { id: 'h', sigla: 'HZ', nombre: 'Hospital Z' } },
    })
    expect(await pedir()).toBeNull()
    expect(listarConductoresDim).not.toHaveBeenCalled()
  })
})
