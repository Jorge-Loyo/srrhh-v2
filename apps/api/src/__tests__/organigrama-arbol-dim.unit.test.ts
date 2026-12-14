import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// getOrganigramaService arma titulares, co-jefes, retenciones y vacantes a
// partir de los conductores de dim_*; las tablas legacy no deciden quién está.
// =============================================================================

const listarConductoresDim = vi.fn()
const cuilsConPuestoActivo = vi.fn()
const dimOrganigrama = { findMany: vi.fn(), findUnique: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const cargo = { findMany: vi.fn() }
const areaProgramatica = { findMany: vi.fn() }
const queryRaw = vi.fn()

vi.mock('../shared/prisma.js', () => ({
  prisma: { dimOrganigrama, dimPuestos, cargo, areaProgramatica, $queryRaw: queryRaw },
}))
vi.mock('../shared/cargosOcultos.js', () => ({ cargoIdsOcultosPorRolRedundante: vi.fn(async () => []) }))
vi.mock('../modules/organigrama/conduccion.dim.js', () => ({
  listarConductoresDim,
  cuilsConPuestoActivo,
  invalidarCacheConductores: vi.fn(),
}))

const { getOrganigramaService, getVacantesConduccionService, invalidarCacheVacantes } = await import(
  '../modules/organigrama/organigrama.service.js'
)

const nodo = (cod: string, padre: string | null, tipo = 'DEPT') => ({
  codigoReparticion: cod, padre, tipo, lvl: padre === 'ROOT' ? 1 : 2, descRep: `rep ${cod}`,
  sigla: 'HZ', regimenEmpleo: 'CPS', universoTotalizador: 'x',
})

const conductor = (idSialRol: string, codRep: string, extra: Record<string, unknown> = {}) => ({
  idSialRol, codRep, codigoRegistro: '37', jcat: 'P62', situacionRevista: 'activo',
  literalPuesto: 'jefe departamento', especialidad: null, hospital: 'Hospital Z',
  cuil: `cuil-${idSialRol}`, nombre: `Persona ${idSialRol}`, sexo: null, mailLaboral: null, telefono: null,
  fechaNacimiento: null, antiguedadDesde: null, cargoDesde: null, cargoHasta: null,
  personaId: null, cargoId: null, codigoCargo: null, codigoCargoDim: null, escalafon: null, ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  invalidarCacheVacantes()
  dimOrganigrama.findMany.mockResolvedValue([nodo('H', 'ROOT', 'DHOS'), nodo('A', 'H'), nodo('B', 'H')])
  dimPuestos.findMany.mockResolvedValue([])
  cargo.findMany.mockResolvedValue([])
  areaProgramatica.findMany.mockResolvedValue([])
  cuilsConPuestoActivo.mockResolvedValue(new Set())
  listarConductoresDim.mockResolvedValue([])
  queryRaw.mockResolvedValue([])
})

const arbol = async () => {
  const { data } = await getOrganigramaService({ sigla: 'HZ' })
  return { raiz: data, a: data.hijos.find((n) => n.id === 'A')!, b: data.hijos.find((n) => n.id === 'B')! }
}

describe('getOrganigramaService — ocupación desde dim_*', () => {
  it('muestra como titular al de mayor jerarquía y al resto como otros titulares', async () => {
    listarConductoresDim.mockResolvedValue([
      conductor('seccion', 'A', { jcat: 'P65' }),
      conductor('depto', 'A', { jcat: 'P62' }),
    ])

    const { a, b } = await arbol()

    expect(listarConductoresDim).toHaveBeenCalledWith(['H', 'A', 'B'])
    expect(a.persona).toMatchObject({ idSialRol: 'depto', nombre: 'Persona depto', personaId: null })
    expect(a.otrosTitulares.map((o) => o.nombre)).toEqual(['Persona seccion'])
    expect(b.persona).toBeNull()
  })

  it('pasa a la ficha el código dim, que es el que entiende Retenciones', async () => {
    listarConductoresDim.mockResolvedValue([conductor('d', 'A', { codigoCargo: 'CPH-D-000007', codigoCargoDim: 'CPH-D-00007' })])
    const { a } = await arbol()
    expect(a.persona).toMatchObject({ codigoCargo: 'CPH-D-000007', codigoCargoDim: 'CPH-D-00007' })
  })

  it('informa al jefe en retención de cargo sin darlo por titular', async () => {
    listarConductoresDim.mockResolvedValue([conductor('r', 'A', { situacionRevista: 'Retencion de Cargo' })])
    cuilsConPuestoActivo.mockResolvedValue(new Set(['cuil-r']))

    const { a } = await arbol()

    expect(a.persona).toBeNull()
    expect(a.titularEnRetencion).toMatchObject({ nombre: 'Persona r', tieneOtroCargoActivo: true })
  })

  it('clasifica el nodo sin jefatura según los puestos de dim_*', async () => {
    dimPuestos.findMany.mockResolvedValue([{ codRep: 'B', codigoRegistro: '23' }])

    const { a, b } = await arbol()

    expect(b.razonSinCargo).toBe('guardia_residencia_docente')
    expect(a.razonSinCargo).toBe('sin_cargo')
  })
})

describe('getVacantesConduccionService', () => {
  it('toma como ocupados los nodos con conductor activo en dim_*', async () => {
    listarConductoresDim.mockResolvedValue([
      conductor('x', 'A'),
      conductor('y', 'B', { situacionRevista: 'retencion de cargo' }),
    ])

    queryRaw.mockImplementation(async (q: { strings?: string[] }) =>
      (q.strings ?? []).join('').includes('FROM dim_organigrama og')
        ? [
            { codigo_repa: 'A', desc_rep: 'rep A', tipo: 'DEPT', regimen_empleo: 'CPS', sigla: 'HZ', hospital_nombre: 'Hospital Z' },
            { codigo_repa: 'B', desc_rep: 'rep B', tipo: 'DEPT', regimen_empleo: 'CPS', sigla: 'HZ', hospital_nombre: 'Hospital Z' },
          ]
        : [{ cod_rep: 'B', codigo_cargo: 'CPH-J-POF-00002', escalafon: 'CPH' }],
    )

    const r = await getVacantesConduccionService()

    // A tiene conductor activo: no es vacante. B (titular en retención) sí, con el cargo vacante de dim_cargos.
    expect(r.vacantes.map((v) => v.codigoRepa)).toEqual(['B'])
    expect(r.vacantes[0]).toMatchObject({ codigo: 'CPH-J-POF-00002', frio: false })
  })
})
