import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// B-16 — listados de Validación y Retenidos calculados desde dim_* (padrón real),
// enriquecidos con el cargo legacy cuando existe (cruce id_sial = id_sial_rol).
// Se mockea Prisma: no se toca la base.
// =============================================================================

const queryRaw = vi.fn()
const dimActividadHechos = { findMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimEfectores = { findMany: vi.fn() }
const dimPersonas = { findMany: vi.fn() }
const cargo = { findMany: vi.fn() }
const codigoRegistro = { findMany: vi.fn() }

vi.mock('../shared/prisma.js', () => ({
  prisma: { $queryRaw: queryRaw, dimActividadHechos, dimPuestos, dimEfectores, dimPersonas, cargo, codigoRegistro },
}))

const { listValidacionRetencionesDimService, listRetenidosDimService } =
  await import('../modules/retenciones/retenciones.service.js')

interface Act { cuil: string; idSialRol: string; situacionRevista: string | null; fechaDesde?: Date }
interface Pu { idSialRol: string; literalPuesto?: string | null; codRep?: string | null; descRep?: string | null; jcat?: string | null; hospitalSigla?: string; codigoRegistro?: string }

/** Arma el escenario: actividades abiertas, puestos y (opcional) cargos legacy. */
function escenario(opts: { cuilsSql: string[]; acts: Act[]; puestos: Pu[]; legacy?: { id: string; idSial: string; codigo?: string; tipoOrigen?: string; estado?: string }[]; nombres?: Record<string, string> }) {
  queryRaw.mockResolvedValue(opts.cuilsSql.map((cuil) => ({ cuil })))
  dimActividadHechos.findMany.mockResolvedValue(opts.acts.map((a) => ({ fechaDesde: new Date('2020-01-01'), ...a })))
  dimPuestos.findMany.mockResolvedValue(
    opts.puestos.map((p) => ({ literalPuesto: 'Médico', codRep: 'R1', descRep: 'Servicio', jcat: null, hospitalSigla: 'HZ', codigoRegistro: '37', ...p })),
  )
  cargo.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) => {
    if ('idSial' in args.where) {
      return (opts.legacy ?? []).map((l) => ({ codigo: null, tipoOrigen: null, estado: 'vigente', periodoHasta: null, ...l }))
    }
    return [] // búsqueda de remplazantes vigentes (cargoRetenidoId)
  })
  codigoRegistro.findMany.mockResolvedValue([
    { codigo: '37', escalafon: { nombre: 'Profesionales' } },
    { codigo: '40', escalafon: { nombre: 'Docentes' } },
    { codigo: '50', escalafon: { nombre: 'Residentes' } },
  ])
  dimEfectores.findMany.mockResolvedValue([{ sigla: 'HZ', nombre: 'Hospital Zonal' }])
  dimPersonas.findMany.mockResolvedValue(Object.entries(opts.nombres ?? {}).map(([cuil, apellidoNombre]) => ({ cuil, apellidoNombre })))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('listValidacionRetencionesDimService', () => {
  it('sin personas con 2+ actividades abiertas → [] sin consultar el resto', async () => {
    queryRaw.mockResolvedValue([])
    expect(await listValidacionRetencionesDimService()).toEqual([])
    expect(dimActividadHechos.findMany).not.toHaveBeenCalled()
  })

  it('2 cargos asistenciales distintos, ninguno retención → aparece, con nombre y hospital', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [
        { cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' },
        { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' },
      ],
      puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2' }],
      nombres: { '20111': 'PEREZ, JUAN' },
    })
    const r = await listValidacionRetencionesDimService()
    expect(r).toHaveLength(1)
    expect(r[0].persona).toEqual({ id: '20111', apellidoNombre: 'PEREZ, JUAN', cuil: '20111' })
    expect(r[0].cargos).toHaveLength(2)
    expect(r[0].cargos[0].hospital).toEqual({ sigla: 'HZ', nombre: 'Hospital Zonal' })
    expect(r[0].cargos[0].escalafon.nombre).toBe('Profesionales')
  })

  it('sin cargo legacy → fila no accionable con id "dim:<id_sial_rol>"', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' }],
      puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2' }],
    })
    const [p] = await listValidacionRetencionesDimService()
    expect(p.cargos.every((c) => c.accionable === false && c.id.startsWith('dim:'))).toBe(true)
  })

  it('con cargo legacy → accionable y usa el id/código legacy', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' }],
      puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2' }],
      legacy: [{ id: 'leg-A', idSial: 'A', codigo: 'MED-1', tipoOrigen: 'R' }],
    })
    const [p] = await listValidacionRetencionesDimService()
    const a = p.cargos.find((c) => c.codigo === 'MED-1')!
    expect(a).toMatchObject({ id: 'leg-A', accionable: true, tipoOrigen: 'R' })
    expect(p.cargos.find((c) => c.codigo === 'B')!.accionable).toBe(false)
  })

  it('un cargo docente/residente no cuenta: persona con asistencial + docente → no aparece', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' }],
      puestos: [{ idSialRol: 'A', codigoRegistro: '37' }, { idSialRol: 'B', codigoRegistro: '40' }],
    })
    expect(await listValidacionRetencionesDimService()).toEqual([])
  })

  it('suplente de guardia no cuenta como cargo activo', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' }],
      puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2', descRep: 'HZ - SUP. DE GUARDIA' }],
    })
    expect(await listValidacionRetencionesDimService()).toEqual([])
  })

  it('mismo puesto y repartición con y sin jefatura = mismo cargo → no es retención', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' }],
      puestos: [{ idSialRol: 'A', codRep: 'R1', jcat: 'J1' }, { idSialRol: 'B', codRep: 'R1', jcat: null }],
    })
    expect(await listValidacionRetencionesDimService()).toEqual([])
  })

  it('si alguno ya está formalizado como retención o comisión → no aparece', async () => {
    for (const sr of ['Retencion de Cargo', 'Retención de cargo', 'Comisión']) {
      escenario({
        cuilsSql: ['20111'],
        acts: [{ cuil: '20111', idSialRol: 'A', situacionRevista: 'Planta' }, { cuil: '20111', idSialRol: 'B', situacionRevista: sr }],
        puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2' }],
      })
      expect(await listValidacionRetencionesDimService()).toEqual([])
    }
  })

  it('ordena por apellido y nombre', async () => {
    escenario({
      cuilsSql: ['2', '1'],
      acts: [
        { cuil: '1', idSialRol: 'A', situacionRevista: 'P' }, { cuil: '1', idSialRol: 'B', situacionRevista: 'P' },
        { cuil: '2', idSialRol: 'C', situacionRevista: 'P' }, { cuil: '2', idSialRol: 'D', situacionRevista: 'P' },
      ],
      puestos: [{ idSialRol: 'A', codRep: 'R1' }, { idSialRol: 'B', codRep: 'R2' }, { idSialRol: 'C', codRep: 'R3' }, { idSialRol: 'D', codRep: 'R4' }],
      nombres: { '1': 'ZUNINO, ANA', '2': 'ACOSTA, LUIS' },
    })
    const r = await listValidacionRetencionesDimService()
    expect(r.map((x) => x.persona.apellidoNombre)).toEqual(['ACOSTA, LUIS', 'ZUNINO, ANA'])
  })
})

describe('listRetenidosDimService', () => {
  it('sin retenidos → []', async () => {
    queryRaw.mockResolvedValue([])
    expect(await listRetenidosDimService()).toEqual([])
  })

  it('separa retenidos de cargos actuales y marca conducción', async () => {
    escenario({
      cuilsSql: ['20111'],
      acts: [
        { cuil: '20111', idSialRol: 'A', situacionRevista: 'Retención de Cargo' },
        { cuil: '20111', idSialRol: 'B', situacionRevista: 'Planta' },
      ],
      puestos: [{ idSialRol: 'A', literalPuesto: 'Médico' }, { idSialRol: 'B', literalPuesto: 'Jefe de Servicio' }],
      nombres: { '20111': 'PEREZ, JUAN' },
    })
    const [p] = await listRetenidosDimService()
    expect(p.persona.apellidoNombre).toBe('PEREZ, JUAN')
    expect(p.retenidos.map((r) => r.ocupacionId)).toEqual(['A'])
    expect(p.cargosActuales.map((c) => c.codigo)).toEqual(['B'])
    expect(p.cargosActuales[0].esConduccion).toBe(true)
  })
})
