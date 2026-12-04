import { describe, it, expect, vi, beforeEach } from 'vitest'
// B-18: el listado de concursos resuelve puesto y especialidad desde tipoCargo / especialidad.
const prismaMock = {
  dimConcurso: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
  dimCarreras: { findMany: vi.fn() },
  dimPersonas: { findMany: vi.fn() },
  dimActividadHechos: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { listDimConcursosService, getDimConcursoService, claveExpediente } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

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
  prismaMock.dimPersonas.findMany.mockResolvedValue([])
  prismaMock.dimActividadHechos.findMany.mockResolvedValue([])
  prismaMock.$queryRaw.mockResolvedValue([])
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
    const or = prismaMock.dimConcurso.findMany.mock.calls[0]![0].where.AND[0].OR
    expect(or).toContainEqual({ tipoCargo: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
    expect(or).toContainEqual({ especialidad: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
  })
})


const whereDe = () => prismaMock.dimConcurso.findMany.mock.calls[0]![0].where
const ordenDe = () => prismaMock.dimConcurso.findMany.mock.calls[0]![0].orderBy

describe('claveExpediente', () => {
  it('formato completo y corto dan la misma clave AAAA-número', () => {
    expect(claveExpediente('EX-2026-50480598- -GCABA-DGAYDRH')).toBe('2026-50480598')
    expect(claveExpediente('2026-50480598')).toBe('2026-50480598')
  })
  it('ignora ceros a la izquierda del número', () => {
    expect(claveExpediente('EX-2026-01558745- -GCABA-DGAYDRH')).toBe('2026-1558745')
    expect(claveExpediente('2026-1558745')).toBe('2026-1558745')
  })
  it('devuelve null si no hay expediente', () => {
    expect(claveExpediente('garcia')).toBeNull()
  })
})

describe('listDimConcursosService: buscador', () => {
  it('expediente en formato completo: busca por clave normalizada y por texto en ee_concurso y ee_baja', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ id: 'c9' }])
    await listDimConcursosService(q({ search: 'EX-2026-50480598- -GCABA-DGAYDRH' }))
    const or = whereDe().AND[0].OR
    expect((prismaMock.$queryRaw.mock.calls[0]![0] as { values: unknown[] }).values).toContain('2026-50480598')
    expect(or).toContainEqual({ id: { in: ['c9'] } })
    expect(or).toContainEqual({ eeConcurso: { contains: 'EX-2026-50480598- -GCABA-DGAYDRH', mode: 'insensitive' } })
    expect(or).toContainEqual({ eeBaja: { contains: 'EX-2026-50480598- -GCABA-DGAYDRH', mode: 'insensitive' } })
  })
  it('expediente en formato corto: usa la misma clave', async () => {
    await listDimConcursosService(q({ search: '2026-50480598' }))
    expect((prismaMock.$queryRaw.mock.calls[0]![0] as { values: unknown[] }).values).toContain('2026-50480598')
  })
  it('sin forma de expediente no consulta por clave', async () => {
    await listDimConcursosService(q({ search: 'garcia' }))
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })
  it('persona que ocupaba el cargo: persona → actividad → id_sial_rol_baja', async () => {
    prismaMock.dimPersonas.findMany.mockResolvedValue([{ cuil: '20111111111' }])
    prismaMock.dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R1' }, { idSialRol: 'R2' }])
    await listDimConcursosService(q({ search: 'Garcia' }))
    expect(prismaMock.dimPersonas.findMany.mock.calls[0]![0].where.OR).toContainEqual({ apellidoNombre: { contains: 'Garcia', mode: 'insensitive' } })
    expect(prismaMock.dimActividadHechos.findMany.mock.calls[0]![0].where).toEqual({ cuil: { in: ['20111111111'] } })
    expect(whereDe().AND[0].OR).toContainEqual({ idSialRolBaja: { in: ['R1', 'R2'] } })
  })
  it('persona designada: CPH (referencia y persona) y CEETPS (persona)', async () => {
    await listDimConcursosService(q({ search: 'Lopez' }))
    const or = whereDe().AND[0].OR
    const cph = or.find((c: any) => c.cph)
    expect(JSON.stringify(cph)).toContain('designadoRefNombre')
    expect(JSON.stringify(cph)).toContain('designadoRefCuil')
    const ceetps = or.find((c: any) => c.ceetps)
    expect(JSON.stringify(ceetps)).toContain('personaDesignada')
  })
  it('search + fecha de baja: dos OR dentro de un AND, ninguno pisa al otro', async () => {
    await listDimConcursosService(q({ search: 'abc', fechaBajaDesde: '2026-01-01' }))
    const w = whereDe()
    expect(w.OR).toBeUndefined()
    expect(w.AND).toHaveLength(2)
    expect(w.AND[0].OR.length).toBeGreaterThan(2)
    expect(w.AND[1].OR).toEqual([
      { cph: { fechaBaja: { gte: new Date('2026-01-01') } } },
      { ceetps: { fechaBaja: { gte: new Date('2026-01-01') } } },
    ])
  })
})

describe('listDimConcursosService: orden y filtros', () => {
  it('fecha de expediente: ordena por año y número de ee_concurso y pagina sobre los ids ordenados', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ id: 'c3' }, { id: 'c1' }, { id: 'c2' }])
    prismaMock.dimConcurso.findMany
      .mockResolvedValueOnce([{ id: 'c1' }, { id: 'c3' }])
      .mockResolvedValueOnce([{ ...fila, id: 'c1' }, { ...fila, id: 'c3' }])
    const r = await listDimConcursosService(q({ ordenarPor: 'fecha_ee_concurso', orden: 'desc' }))
    expect(r.rows.map((x) => x.id)).toEqual(['c3', 'c1'])
    expect(r.total).toBe(2)
    expect(prismaMock.$queryRaw.mock.calls[0]![0].sql).toContain('DESC NULLS LAST')
  })
  it('fecha de expediente ascendente', async () => {
    prismaMock.$queryRaw.mockResolvedValue([])
    prismaMock.dimConcurso.findMany.mockResolvedValue([])
    await listDimConcursosService(q({ ordenarPor: 'fecha_ee_concurso', orden: 'asc' }))
    expect(prismaMock.$queryRaw.mock.calls[0]![0].sql).toContain('ASC NULLS LAST')
  })
  it('fecha de baja: ordena por la baja del hijo CPH/CEETPS con nulos al final', async () => {
    await listDimConcursosService(q({ ordenarPor: 'fecha_baja', orden: 'asc' }))
    expect(ordenDe().slice(0, 2)).toEqual([
      { cph: { fechaBaja: { sort: 'asc', nulls: 'last' } } },
      { ceetps: { fechaBaja: { sort: 'asc', nulls: 'last' } } },
    ])
  })
  it('filtra por tipo, carrera, puesto y especialidad', async () => {
    await listDimConcursosService(q({ tipo: 'ceetps', codigoRegistro: '37', tipoCargoId: 5, especialidadId: 9 }))
    expect(whereDe()).toMatchObject({ tipo: 'ceetps', codigoRegistro: '37', tipoCargoid: 5, especialidadId: 9 })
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
