import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// =============================================================================
// Wizard CEETPS — Etapa 2: asignación manual del jurado (reemplaza el sorteo).
// Primero se fijan los lugares (titulares/suplentes), después se asignan
// personas con cargo vigente. Sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): la persona
// es el CUIL (D3) y, en la división 1 → 2, el jurado es el del principal (D6).
// =============================================================================
const dimConcurso = { findUnique: vi.fn() }
const dimConcursoCeetps = { update: vi.fn() }
const dimMiembroJuradoCeetps = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  delete: vi.fn(),
  update: vi.fn(),
}
const dimPersonas = { findUnique: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn() }
const tx = { dimConcurso, dimConcursoCeetps, dimMiembroJuradoCeetps, dimPersonas, dimActividadHechos, dimCargos }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))

const {
  getJuradoCeetpsService,
  setCantidadesJuradoService,
  agregarMiembroJuradoService,
  quitarMiembroJuradoService,
} = await import('../modules/concursos-ceetps/jurado.service.js')

const CUIL = '27111111112'

function dadoConcurso(hija: Record<string, unknown> = {}, padre: Record<string, unknown> = {}) {
  const porId: Record<string, unknown> = { ce1: concursoDim(padre, hija) }
  dimConcurso.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => porId[where.id] ?? null)
  return porId
}

beforeEach(() => {
  vi.clearAllMocks()
  dimMiembroJuradoCeetps.findMany.mockResolvedValue([])
  dimMiembroJuradoCeetps.findFirst.mockResolvedValue(null)
  dimMiembroJuradoCeetps.create.mockResolvedValue({ id: 'm1' })
  dimConcursoCeetps.update.mockResolvedValue({})
  // Persona activa con una actividad abierta sobre un cargo Vigente.
  dimPersonas.findUnique.mockResolvedValue({ cuil: CUIL, apellidoNombre: 'PEREZ, ANA', activo: true })
  dimActividadHechos.findMany.mockResolvedValue([{ codigoCargo: 'ENF-00099' }])
  dimCargos.findMany.mockResolvedValue([
    { codigoCargo: 'ENF-00099', literalPuestoLegacy: null, efector: 'HA', dimTipoCargo: { nombre: 'ENFERMERA' }, dimEfector: { nombre: 'Hospital Argerich' } },
  ])
})

describe('getJuradoCeetpsService', () => {
  it('devuelve los lugares y los miembros ordenados, con el CUIL como personaId', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([
      { id: 'm1', concursoId: 'ce1', personaId: null, cuil: CUIL, rol: 'titular', orden: 1, apellidoNombre: 'PEREZ, ANA' },
    ])
    const j = await getJuradoCeetpsService('ce1')
    expect(j).toMatchObject({
      cantTitulares: 2,
      cantSuplentes: 1,
      miembros: [{ id: 'm1', personaId: CUIL, cuil: CUIL, rol: 'titular', orden: 1, concursoCeetpsId: 'ce1' }],
    })
    expect(dimMiembroJuradoCeetps.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { concursoId: 'ce1' } }))
  })

  it('404 si el concurso no existe', async () => {
    dadoConcurso()
    await expect(getJuradoCeetpsService('nada')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('404 si el concurso no es CEETPS', async () => {
    dimConcurso.findUnique.mockResolvedValue({ ...concursoDim(), tipo: 'cph', ceetps: null })
    await expect(getJuradoCeetpsService('ce1')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('D6: en la división 1 → 2 el jurado y los lugares son los del principal', async () => {
    const porId = dadoConcurso({}, { concursoPrincipalId: 'p1' })
    porId.p1 = concursoDim({ id: 'p1' }, { juradoCantTitulares: 3, juradoCantSuplentes: 2 })
    const j = await getJuradoCeetpsService('ce1')
    expect(j).toMatchObject({ cantTitulares: 3, cantSuplentes: 2 })
    expect(dimMiembroJuradoCeetps.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { concursoId: 'p1' } }))
  })
})

describe('setCantidadesJuradoService', () => {
  it('guarda los lugares', async () => {
    dadoConcurso({ juradoCantTitulares: null, juradoCantSuplentes: null })
    await setCantidadesJuradoService('ce1', { cantTitulares: 3, cantSuplentes: 2 })
    expect(dimConcursoCeetps.update).toHaveBeenCalledWith({
      where: { concursoId: 'ce1' },
      data: { juradoCantTitulares: 3, juradoCantSuplentes: 2 },
    })
  })

  it('409 al bajar los lugares por debajo de los miembros ya asignados', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([
      { id: 'm1', rol: 'titular', orden: 1 },
      { id: 'm2', rol: 'titular', orden: 2 },
    ])
    await expect(setCantidadesJuradoService('ce1', { cantTitulares: 1, cantSuplentes: 1 })).rejects.toMatchObject({ statusCode: 409 })
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
  })

  it('409 en concurso finalizado', async () => {
    dadoConcurso({}, { estado: 'finalizado' })
    await expect(setCantidadesJuradoService('ce1', { cantTitulares: 1, cantSuplentes: 0 })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('D5: 409 si el concurso sigue en la etapa 1 (caratulación en Gestión de Cargos)', async () => {
    dadoConcurso({ subEstado: 'a-caratulado' }, { etapa: 1 })
    await expect(setCantidadesJuradoService('ce1', { cantTitulares: 1, cantSuplentes: 0 })).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('etapa 1'),
    })
  })
})

describe('agregarMiembroJuradoService', () => {
  it('agrega un titular elegible con los datos congelados y el siguiente orden', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([{ id: 'm0', cuil: '20000000001', rol: 'titular', orden: 1 }])
    await agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'titular' })
    expect(dimMiembroJuradoCeetps.create).toHaveBeenCalledWith({
      data: {
        concursoId: 'ce1',
        personaId: null,
        rol: 'titular',
        orden: 2,
        apellidoNombre: 'PEREZ, ANA',
        cuil: CUIL,
        hospitalNombre: 'Hospital Argerich',
        puesto: 'ENFERMERA',
      },
    })
  })

  it('busca el cargo vigente ocupado en dim: actividad abierta sobre un cargo Vigente', async () => {
    dadoConcurso()
    await agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'suplente' })
    expect(dimActividadHechos.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cuil: CUIL, fechaHasta: null, codigoCargo: { not: null } } }),
    )
    expect(dimCargos.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { codigoCargo: { in: ['ENF-00099'] }, estado: 'Vigente' } }),
    )
  })

  it('409 si la persona ya está en el jurado (aunque sea en el otro rol)', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([{ id: 'm1', cuil: CUIL, rol: 'titular', orden: 1 }])
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'suplente' })).rejects.toMatchObject({ statusCode: 409 })
    expect(dimMiembroJuradoCeetps.create).not.toHaveBeenCalled()
  })

  it('409 si todavía no se definieron los lugares', async () => {
    dadoConcurso({ juradoCantTitulares: null, juradoCantSuplentes: null })
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'titular' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('409 si el rol ya está completo', async () => {
    dadoConcurso({ juradoCantSuplentes: 1 })
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([{ id: 'm1', cuil: '20999999991', rol: 'suplente', orden: 1 }])
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'suplente' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('409 si la persona no tiene un cargo vigente', async () => {
    dadoConcurso()
    dimCargos.findMany.mockResolvedValue([])
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'titular' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('409 si la persona no está activa', async () => {
    dadoConcurso()
    dimPersonas.findUnique.mockResolvedValue({ cuil: CUIL, apellidoNombre: 'PEREZ, ANA', activo: false })
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'titular' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('409 en concurso desierto', async () => {
    dadoConcurso({ subEstado: 'k-desierto' })
    await expect(agregarMiembroJuradoService('ce1', { personaId: CUIL, rol: 'titular' })).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('quitarMiembroJuradoService', () => {
  it('borra el miembro y renumera el orden de su rol', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findFirst.mockResolvedValue({ id: 'm1', rol: 'titular', orden: 1 })
    dimMiembroJuradoCeetps.findMany.mockResolvedValue([{ id: 'm2', rol: 'titular', orden: 2 }])
    await quitarMiembroJuradoService('ce1', 'm1')
    expect(dimMiembroJuradoCeetps.delete).toHaveBeenCalledWith({ where: { id: 'm1' } })
    expect(dimMiembroJuradoCeetps.update).toHaveBeenCalledWith({ where: { id: 'm2' }, data: { orden: 1 } })
  })

  it('404 si el miembro no es de este concurso', async () => {
    dadoConcurso()
    dimMiembroJuradoCeetps.findFirst.mockResolvedValue(null)
    await expect(quitarMiembroJuradoService('ce1', 'otro')).rejects.toMatchObject({ statusCode: 404 })
  })
})
