import { describe, it, expect, vi, beforeEach } from 'vitest'
// =============================================================================
// El organigrama toma de dim_* quién ocupa cada nodo: dim_puestos (nodo, JCAT, vigencia), dim_actividad_hechos
// (CUIL y cargo), dim_cargos (el código existe), dim_personas (nombre y contacto) y dim_carreras (escalafón).
// =============================================================================
const dimPuestos = { findMany: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }
const dimPersonas = { findMany: vi.fn() }
const dimEfectores = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn() }
const dimCarreras = { findMany: vi.fn() }
vi.mock('../shared/prisma.js', () => ({
  prisma: { dimPuestos, dimActividadHechos, dimPersonas, dimEfectores, dimCargos, dimCarreras },
}))
const { listarConductoresDim, esPuestoVigente, invalidarCacheConductores } = await import('../modules/organigrama/conduccion.dim.js')
const puesto = (id: string, extra: Record<string, unknown> = {}) => ({
  idSialRol: id, codRep: 'N1', codigoRegistro: '37', jcat: 'P65', literalPuesto: 'jefe seccion',
  especialidad: 'hematologia', situacionRevista: 'activo', hospitalSigla: 'HZ',
  puestoDesde: new Date('2011-05-03'), puestoHasta: null, ...extra,
})
// Actividad de cada rol: por defecto abierta y sin cargo.
let hechos: Array<Record<string, unknown>> | null
beforeEach(() => {
  vi.clearAllMocks()
  invalidarCacheConductores()
  hechos = null
  dimPuestos.findMany.mockResolvedValue([])
  dimActividadHechos.findMany.mockImplementation(async ({ where }: { where: { idSialRol?: { in: string[] }; fechaHasta?: null } }) => {
    if (!where.idSialRol) return hechos?.filter((h) => h.fechaHasta === null) ?? [] // roles de jefatura por código
    return hechos ?? where.idSialRol.in.map((id) => ({ idSialRol: id, cuil: `cuil-${id}`, fechaHasta: null, fechaDesde: null, codigoCargo: null }))
  })
  dimPersonas.findMany.mockImplementation(async ({ where }: { where: { cuil: { in: string[] } } }) =>
    where.cuil.in.map((cuil) => ({ cuil, apellidoNombre: `Persona ${cuil}`, fechaNacimiento: new Date('1980-02-01') })),
  )
  dimEfectores.findMany.mockResolvedValue([{ sigla: 'HZ', nombre: 'Hospital Z' }])
  dimCargos.findMany.mockResolvedValue([])
  dimCarreras.findMany.mockResolvedValue([{ codigoRegistro: '37', escalafon: 'Carrera Profesional', litCodReg: 'CPH' }])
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
  it('ubica a la persona en el nodo de dim_puestos; persona = CUIL y cargo = código de dim_cargos', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R1', { codRep: 'NODO-DIM' })])
    hechos = [{ idSialRol: 'R1', cuil: 'cuil-R1', fechaHasta: null, fechaDesde: null, codigoCargo: 'CPH-J-POF-00001' }]
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-J-POF-00001' }])
    const [c] = await listarConductoresDim(['NODO-DIM'])
    expect(c).toMatchObject({
      codRep: 'NODO-DIM', idSialRol: 'R1', nombre: 'Persona cuil-R1', personaId: 'cuil-R1',
      cargoId: 'CPH-J-POF-00001', codigoCargo: 'CPH-J-POF-00001', codigoCargoDim: 'CPH-J-POF-00001',
      hospital: 'Hospital Z', escalafon: 'Carrera Profesional',
    })
  })
  it('sin cargo en dim_cargos o con la actividad cerrada no hay código', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R11'), puesto('R12', { codRep: 'N2' })])
    hechos = [
      { idSialRol: 'R11', cuil: 'Y', fechaHasta: null, codigoCargo: '37' },
      { idSialRol: 'R12', cuil: 'Z', fechaHasta: new Date('2024-01-01'), codigoCargo: 'CPH-D-00009' },
    ]
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-D-00009' }])
    expect((await listarConductoresDim(['N1', 'N2'])).map((c) => c.codigoCargo)).toEqual([null, null])
  })
  it('descarta puestos que no son de conducción', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R3', { jcat: null })])
    expect(await listarConductoresDim(['N1'])).toEqual([])
  })
  it('un cargo con código de jefatura cuenta aunque el puesto no traiga JCAT', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R4', { jcat: null })])
    hechos = [{ idSialRol: 'R4', cuil: 'cuil-R4', fechaHasta: null, codigoCargo: 'CPH-J-POF-01577' }]
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-J-POF-01577' }])
    expect(await listarConductoresDim(['N1'])).toHaveLength(1)
  })
  it('oculta el segundo rol sin JCAT de la misma persona en el mismo nodo', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R5'), puesto('R6', { jcat: null })])
    hechos = [
      { idSialRol: 'R5', cuil: 'X', fechaHasta: null, codigoCargo: null },
      { idSialRol: 'R6', cuil: 'X', fechaHasta: null, codigoCargo: 'CPH-D-00007' },
    ]
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-D-00007' }])
    expect((await listarConductoresDim(['N1'])).map((c) => c.idSialRol)).toEqual(['R5'])
  })
  it('escribe el nombre como en la ficha (dim_* lo trae en mayúsculas y sin espacio)', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R8'), puesto('R9', { codRep: 'N2' })])
    dimPersonas.findMany.mockResolvedValue([
      { cuil: 'cuil-R8', apellidoNombre: 'NAPOLI,EDUARDO DANIEL' },
      { cuil: 'cuil-R9', apellidoNombre: 'Perez, Ana' },
    ])
    const nombres = (await listarConductoresDim(['N1', 'N2'])).map((c) => c.nombre)
    expect(nombres).toEqual(['Napoli, Eduardo Daniel', 'Perez, Ana'])
  })
  it('las fechas del cargo salen del puesto del padrón', async () => {
    dimPuestos.findMany.mockResolvedValue([puesto('R7', { puestoDesde: new Date('2011-03-05') })])
    const [c] = await listarConductoresDim(['N1'])
    expect(c!.cargoDesde).toEqual(new Date('2011-03-05'))
    expect(c!.fechaNacimiento).toEqual(new Date('1980-02-01'))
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
