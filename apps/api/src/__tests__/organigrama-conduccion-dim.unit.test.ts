import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// El organigrama toma de dim_* QUIÉN ocupa cada nodo (dim_puestos.cod_rep). Las
// tablas legacy solo aportan, por id_sial_rol, los ids para los enlaces, el
// código de cargo y las fechas (las de dim_* quedaron mal cargadas).
// =============================================================================

const dimPuestos = { findMany: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }
const dimPersonas = { findMany: vi.fn() }
const dimEfectores = { findMany: vi.fn() }
const ocupacion = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn() }
const persona = { findMany: vi.fn() }

vi.mock('../shared/prisma.js', () => ({
  prisma: { dimPuestos, dimActividadHechos, dimPersonas, dimEfectores, dimCargos, ocupacion, persona },
}))

const { listarConductoresDim, esPuestoVigente, invalidarCacheConductores } = await import('../modules/organigrama/conduccion.dim.js')

const puesto = (id: string, extra: Record<string, unknown> = {}) => ({
  idSialRol: id, codRep: 'N1', codigoRegistro: '37', jcat: 'P65', literalPuesto: 'jefe seccion',
  especialidad: 'hematologia', situacionRevista: 'activo', hospitalSigla: 'HZ',
  puestoDesde: new Date('2011-05-03'), puestoHasta: null, ...extra,
})

// Ocupación legacy: la usan dos consultas distintas (qué roles son jefatura por
// código de cargo, y el detalle de los roles encontrados).
let legacy: Array<Record<string, unknown>>
const legacyOcup = (id: string, codigo: string, extra: Record<string, unknown> = {}) => ({
  idSialRol: id, cargoId: `cargo-${id}`, cargoDesdeFecha: null, cargoHastaFecha: null,
  cargo: { codigo, escalafon: { nombre: 'Carrera Profesional' } }, ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  invalidarCacheConductores()
  legacy = []
  ocupacion.findMany.mockImplementation(async ({ where }: { where: { idSialRol?: { in: string[] } } }) =>
    where.idSialRol ? legacy.filter((o) => where.idSialRol!.in.includes(o.idSialRol as string)) : legacy,
  )
  dimPuestos.findMany.mockResolvedValue([])
  dimActividadHechos.findMany.mockImplementation(async ({ where }: { where: { idSialRol?: { in: string[] } } }) =>
    (where.idSialRol?.in ?? []).map((id) => ({ idSialRol: id, cuil: `cuil-${id}`, fechaHasta: null })),
  )
  dimPersonas.findMany.mockImplementation(async ({ where }: { where: { cuil: { in: string[] } } }) =>
    where.cuil.in.map((cuil) => ({ cuil, apellidoNombre: `Persona ${cuil}`, fechaNacimiento: new Date('1980-02-01') })),
  )
  dimEfectores.findMany.mockResolvedValue([{ sigla: 'HZ', nombre: 'Hospital Z' }])
  persona.findMany.mockResolvedValue([])
  dimCargos.findMany.mockResolvedValue([])
})

describe('esPuestoVigente', () => {
  const hoy = new Date('2026-12-02')
  it('sin fecha de fin o con fin futuro (jefatura con plazo) está vigente', () => {
    expect(esPuestoVigente(null, hoy)).toBe(true)
    expect(esPuestoVigente(new Date('2030-05-27'), hoy)).toBe(true)
  })
  it('con fin pasado no está vigente', () => {
    expect(esPuestoVigente(new Date('2026-07-12'), hoy)).toBe(false)
  })
})

describe('listarConductoresDim', () => {
  it('ubica a la persona en el nodo de dim_puestos y toma los ids legacy por id_sial_rol', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R1', { codRep: 'NODO-DIM' })])
    legacy = [legacyOcup('R1', 'CPH-J-000001')]
    persona.findMany.mockResolvedValue([{ id: 'p-1', cuil: 'cuil-R1' }])

    const [c] = await listarConductoresDim(['NODO-DIM'])

    expect(c).toMatchObject({
      codRep: 'NODO-DIM', idSialRol: 'R1', nombre: 'Persona cuil-R1',
      personaId: 'p-1', cargoId: 'cargo-R1', codigoCargo: 'CPH-J-000001', hospital: 'Hospital Z',
    })
  })

  it('muestra a quien todavía no existe en las tablas legacy, sin ids', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R2')])

    const [c] = await listarConductoresDim(['N1'])

    expect(c).toMatchObject({ nombre: 'Persona cuil-R2', personaId: null, cargoId: null, codigoCargo: null, codigoCargoDim: null })
  })

  it('descarta puestos que no son de conducción', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R3', { jcat: null })])
    expect(await listarConductoresDim(['N1'])).toEqual([])
  })

  it('un cargo con código de jefatura cuenta aunque no traiga JCAT', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R4', { jcat: null })])
    legacy = [legacyOcup('R4', 'CPH-J-POF-001577')]
    expect(await listarConductoresDim(['N1'])).toHaveLength(1)
  })

  it('oculta el segundo rol sin JCAT de la misma persona en el mismo nodo', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R5'), puesto('R6', { jcat: null })])
    legacy = [legacyOcup('R6', 'CPH-D-000007')]
    dimActividadHechos.findMany.mockResolvedValue([
      { idSialRol: 'R5', cuil: 'X', fechaHasta: null },
      { idSialRol: 'R6', cuil: 'X', fechaHasta: null },
    ])
    expect((await listarConductoresDim(['N1'])).map((c) => c.idSialRol)).toEqual(['R5'])
  })

  it('escribe el nombre como en la ficha (dim_* lo trae en mayúsculas y sin espacio)', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R8'), puesto('R9', { codRep: 'N2' })])
    dimPersonas.findMany.mockResolvedValue([
      { cuil: 'cuil-R8', apellidoNombre: 'NAPOLI,EDUARDO DANIEL' },
      { cuil: 'cuil-R9', apellidoNombre: 'PEREZ,ANA' },
    ])
    persona.findMany.mockResolvedValue([{ id: 'p-8', cuil: 'cuil-R8', apellidoNombre: 'Napoli, Eduardo Daniel' }])

    const nombres = (await listarConductoresDim(['N1', 'N2'])).map((c) => c.nombre)

    expect(nombres).toEqual(['Napoli, Eduardo Daniel', 'Perez, Ana'])
  })

  // Retenciones busca el cargo en dim_cargos, que usa otra numeración que la legacy.
  it('además del código que se muestra, da el de dim_* (actividad abierta)', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R10')])
    legacy = [legacyOcup('R10', 'CPH-D-000007')]
    dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R10', cuil: 'X', fechaHasta: null, codigoCargo: 'CPH-D-00004' }])
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-D-00004' }])

    const [c] = await listarConductoresDim(['N1'])

    expect(c).toMatchObject({ codigoCargo: 'CPH-D-000007', codigoCargoDim: 'CPH-D-00004' })
  })

  it('sin cargo en dim_cargos o con la actividad cerrada no hay código dim', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R11'), puesto('R12', { codRep: 'N2' })])
    dimActividadHechos.findMany.mockResolvedValue([
      { idSialRol: 'R11', cuil: 'Y', fechaHasta: null, codigoCargo: '37' },
      { idSialRol: 'R12', cuil: 'Z', fechaHasta: new Date('2024-01-01'), codigoCargo: 'CPH-D-00009' },
    ])
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-D-00009' }])

    expect((await listarConductoresDim(['N1', 'N2'])).map((c) => c.codigoCargoDim)).toEqual([null, null])
  })

  it('usa las fechas legacy cuando existen', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R7')])
    legacy = [legacyOcup('R7', 'CPH-J-1', { cargoDesdeFecha: new Date('2011-03-05') })]
    persona.findMany.mockResolvedValue([{ id: 'p-7', cuil: 'cuil-R7', fechaNacimiento: new Date('1980-01-02') }])

    const [c] = await listarConductoresDim(['N1'])

    expect(c!.cargoDesde).toEqual(new Date('2011-03-05'))
    expect(c!.fechaNacimiento).toEqual(new Date('1980-01-02'))
  })
})

// La lista se arma una vez para todos los nodos: cada árbol y el KPI la reutilizan.
describe('listarConductoresDim — caché', () => {
  beforeEach(() => {
    dimPuestos.findMany.mockResolvedValue([puesto('R1', { codRep: 'A' }), puesto('R2', { codRep: 'B' })])
  })

  it('devuelve solo los nodos pedidos sin volver a consultar la base', async () => {
    expect((await listarConductoresDim(['A'])).map((c) => c.idSialRol)).toEqual(['R1'])
    expect((await listarConductoresDim(['B'])).map((c) => c.idSialRol)).toEqual(['R2'])
    expect(await listarConductoresDim()).toHaveLength(2)
    expect(dimPuestos.findMany).toHaveBeenCalledTimes(1)
  })

  it('dos pedidos simultáneos comparten la misma consulta', async () => {
    await Promise.all([listarConductoresDim(['A']), listarConductoresDim()])
    expect(dimPuestos.findMany).toHaveBeenCalledTimes(1)
  })

  it('al invalidar (carga confirmada) vuelve a consultar', async () => {
    await listarConductoresDim()
    invalidarCacheConductores()
    await listarConductoresDim()
    expect(dimPuestos.findMany).toHaveBeenCalledTimes(2)
  })

  it('un error no queda guardado', async () => {
    dimPuestos.findMany.mockRejectedValueOnce(new Error('sin conexión'))
    await expect(listarConductoresDim()).rejects.toThrow('sin conexión')
    expect(await listarConductoresDim()).toHaveLength(2)
  })
})
