import { describe, it, expect, vi, beforeEach } from 'vitest'

// Sorteo de jurado CPH sobre dim_*. Los modelos legacy de concursos (concursoCph, concurso) lanzan error;
// las tablas compartidas (cargo, hospital, ocupacion, codigoRegistro) sí se simulan.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { update: fn() },
  dimSorteoJuradoCph: { findFirst: fn(), findUnique: fn(), findMany: fn(), create: fn(), update: fn(), delete: fn(), deleteMany: fn(), count: fn() },
  dimMiembroJuradoCph: { createMany: fn() },
  cargo: { findFirst: fn() },
  codigoRegistro: { findUnique: fn() },
  hospital: { findUnique: fn() },
  ocupacion: { findMany: fn() },
  $transaction: fn(),
}
const LEGACY = ['concurso', 'concursoCph', 'sorteoJurado']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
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

const svc = await import('../modules/dim-concursos-cph/dim-sorteoJurado.service.js')
const reglas = await import('../modules/dim-concursos-cph/dim-sorteoJurado.reglas.js')

const ID = '11111111-1111-4111-8111-111111111111'
const SORTEO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const FECHA = new Date('2026-05-01T00:00:00.000Z')

function concurso(over: Record<string, unknown> = {}, cph: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'alta_por_baja', eeCreacion: null, eeBaja: 'EX-BAJA', eeConcurso: 'EX-1',
    efector: 'HGAIP', codigoCargo: 'MED-00100', codigoRegistro: '85', especialidad: null,
    cph: {
      suspendido: false, pendienteAutorizacion: false, tipoGestion: 'descentralizado', especialidadSolicitada: 'Clinica Medica',
      puestoSolicitado: 'Medico de planta', codigoRegistroSolicitado: null, personaDesignadaId: null, sorteoJurado: null, ...cph,
    },
    ...over,
  }
}
const cand = (i: number) => ({
  codigoJefaturas: '1',
  persona: { id: `p${i}`, apellidoNombre: `Apellido${i}, Nombre`, cuil: `2000000000${i}`, antiguedadDesde: new Date('2000-01-01'), especialidadCph: 'Clínica Médica' },
  cargo: { hospitalId: 'h1', literalPuesto: 'Medico de planta', descripcionRepa: 'Servicio', hospital: { nombre: 'Hospital', sigla: 'HGAIP' } },
})
const datosHijo = () => db.dimConcursoCph.update.mock.calls.at(-1)![0].data as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.dimConcurso.findUnique.mockResolvedValue(concurso())
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: unknown }) => data)
  db.dimSorteoJuradoCph.findFirst.mockResolvedValue(null)
  db.dimSorteoJuradoCph.create.mockResolvedValue({ id: SORTEO })
  db.dimSorteoJuradoCph.findUnique.mockResolvedValue({ id: SORTEO, miembros: [] })
  db.dimSorteoJuradoCph.count.mockResolvedValue(0)
  db.cargo.findFirst.mockResolvedValue({ escalafonId: 'esc1', literalPuesto: 'Medico de planta', especialidadLegacy: null, especialidadPuesto: null, escalafon: { nombre: 'Medicos' } })
  db.codigoRegistro.findUnique.mockResolvedValue(null)
  db.hospital.findUnique.mockResolvedValue({ id: 'h1', nombre: 'Hospital', sigla: 'HGAIP' })
  db.ocupacion.findMany.mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map(cand))
})

describe('generar sorteo', () => {
  const body = { cantTitulares: 3, cantSuplentes: 3, antiguedadMinimaAnios: 15 }
  it('no fija sorteoJurado del concurso (la fecha se fija al confirmar)', async () => {
    await svc.generarDimSorteoJuradoService(ID, body, 'u1')
    expect(db.dimConcursoCph.update).not.toHaveBeenCalled()
    expect(db.dimMiembroJuradoCph.createMany).toHaveBeenCalledTimes(1)
    const miembros = db.dimMiembroJuradoCph.createMany.mock.calls[0]![0].data as { rol: string; orden: number }[]
    expect(miembros.filter((m) => m.rol === 'titular')).toHaveLength(3)
    expect(miembros.filter((m) => m.rol === 'suplente')).toHaveLength(3)
  })
  it('sin tipo de gestión: 409', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({}, { tipoGestion: null }))
    await expect(svc.generarDimSorteoJuradoService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('con acta confirmada: 409', async () => {
    db.dimSorteoJuradoCph.findFirst.mockResolvedValue({ id: SORTEO })
    await expect(svc.generarDimSorteoJuradoService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('nuevo_cargo sin autorizar: 409 antes de leer nada más', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ motivoOrigen: 'nuevo_cargo', eeCreacion: null }))
    await expect(svc.generarDimSorteoJuradoService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(db.ocupacion.findMany).not.toHaveBeenCalled()
  })
  it('sin candidatos elegibles: 409', async () => {
    db.ocupacion.findMany.mockResolvedValue([])
    await expect(svc.generarDimSorteoJuradoService(ID, body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('confirmar / revertir / cancelar', () => {
  it('confirmar fija sorteoJurado con la fecha del acta y deja el subEstado en b-sorteo jur', async () => {
    db.dimSorteoJuradoCph.findFirst.mockResolvedValue({ id: SORTEO, confirmado: false, fechaSorteo: FECHA })
    db.dimSorteoJuradoCph.update.mockResolvedValue({ id: SORTEO, confirmado: true, miembros: [] })
    await svc.confirmarDimSorteoService(ID, 'u1')
    expect(datosHijo()).toMatchObject({ sorteoJurado: FECHA, subEstado: 'b-sorteo jur' })
  })
  it('confirmar un acta ya confirmada: 409', async () => {
    db.dimSorteoJuradoCph.findFirst.mockResolvedValue({ id: SORTEO, confirmado: true, fechaSorteo: FECHA })
    await expect(svc.confirmarDimSorteoService(ID, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('revertir limpia sorteoJurado y retrocede el subEstado', async () => {
    db.dimSorteoJuradoCph.findFirst.mockResolvedValue({ id: SORTEO, confirmado: true, fechaSorteo: FECHA })
    db.dimSorteoJuradoCph.update.mockResolvedValue({ id: SORTEO, confirmado: false, miembros: [] })
    db.dimConcurso.findUnique.mockResolvedValue(concurso({}, { sorteoJurado: FECHA }))
    await svc.revertirConfirmacionDimSorteoService(ID)
    expect(datosHijo()).toMatchObject({ sorteoJurado: null, subEstado: 'a-caratulado' })
  })
  it('cancelar el borrador limpia sorteoJurado', async () => {
    db.dimSorteoJuradoCph.findFirst.mockResolvedValue({ id: SORTEO, confirmado: false })
    const r = await svc.cancelarDimSorteoService(ID)
    expect(r).toEqual({ ok: true })
    expect(db.dimSorteoJuradoCph.delete).toHaveBeenCalledWith({ where: { id: SORTEO } })
    expect(datosHijo()).toMatchObject({ sorteoJurado: null })
  })
  it('confirmar en nuevo_cargo sin autorizar: 409', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ motivoOrigen: 'nuevo_cargo', eeCreacion: null }))
    await expect(svc.confirmarDimSorteoService(ID, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(db.dimSorteoJuradoCph.update).not.toHaveBeenCalled()
  })
})

describe('reutilizar jurado', () => {
  const origen = (over: Record<string, unknown> = {}) => ({
    id: SORTEO, concursoId: 'otro', confirmado: true, fechaSorteo: new Date(), semilla: 's', ambito: 'hospital',
    criterios: { escalafonId: 'esc1', especialidadConcurso: 'Clinica Medica' }, miembros: [], ...over,
  })
  it('copia el acta como borrador cuando es compatible', async () => {
    db.dimSorteoJuradoCph.findUnique.mockResolvedValueOnce(origen())
    await svc.reutilizarDimJuradoService(ID, SORTEO, 'u1')
    expect(db.dimSorteoJuradoCph.create).toHaveBeenCalledTimes(1)
    expect(db.dimConcursoCph.update).not.toHaveBeenCalled()
  })
  it('escalafón distinto: 409', async () => {
    db.dimSorteoJuradoCph.findUnique.mockResolvedValueOnce(origen({ criterios: { escalafonId: 'otro', especialidadConcurso: 'Clinica Medica' } }))
    await expect(svc.reutilizarDimJuradoService(ID, SORTEO, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('acta de más de 6 meses: 409', async () => {
    db.dimSorteoJuradoCph.findUnique.mockResolvedValueOnce(origen({ fechaSorteo: new Date('2020-01-01') }))
    await expect(svc.reutilizarDimJuradoService(ID, SORTEO, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('reglas del sorteo (puras)', () => {
  const candidatos = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({
    personaId: id, apellidoNombre: id, cuil: String(i), hospitalId: 'h1', hospitalNombre: 'H', puesto: 'p', reparticion: null,
    especialidad: 'x', esMismoHospital: true, cumpleEspecialidad: i % 2 === 0, esConduccion: true, antiguedadAnios: 20, regla: 1 as const,
  }))
  it('la misma semilla da el mismo jurado', () => {
    const sortear = (semilla: string) =>
      reglas.sortearJurado(candidatos, 3, 3, reglas.mulberry32(reglas.hashSemilla(semilla)), reglas.REGLAS_POF).map((m) => m.personaId)
    expect(sortear('semilla-1')).toEqual(sortear('semilla-1'))
    expect(sortear('semilla-1')).toHaveLength(6)
  })
  it('prioriza a quienes cumplen la especialidad', () => {
    const r = reglas.sortearJurado(candidatos, 2, 1, reglas.mulberry32(1), reglas.REGLAS_POF)
    expect(r.every((m) => m.cumpleEspecialidad)).toBe(true)
  })
  it('la cascada se corta en cuanto una regla completa el total', () => {
    const mezcla = [...candidatos, { ...candidatos[0]!, personaId: 'z', regla: 2 as const }]
    const { pool, reglaUsada } = reglas.armarPoolCascada(mezcla, 5, reglas.REGLAS_POF)
    expect(reglaUsada).toBe(1)
    expect(pool).toHaveLength(7)
  })
  it('modalidad: guardia es POU, el resto POF', () => {
    expect(reglas.modalidadDeCargo('Médico de Guardia')).toBe('pou')
    expect(reglas.modalidadDeCargo('Médico de planta')).toBe('pof')
  })
})
