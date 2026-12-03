import { describe, it, expect, vi, beforeEach } from 'vitest'

// Cadena de mando sobre dim_*: jerarquía de dim_organigrama; conductores de la
// lógica de conducción del organigrama (mockeada acá).
const dimActividadHechos = { findMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimOrganigrama = { findUnique: vi.fn() }
const queryRaw = vi.fn()
const listarConductoresDim = vi.fn()

vi.mock('../shared/prisma.js', () => ({
  prisma: { dimActividadHechos, dimPuestos, dimOrganigrama, $queryRaw: queryRaw },
}))
vi.mock('../modules/organigrama/conduccion.dim.js', () => ({ listarConductoresDim }))

const { getCadenaMandoService, elegirConductor } = await import('../modules/cadena-mando/cadena-mando.service.js')

const nodo = (codigo: string, nivel: number, tipo = 'DEPT') => ({
  nivel, codigo_reparticion: codigo, desc_rep: `Desc ${codigo}`, tipo,
})
const conductor = (codRep: string, nombre: string, extra: Record<string, unknown> = {}) => ({
  idSialRol: `rol-${nombre}`, codRep, codigoRegistro: '37', jcat: 'P65', situacionRevista: 'activo',
  literalPuesto: `jefe ${nombre}`, nombre, codigoCargo: `CPH-J-${nombre}`, escalafon: 'Carrera Profesional', ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  dimOrganigrama.findUnique.mockResolvedValue({ codigoReparticion: 'N1' })
})

describe('getCadenaMandoService', () => {
  it('persona por CUIL: parte de su nodo y sube con los conductores de arriba', async () => {
    dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R1' }])
    dimPuestos.findMany.mockResolvedValue([{ codRep: 'N1', situacionRevista: 'activo', puestoDesde: null, puestoHasta: null }])
    queryRaw.mockResolvedValue([nodo('N1', 0, 'DEPT'), nodo('N2', 1, 'DHOS')])
    listarConductoresDim.mockResolvedValue([conductor('N1', 'Ana'), conductor('N2', 'Beto', { codigoRegistro: '25', jcat: null })])

    const r = await getCadenaMandoService({ personaId: '20111111112' })

    expect(dimActividadHechos.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { cuil: '20111111112', fechaHasta: null } }))
    expect(dimOrganigrama.findUnique).toHaveBeenCalledWith({ where: { codigoReparticion: 'N1' } })
    expect(listarConductoresDim).toHaveBeenCalledWith(['N1', 'N2'])
    expect(r.map((n) => [n.codigoReparticion, n.conductor, n.codigoCargo])).toEqual([
      ['N1', 'Ana', 'CPH-J-Ana'],
      ['N2', 'Beto', 'CPH-J-Beto'],
    ])
    expect(r[0].cargoLiteral).toBe('jefe Ana')
  })

  it('persona por CUIL sin conducción arriba: los nodos salen sin conductor', async () => {
    dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R1' }])
    dimPuestos.findMany.mockResolvedValue([{ codRep: 'N1', situacionRevista: 'activo', puestoDesde: null, puestoHasta: null }])
    queryRaw.mockResolvedValue([nodo('N1', 0), nodo('N2', 1)])
    listarConductoresDim.mockResolvedValue([conductor('N1', 'Ana')])

    const r = await getCadenaMandoService({ personaId: '20111111112' })

    expect(r[0].conductor).toBe('Ana')
    expect(r[1]).toMatchObject({ codigoReparticion: 'N2', conductor: null, cargoLiteral: null, codigoCargo: null })
  })

  it('persona sin puesto vigente con repartición: 404', async () => {
    dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R1' }])
    dimPuestos.findMany.mockResolvedValue([{ codRep: 'N1', situacionRevista: 'activo', puestoDesde: null, puestoHasta: new Date('2020-01-01') }])
    await expect(getCadenaMandoService({ personaId: '20111111112' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('cargo (codigoRepa): no resuelve persona y arma la cadena desde ese nodo', async () => {
    queryRaw.mockResolvedValue([nodo('N1', 0)])
    listarConductoresDim.mockResolvedValue([])

    const r = await getCadenaMandoService({ codigoRepa: 'N1' })

    expect(dimActividadHechos.findMany).not.toHaveBeenCalled()
    expect(r).toHaveLength(1)
  })

  it('nodo de organigrama inexistente: 404', async () => {
    dimOrganigrama.findUnique.mockResolvedValue(null)
    await expect(getCadenaMandoService({ codigoRepa: 'XX' })).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('elegirConductor', () => {
  it('sin candidatos o sin activos devuelve null (Vacante)', () => {
    expect(elegirConductor([])).toBeNull()
    expect(elegirConductor([conductor('N1', 'Ana', { situacionRevista: 'licencia' })] as never)).toBeNull()
  })

  it('gana el activo de menor rango', () => {
    const jefe = conductor('N1', 'Jefe', { jcat: 'P65' })
    const director = conductor('N1', 'Dir', { jcat: 'P60' })
    expect(elegirConductor([jefe, director] as never)?.nombre).toBe('Dir')
  })
})
