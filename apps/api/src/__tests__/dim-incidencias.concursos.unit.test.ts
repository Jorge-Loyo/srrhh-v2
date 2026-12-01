import { describe, it, expect, vi, beforeEach } from 'vitest'
// B-18: el listado de concursos resuelve puesto y especialidad desde tipoCargo / especialidad.
const prismaMock = {
  dimConcurso: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
  dimCarreras: { findMany: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { listDimConcursosService, getDimConcursoService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

const fila = {
  id: 'c1', codigoRegistro: '37', efector: 'HGAIP',
  tipoCargo: { nombre: 'Médico' }, especialidad: { nombre: 'Cardiología' },
}
const q = (extra: Record<string, unknown> = {}) => ({ page: 1, limit: 20, ...extra }) as never

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.dimConcurso.findMany.mockResolvedValue([fila])
  prismaMock.dimConcurso.count.mockResolvedValue(1)
  prismaMock.dimConcurso.findUnique.mockResolvedValue(fila)
  prismaMock.dimCarreras.findMany.mockResolvedValue([{ codigoRegistro: '37', litCodReg: 'Carrera 37' }])
})

describe('listDimConcursosService (B-18)', () => {
  it('devuelve literalPuesto y especialidad como strings', async () => {
    const r = await listDimConcursosService(q())
    expect(r.rows[0]).toMatchObject({ literalPuesto: 'Médico', especialidad: 'Cardiología' })
    expect(prismaMock.dimConcurso.findMany.mock.calls[0]![0].include).toMatchObject({
      tipoCargo: { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
    })
  })

  it('devuelve null cuando el concurso no tiene tipoCargo ni especialidad', async () => {
    prismaMock.dimConcurso.findMany.mockResolvedValue([{ ...fila, tipoCargo: null, especialidad: null }])
    const r = await listDimConcursosService(q())
    expect(r.rows[0]).toMatchObject({ literalPuesto: null, especialidad: null })
  })

  it('filtra puesto y especialidad por relación', async () => {
    await listDimConcursosService(q({ puesto: 'Méd', especialidad: 'Cardio' }))
    expect(prismaMock.dimConcurso.findMany.mock.calls[0]![0].where).toMatchObject({
      tipoCargo: { is: { nombre: { contains: 'Méd', mode: 'insensitive' } } },
      especialidad: { is: { nombre: { contains: 'Cardio', mode: 'insensitive' } } },
    })
  })

  it('search incluye tipoCargo.nombre y especialidad.nombre', async () => {
    await listDimConcursosService(q({ search: 'abc' }))
    const or = prismaMock.dimConcurso.findMany.mock.calls[0]![0].where.OR
    expect(or).toContainEqual({ tipoCargo: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
    expect(or).toContainEqual({ especialidad: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
  })
})

describe('getDimConcursoService (B-18)', () => {
  it('incluye las relaciones y aplana a strings', async () => {
    const r: any = await getDimConcursoService('c1')
    expect(prismaMock.dimConcurso.findUnique.mock.calls[0]![0].include).toMatchObject({
      tipoCargo: { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
    })
    expect(r).toMatchObject({ literalPuesto: 'Médico', especialidad: 'Cardiología' })
  })
})
