import { describe, it, expect, vi, beforeEach } from 'vitest'
// Etapa 3 dim: inscriptos, examen, presentados y orden de mérito. El mock expone SOLO modelos dim (los legacy lanzan).
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { findUnique: fn(), update: fn() },
  dimInscriptoCph: { findMany: fn(), findUnique: fn(), create: fn(), update: fn(), delete: fn(), count: fn(), createMany: fn() },
  dimOrdenMeritoCph: { deleteMany: fn(), create: fn() },
  dimOrdenMeritoIntegranteCph: { count: fn() },
  persona: { findUnique: fn() },
  $transaction: fn(),
}
const LEGACY = ['concurso', 'concursoCph', 'inscriptoConcurso', 'ordenMerito', 'ordenMeritoIntegrante']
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
const svc = await import('../modules/dim-concursos-cph/dim-inscriptos-cph.service.js')
const ID = '11111111-1111-4111-8111-111111111111'
const cphBase = {
  suspendido: false, pendienteAutorizacion: false, fechaAutorizacion: new Date('2026-01-10'), sorteoJurado: new Date('2026-01-12'),
  disposicion: 'DI-1', inscripcionCerrada: false, presentadosConfirmados: false, ordenMeritoConfirmado: false, saltoOmAt: null,
  fechaInscDesde: null, fechaInscHasta: null, fechaExamen: null, fechaOrdenMerito: null,
  especialidadSolicitada: 'Clinica Medica', puestoSolicitado: 'Medico',
}
function padre(cph: Record<string, unknown> = {}, over: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'alta_por_baja', eeCreacion: null, eeBaja: 'EX-BAJA', eeConcurso: 'EX-1',
    especialidad: null, cph: { ...cphBase, ...cph }, ...over,
  }
}
function setup(cph: Record<string, unknown> = {}, over: Record<string, unknown> = {}) {
  const p = padre(cph, over)
  db.dimConcurso.findUnique.mockResolvedValue(p)
  db.dimConcursoCph.findUnique.mockResolvedValue(p.cph)
}
const msg = (re: RegExp) => expect.objectContaining({ statusCode: 409, message: expect.stringMatching(re) })
beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...data }))
  db.dimInscriptoCph.count.mockResolvedValue(3)
})

describe('bloqueo y estado', () => {
  it('nuevo cargo sin autorizar: 409 en cualquier acción', async () => {
    setup({}, { motivoOrigen: 'nuevo_cargo', eeCreacion: null })
    await expect(svc.cerrarInscripcionDimCphService(ID, {})).rejects.toMatchObject({ statusCode: 409 })
    await expect(svc.createDimInscriptoCphService(ID, { apellido: 'A', nombre: 'B' })).rejects.toMatchObject({ statusCode: 409 })
  })
  it('concurso finalizado: 409', async () => {
    setup({}, { estado: 'finalizado' })
    await expect(svc.reabrirInscripcionDimCphService(ID)).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('inscriptos', () => {
  it('alta: normaliza el cuil y recalcula qInscriptos', async () => {
    setup()
    db.persona.findUnique.mockResolvedValue(null)
    db.dimInscriptoCph.create.mockResolvedValue({ id: 'i1' })
    await svc.createDimInscriptoCphService(ID, { apellido: 'Perez', nombre: 'Ana', cuil: '27-11111111-2' })
    expect(db.dimInscriptoCph.create.mock.calls[0][0].data.cuil).toBe('27111111112')
    expect(db.dimConcursoCph.update.mock.calls[0][0].data).toMatchObject({ qInscriptos: 3 })
  })
  it('baja: inexistente → 404; existente recalcula qInscriptos', async () => {
    setup()
    db.dimInscriptoCph.findUnique.mockResolvedValue(null)
    await expect(svc.deleteDimInscriptoCphService(ID, 'x')).rejects.toMatchObject({ statusCode: 404 })
    db.dimInscriptoCph.findUnique.mockResolvedValue({ id: 'i1', concursoId: ID })
    await svc.deleteDimInscriptoCphService(ID, 'i1')
    expect(db.dimInscriptoCph.delete).toHaveBeenCalled()
    expect(db.dimConcursoCph.update.mock.calls[0][0].data).toMatchObject({ qInscriptos: 3 })
  })
  it('edición acepta sexo, fechaNacimiento, email y normaliza cuil', async () => {
    setup()
    db.dimInscriptoCph.findUnique.mockResolvedValue({ id: 'i1', concursoId: ID })
    db.dimInscriptoCph.update.mockResolvedValue({})
    await svc.updateDimInscriptoCphService(ID, 'i1', { sexo: 'F', fechaNacimiento: '1990-05-01', email: 'a@b.c', cuil: '27.11111111.2' })
    const data = db.dimInscriptoCph.update.mock.calls[0][0].data
    expect(data).toMatchObject({ sexo: 'F', email: 'a@b.c', cuil: '27111111112' })
    expect(data.fechaNacimiento).toBeInstanceOf(Date)
  })
})

describe('inscripción y examen', () => {
  it('cerrar sin fechas → 409', async () => {
    setup()
    await expect(svc.cerrarInscripcionDimCphService(ID, {})).rejects.toEqual(msg(/fechas de inscripción/))
  })
  it('cerrar con examen publicado o ya cerrada → 409', async () => {
    setup({ fechaInscDesde: new Date(), fechaInscHasta: new Date(), fechaExamen: new Date() })
    await expect(svc.cerrarInscripcionDimCphService(ID, {})).rejects.toEqual(msg(/examen ya fue publicado/))
    setup({ fechaInscDesde: new Date(), fechaInscHasta: new Date(), inscripcionCerrada: true })
    await expect(svc.cerrarInscripcionDimCphService(ID, {})).rejects.toEqual(msg(/ya fueron publicadas/))
  })
  it('cerrar con fechas: fija fechaCierreInscripcion y deja d-examen publicado pendiente', async () => {
    setup()
    const r = await svc.cerrarInscripcionDimCphService(ID, { fechaInscDesde: '2026-02-01', fechaInscHasta: '2026-02-10' })
    expect(r).toMatchObject({ inscripcionCerrada: true })
    expect((r as any).fechaCierreInscripcion).toBeInstanceOf(Date)
    expect((r as any).subEstado).toMatch(/^c2-|^d-/)
  })
  it('reabrir: solo cerrada y sin examen publicado', async () => {
    setup()
    await expect(svc.reabrirInscripcionDimCphService(ID)).rejects.toEqual(msg(/no están cerradas/))
    setup({ inscripcionCerrada: true, fechaExamen: new Date() })
    await expect(svc.reabrirInscripcionDimCphService(ID)).rejects.toEqual(msg(/examen ya fue publicado/))
    setup({ inscripcionCerrada: true })
    expect(await svc.reabrirInscripcionDimCphService(ID)).toMatchObject({ inscripcionCerrada: false, fechaCierreInscripcion: null })
  })
  it('publicar sin cierre, sin fecha o ya publicado → 409', async () => {
    setup()
    await expect(svc.publicarExamenDimCphService(ID, '2026-03-01')).rejects.toEqual(msg(/Publicá primero/))
    setup({ inscripcionCerrada: true })
    await expect(svc.publicarExamenDimCphService(ID)).rejects.toEqual(msg(/fecha de examen/))
    setup({ inscripcionCerrada: true, fechaExamen: new Date() })
    await expect(svc.publicarExamenDimCphService(ID, '2026-03-01')).rejects.toEqual(msg(/ya fue publicado/))
  })
  it('publicar camino feliz: subEstado d-examen publicado', async () => {
    setup({ inscripcionCerrada: true, fechaInscDesde: new Date(), fechaInscHasta: new Date() })
    const r = await svc.publicarExamenDimCphService(ID, '2026-03-01')
    expect((r as any).fechaExamen).toBeInstanceOf(Date)
    expect((r as any).subEstado).toBe('d-examen publicado')
  })
  it('despublicar: sin examen o con presentados confirmados → 409; feliz limpia la fecha', async () => {
    setup()
    await expect(svc.despublicarExamenDimCphService(ID)).rejects.toEqual(msg(/no está publicado/))
    setup({ fechaExamen: new Date(), presentadosConfirmados: true })
    await expect(svc.despublicarExamenDimCphService(ID)).rejects.toEqual(msg(/confirmación de presentados/))
    setup({ fechaExamen: new Date(), inscripcionCerrada: true })
    expect(await svc.despublicarExamenDimCphService(ID)).toMatchObject({ fechaExamen: null })
  })
})

describe('presentados', () => {
  it('confirmar sin examen o ya confirmados → 409', async () => {
    setup()
    await expect(svc.confirmarPresentadosDimCphService(ID)).rejects.toEqual(msg(/fecha de examen/))
    setup({ fechaExamen: new Date(), presentadosConfirmados: true })
    await expect(svc.confirmarPresentadosDimCphService(ID)).rejects.toEqual(msg(/ya fueron confirmados/))
  })
  it('confirmar y revertir (bloqueado con OM confirmado)', async () => {
    setup({ fechaExamen: new Date() })
    expect(await svc.confirmarPresentadosDimCphService(ID)).toMatchObject({ presentadosConfirmados: true })
    setup()
    await expect(svc.revertirPresentadosDimCphService(ID)).rejects.toEqual(msg(/no están confirmados/))
    setup({ presentadosConfirmados: true, ordenMeritoConfirmado: true })
    await expect(svc.revertirPresentadosDimCphService(ID)).rejects.toEqual(msg(/orden de mérito/))
    setup({ presentadosConfirmados: true })
    expect(await svc.revertirPresentadosDimCphService(ID)).toMatchObject({ presentadosConfirmados: false })
  })
})

describe('orden de mérito', () => {
  const pres = (over: Record<string, unknown> = {}) => ({
    id: 'p', apellido: 'Perez', nombre: 'Ana', cuil: '27111111112', personaId: null, especialidad: 'CM', presentoExamen: true, ordenMerito: 1, ...over,
  })
  it('sin presentados confirmados / ya confirmado → 409', async () => {
    setup()
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/Confirmá primero los presentados/))
    setup({ presentadosConfirmados: true, ordenMeritoConfirmado: true })
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/ya fue confirmado/))
  })
  it('sin presentados, posiciones faltantes o repetidas → 409', async () => {
    setup({ presentadosConfirmados: true })
    db.dimInscriptoCph.findMany.mockResolvedValue([])
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/No hay inscriptos presentados/))
    db.dimInscriptoCph.findMany.mockResolvedValue([pres(), pres({ id: 'q', ordenMerito: null, cuil: '20222222223' })])
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/Faltan asignar 1/))
    db.dimInscriptoCph.findMany.mockResolvedValue([pres(), pres({ id: 'q', cuil: '20222222223' })])
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/repetidas/))
  })
  it('P6: presentado sin CUIL de 11 dígitos → 409 con su nombre', async () => {
    setup({ presentadosConfirmados: true })
    db.dimInscriptoCph.findMany.mockResolvedValue([pres(), pres({ id: 'q', apellido: 'Gomez', nombre: 'Luis', cuil: '123', ordenMerito: 2 })])
    await expect(svc.confirmarOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/Gomez, Luis/))
    expect(db.dimOrdenMeritoCph.create).not.toHaveBeenCalled()
  })
  it('camino feliz: crea OM vigente 6 meses con integrantes y subEstado e-orden de merito', async () => {
    setup({ presentadosConfirmados: true, inscripcionCerrada: true, fechaExamen: new Date(), fechaInscDesde: new Date(), fechaInscHasta: new Date() })
    db.dimInscriptoCph.findMany.mockResolvedValue([pres(), pres({ id: 'q', apellido: 'Gomez', nombre: 'Luis', cuil: '20-22222222-3', ordenMerito: 2 })])
    const r = await svc.confirmarOrdenMeritoDimCphService(ID)
    expect(db.dimOrdenMeritoCph.deleteMany).toHaveBeenCalledWith({ where: { concursoId: ID } })
    const data = db.dimOrdenMeritoCph.create.mock.calls[0][0].data
    expect(data).toMatchObject({ concursoId: ID, especialidad: 'Clinica Medica', puesto: 'Medico', expediente: 'EX-1', estado: 'vigente' })
    expect(data.fechaVencimiento.getTime()).toBeGreaterThan(data.fechaPublicacion.getTime() + 150 * 24 * 3600 * 1000)
    expect(data.integrantes.create).toEqual([
      expect.objectContaining({ cuil: '27111111112', apellidoNombre: 'Perez, Ana', posicion: 1 }),
      expect.objectContaining({ cuil: '20222222223', apellidoNombre: 'Gomez, Luis', posicion: 2 }),
    ])
    expect((r as any).subEstado).toBe('e-orden de merito')
  })
  it('especialidad: sin solicitada ni del concurso → SIN ESPECIALIDAD', async () => {
    setup({ presentadosConfirmados: true, especialidadSolicitada: null })
    db.dimInscriptoCph.findMany.mockResolvedValue([pres()])
    await svc.confirmarOrdenMeritoDimCphService(ID)
    expect(db.dimOrdenMeritoCph.create.mock.calls[0][0].data.especialidad).toBe('SIN ESPECIALIDAD')
  })
  it('revertir: no confirmado o con integrantes designados → 409; feliz borra el OM', async () => {
    setup()
    await expect(svc.revertirOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/no está confirmado/))
    setup({ ordenMeritoConfirmado: true })
    db.dimOrdenMeritoIntegranteCph.count.mockResolvedValue(1)
    await expect(svc.revertirOrdenMeritoDimCphService(ID)).rejects.toEqual(msg(/designados en otros concursos/))
    expect(db.dimOrdenMeritoCph.deleteMany).not.toHaveBeenCalled()
    db.dimOrdenMeritoIntegranteCph.count.mockResolvedValue(0)
    const r = await svc.revertirOrdenMeritoDimCphService(ID)
    expect(db.dimOrdenMeritoCph.deleteMany).toHaveBeenCalledWith({ where: { concursoId: ID } })
    expect(r).toMatchObject({ ordenMeritoConfirmado: false, fechaOrdenMerito: null })
  })
})
