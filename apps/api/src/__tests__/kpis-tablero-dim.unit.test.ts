import { describe, it, expect, vi, beforeEach } from 'vitest'

// El tablero de KPIs y la distribución de Reportes leen dim_* (las tablas legacy de cargos y concursos
// dejaron de actualizarse; las de concursos están vacías).
const bajasSinConcurso = vi.hoisted(() => vi.fn())
vi.mock('../modules/dim-incidencias/dim-incidencias.service.js', () => ({ getBajasSinConcursoService: bajasSinConcurso }))
const prismaMock = {
  dimConcurso: { count: vi.fn(), findMany: vi.fn() },
  dimConcursoCph: { groupBy: vi.fn() },
  hospital: { findUnique: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const { getKpisDotacionService, getKpisConcursosService, getKpisAlertasService } = await import('../modules/kpis/kpis.service.js')
const { getDistribucionCargosService } = await import('../modules/kpis/distribucion-cargos.service.js')

const sql = (llamada = 0) => {
  const q = prismaMock.$queryRaw.mock.calls[llamada][0]
  return { texto: q.strings.join('?') as string, valores: q.values as unknown[] }
}

beforeEach(() => vi.clearAllMocks())

describe('getKpisDotacionService', () => {
  const fila = (codigo: string, sigla: string | null, vigentes: number, vacantes: number) => ({
    codigo, carrera: `Carrera ${codigo}`, sigla, efector: sigla && `Hospital ${sigla}`, vigentes, vacantes,
  })

  it('suma los cargos vigentes de dim_cargos por carrera y por efector', async () => {
    prismaMock.$queryRaw.mockResolvedValue([fila('37', 'HGAT', 10, 2), fila('37', 'HBR', 5, 1), fila('85', 'HBR', 30, 0), fila('85', null, 1, 1)])

    const r = await getKpisDotacionService({} as never)

    expect(r.totalVigentes).toBe(46)
    expect(r.vacantes).toBe(4)
    expect(r.porCarrera).toEqual([
      { escalafonId: '85', codigo: '85', nombre: 'Carrera 85', vigentes: 31, vacantes: 1 },
      { escalafonId: '37', codigo: '37', nombre: 'Carrera 37', vigentes: 15, vacantes: 3 },
    ])
    expect(r.porEfector).toEqual([
      { hospitalId: 'HBR', sigla: 'HBR', nombre: 'Hospital HBR', vigentes: 35, vacantes: 1 },
      { hospitalId: 'HGAT', sigla: 'HGAT', nombre: 'Hospital HGAT', vigentes: 10, vacantes: 2 },
    ])
    const { texto, valores } = sql()
    expect(texto).toContain('FROM dim_cargos')
    expect(texto).toContain('residencia|docente')
    expect(valores).toContain('Vigente')
  })

  it('junta los códigos de registro que comparten nombre de carrera', async () => {
    prismaMock.$queryRaw.mockResolvedValue([fila('37', 'HBR', 10, 1), { ...fila('99', 'HBR', 4, 2), carrera: 'Carrera 37' }])

    const r = await getKpisDotacionService({} as never)

    expect(r.porCarrera).toEqual([{ escalafonId: '37', codigo: '37', nombre: 'Carrera 37', vigentes: 14, vacantes: 3 }])
  })

  it('traduce el filtro de hospital a la sigla de dim_efectores', async () => {
    prismaMock.hospital.findUnique.mockResolvedValue({ sigla: 'HGAT' })
    prismaMock.$queryRaw.mockResolvedValue([])

    await getKpisDotacionService({ hospitalId: 'h1' } as never)

    expect(sql().valores).toContain('HGAT')
  })
})

describe('getKpisConcursosService', () => {
  it('cuenta dim_concurso por tipo y agrupa los sub-estados CPH', async () => {
    prismaMock.dimConcurso.count.mockImplementation(async ({ where }: { where: { tipo: string } }) => (where.tipo === 'cph' ? 1966 : 900))
    prismaMock.dimConcursoCph.groupBy.mockResolvedValue([
      { subEstado: 'c-dispo de llamado', _count: { _all: 3 } },
      { subEstado: null, _count: { _all: 7 } },
      { subEstado: 'a-sin autorizar', _count: { _all: 1 } },
    ])
    prismaMock.$queryRaw.mockResolvedValue([{ d0: 12.5, n0: 4n }])

    const r = await getKpisConcursosService({} as never)

    expect([r.totalCph, r.totalCeetps, r.total]).toEqual([1966, 900, 2866])
    expect(r.porSubEstadoCph).toEqual([
      { subEstado: 'a-sin autorizar', total: 1 },
      { subEstado: 'c-dispo de llamado', total: 3 },
    ])
    expect(r.tiempoPromedioPorEtapa[0]).toEqual({ etapa: 'Autorización → Sorteo de jurado', diasPromedio: 12.5, muestras: 4 })
    expect(sql().texto).toContain('dim_concurso_cph')
  })
})

describe('getKpisAlertasService', () => {
  it('cuenta las mismas bajas sin concurso que la pestaña de Incidencias (desde 2026, con cargo)', async () => {
    prismaMock.dimConcurso.findMany.mockResolvedValue([])
    bajasSinConcurso.mockResolvedValue({
      total: 390,
      rows: [{ id: 'i1', codigoCargo: 'CPH-1', idSialRol: 'R1', efector: 'HGAT', apellidoNombre: 'Perez, Ana', fechaBaja: new Date('2026-01-10') }],
    })

    const r = await getKpisAlertasService({} as never)

    expect(bajasSinConcurso).toHaveBeenCalledWith(expect.objectContaining({ subtipo: 'con_cargo', desde: '2026-01-01', limit: 100 }))
    expect(r.bajasSinConcursoTotal).toBe(390)
    expect(r.bajasSinConcurso[0]).toMatchObject({ id: 'i1', cargoCodigo: 'CPH-1', hospitalSigla: 'HGAT', personaApellidoNombre: 'Perez, Ana' })
  })
})

describe('getDistribucionCargosService', () => {
  it('reparte los cargos de dim_cargos por carrera y situación', async () => {
    const f = (estado: string, sub: string | null, concurso: boolean, n: number) => ({ escalafon: 'CPH', estado, sub_estado: sub, concurso, count: BigInt(n) })
    prismaMock.$queryRaw.mockResolvedValue([
      f('Vigente', 'Ocupado', false, 10), f('Vigente', 'Vacante', false, 3), f('Vigente', 'Vacante', true, 2), f('En validación', 'Vacante', false, 4),
    ])

    const r = await getDistribucionCargosService()

    expect(r.filas).toEqual([{ escalafon: 'CPH', ocupado: 10, vacante: 3, concurso: 2, validacion_vacante: 4, total: 19 }])
    expect(r.totales.total).toBe(19)
    expect(sql().texto).toContain('FROM dim_cargos')
    expect(sql().texto).toContain('dim_concurso')
  })
})
