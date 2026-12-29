import { describe, it, expect, vi, beforeEach } from 'vitest'

// Helper de recálculo dim: el mock expone SOLO modelos dim*; cualquier modelo legacy lanza.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { update: fn() },
  $transaction: fn(),
}
const LEGACY = ['cargo', 'concurso', 'concursoCph', 'persona', 'ocupacion', 'hospital']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
// El servicio importa dependencias que no se usan acá.
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))
vi.mock('../dominio/concursos/etapa1.service.js', () => ({
  cargoDeSuspendidoANoVigenteTx: vi.fn(), rechazarCamposDeEtapa1: vi.fn(), CAMPOS_ETAPA1_CPH: [],
}))

const { dimAssertEtapa2Habilitada, recalcularDimConcursoCph } = await import('../modules/dim-concursos-cph/dim-recalcular.js')

const ID = '11111111-1111-4111-8111-111111111111'
const cphBase = {
  suspendido: false, pendienteAutorizacion: false, fechaAutorizacion: null, sorteoJurado: null, disposicion: null,
  inscripcionCerrada: false, ordenMeritoConfirmado: false, saltoOmAt: null,
}
function padre(over: Record<string, unknown> = {}, cph: Record<string, unknown> = {}) {
  return { id: ID, tipo: 'cph', motivoOrigen: 'alta_por_baja', eeCreacion: null, eeBaja: 'EX-BAJA', eeConcurso: 'EX-1', cph: { ...cphBase, ...cph }, ...over }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...data }))
})

describe('dimAssertEtapa2Habilitada', () => {
  it('nuevo_cargo sin eeCreacion: 409 con el mensaje de SGRASV', async () => {
    db.dimConcurso.findUnique.mockResolvedValue({ motivoOrigen: 'nuevo_cargo', eeCreacion: null })
    await expect(dimAssertEtapa2Habilitada(ID)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('nuevo_cargo ya autorizado: no bloquea', async () => {
    db.dimConcurso.findUnique.mockResolvedValue({ motivoOrigen: 'nuevo_cargo', eeCreacion: 'EX-2026' })
    await expect(dimAssertEtapa2Habilitada(ID)).resolves.toBeUndefined()
  })
  it('otros motivos: no bloquea', async () => {
    db.dimConcurso.findUnique.mockResolvedValue({ motivoOrigen: 'alta_por_baja', eeCreacion: null })
    await expect(dimAssertEtapa2Habilitada(ID)).resolves.toBeUndefined()
  })
  it('concurso inexistente: no hace nada', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(null)
    await expect(dimAssertEtapa2Habilitada(ID)).resolves.toBeUndefined()
  })
})

describe('recalcularDimConcursoCph', () => {
  it('con sorteoJurado el subEstado es b-sorteo jur y el padre queda activo', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(padre())
    const r = await recalcularDimConcursoCph(prismaMock as never, ID, { sorteoJurado: new Date('2026-05-01') })
    expect(r.calc.subEstado).toBe('b-sorteo jur')
    expect(db.dimConcursoCph.update).toHaveBeenCalledWith({
      where: { concursoId: ID },
      data: { sorteoJurado: new Date('2026-05-01'), subEstado: 'b-sorteo jur' },
    })
    expect(db.dimConcurso.update).toHaveBeenCalledWith({ where: { id: ID }, data: { estado: 'activo' } })
  })
  it('con disposicion el subEstado es c-dispo de llamado', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(padre({}, { sorteoJurado: new Date('2026-05-01') }))
    const r = await recalcularDimConcursoCph(prismaMock as never, ID, { disposicion: 'DI-1' })
    expect(r.calc.subEstado).toBe('c-dispo de llamado')
  })
  it('limpiar sorteoJurado retrocede el subEstado', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(padre({}, { sorteoJurado: new Date('2026-05-01') }))
    const r = await recalcularDimConcursoCph(prismaMock as never, ID, { sorteoJurado: null })
    expect(r.calc.subEstado).toBe('a-caratulado')
  })
  it('saltoOmAt prende f-ifacs', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(padre())
    const r = await recalcularDimConcursoCph(prismaMock as never, ID, { saltoOmAt: new Date() })
    expect(r.calc.subEstado).toBe('f-ifacs')
  })
  it('concurso suspendido: el padre queda suspendido', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(padre({}, { suspendido: true }))
    await recalcularDimConcursoCph(prismaMock as never, ID)
    expect(db.dimConcurso.update).toHaveBeenCalledWith({ where: { id: ID }, data: { estado: 'suspendido' } })
  })
  it('concurso inexistente: 404', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(null)
    await expect(recalcularDimConcursoCph(prismaMock as never, ID)).rejects.toMatchObject({ statusCode: 404 })
  })
})
