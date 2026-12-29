import { describe, it, expect, vi, beforeEach } from 'vitest'

// Salto por orden de mérito sobre dim_*: concursoCph / concurso (legacy) lanzan error.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), update: fn() },
  dimConcursoCph: { update: fn(), findMany: fn(), findUnique: fn() },
  dimOrdenMeritoCph: { findMany: fn() },
  dimOrdenMeritoIntegranteCph: { findUnique: fn(), findFirst: fn(), findMany: fn(), updateMany: fn() },
  cargo: { findFirst: fn(), findMany: fn() },
  codigoRegistro: { findMany: fn() },
  persona: { findUnique: fn() },
  dimAutorizacion: { findFirst: fn() },
  $queryRaw: fn(),
  $transaction: fn(),
}
const LEGACY = ['concurso', 'concursoCph', 'ordenMeritoIntegrante']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({}))
const crearNotificacion = vi.hoisted(() => vi.fn())
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))
vi.mock('../dominio/concursos/etapa1.service.js', () => ({
  cargoDeSuspendidoANoVigenteTx: vi.fn(), rechazarCamposDeEtapa1: vi.fn(), CAMPOS_ETAPA1_CPH: [],
}))

const svc = await import('../modules/dim-concursos-cph/dim-omSalto.service.js')
const eleg = await import('../modules/dim-concursos-cph/dim-omElegibilidad.js')

const ID = '11111111-1111-4111-8111-111111111111'
const ORIGEN = '33333333-3333-4333-8333-333333333333'
const INTEG = '44444444-4444-4444-8444-444444444444'
const manana = new Date(Date.now() + 90 * 24 * 3600 * 1000)

function destino(over: Record<string, unknown> = {}, cph: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'nuevo_cargo', eeCreacion: 'EX-AUT', eeBaja: null, eeConcurso: 'EX-1',
    efector: 'HGAIP', codigoCargo: 'MED-00100', codigoRegistro: '85', especialidad: null,
    cph: {
      suspendido: false, pendienteAutorizacion: false, subEstado: 'b-sorteo jur', saltoOmAt: null, resolucionDesignacion: null,
      tipoGestion: 'descentralizado', especialidadSolicitada: 'Clinica Medica', puestoSolicitado: 'Medico', codigoRegistroSolicitado: null,
      ...cph,
    },
    ...over,
  }
}
const OM = {
  id: 'om1', concursoId: ORIGEN, especialidad: 'Clínica Médica', puesto: 'Medico', expediente: 'EX-OM', estado: 'vigente',
  fechaPublicacion: new Date(), fechaVencimiento: manana, fechaProrroga: null,
  integrantes: [{ id: INTEG, posicion: 1, apellidoNombre: 'Perez, Ana', cuil: '27111111112', designado: false, anulado: false, concursoDesignadoId: null, personaId: null }],
}
const integranteCompleto = (over: Record<string, unknown> = {}) => ({
  ...OM.integrantes[0], ordenMerito: { ...OM, concurso: { concursoId: ORIGEN, tipoGestion: 'descentralizado', codigoRegistroSolicitado: null, concurso: { codigoCargo: 'MED-00200', codigoRegistro: '85', efector: 'HGAIP' } } }, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.$queryRaw.mockResolvedValue([{ id: 'x' }])
  db.dimConcurso.findUnique.mockImplementation(async (a: { select?: unknown }) => (a.select ? { motivoOrigen: 'nuevo_cargo', eeCreacion: 'EX-AUT' } : null))
  db.dimConcursoCph.update.mockImplementation(async ({ data }: { data: unknown }) => data)
  db.cargo.findFirst.mockResolvedValue({ literalPuesto: 'Medico', especialidadLegacy: null, especialidadPuesto: null })
  db.cargo.findMany.mockResolvedValue([{ codigo: 'MED-00100', escalafonId: 'esc1' }, { codigo: 'MED-00200', escalafonId: 'esc1' }])
  db.codigoRegistro.findMany.mockResolvedValue([])
  db.dimOrdenMeritoCph.findMany.mockResolvedValue([OM])
  db.dimConcursoCph.findMany.mockResolvedValue([
    { concursoId: ORIGEN, tipoGestion: 'descentralizado', codigoRegistroSolicitado: null, concurso: { codigoCargo: 'MED-00200', codigoRegistro: '85', efector: 'HGAIP' } },
  ])
  db.dimOrdenMeritoIntegranteCph.findMany.mockResolvedValue([])
  db.dimOrdenMeritoIntegranteCph.findFirst.mockResolvedValue(null)
  db.dimOrdenMeritoIntegranteCph.updateMany.mockResolvedValue({ count: 1 })
  db.persona.findUnique.mockResolvedValue({ id: 'per1' })
})

// findUnique del padre: con `select` (assert de etapa 2) y con `include` (destino completo).
function conDestino(d: ReturnType<typeof destino>) {
  db.dimConcurso.findUnique.mockImplementation(async (a: { select?: unknown }) =>
    a.select ? { motivoOrigen: d.motivoOrigen, eeCreacion: d.eeCreacion } : d)
}

describe('puedeOfrecerOm (reglas puras)', () => {
  const base = { motivoOrigen: 'nuevo_cargo', eeCreacion: 'EX', estado: 'activo', suspendido: false, subEstado: 'a-autzn', saltoOmAt: null, resolucionDesignacion: null, tipoGestion: 'centralizado', especialidad: 'X' }
  it('ok para nuevo_cargo autorizado en etapa 2 con tipo de gestión', () => expect(eleg.puedeOfrecerOm(base).ok).toBe(true))
  it.each([
    [{ motivoOrigen: 'alta_por_baja' }, 'solo_nuevo_cargo'],
    [{ tipoGestion: null }, 'sin_tipo_gestion'],
    [{ estado: 'finalizado' }, 'concurso_finalizado'],
    [{ suspendido: true }, 'concurso_suspendido'],
    [{ saltoOmAt: new Date() }, 'ya_resuelto'],
    [{ subEstado: 'd-examen publicado' }, 'etapa_avanzada'],
    [{ especialidad: null }, 'sin_especialidad'],
  ])('%j => %s', (cambio, motivo) => {
    expect(eleg.puedeOfrecerOm({ ...base, ...cambio })).toEqual({ ok: false, motivo })
  })
})

describe('listDimOmDisponiblesService', () => {
  it('ofrece los integrantes libres de una OM vigente compatible', async () => {
    conDestino(destino())
    const r = await svc.listDimOmDisponiblesService(ID)
    expect(r.habilitado).toBe(true)
    expect(r.ordenes).toHaveLength(1)
    expect(r.ordenes[0]!.integrantes.map((i) => i.id)).toEqual([INTEG])
  })
  it('un concurso que no es nuevo_cargo no está habilitado', async () => {
    conDestino(destino({ motivoOrigen: 'alta_por_baja' }))
    const r = await svc.listDimOmDisponiblesService(ID)
    expect(r).toMatchObject({ habilitado: false, motivoNoHabilitado: 'solo_nuevo_cargo' })
  })
  it('descarta a quien ya fue designado en otro concurso', async () => {
    conDestino(destino())
    db.dimOrdenMeritoIntegranteCph.findMany.mockResolvedValue([{ cuil: '27111111112' }])
    const r = await svc.listDimOmDisponiblesService(ID)
    expect(r.ordenes).toHaveLength(0)
  })
  it('nuevo_cargo sin autorizar: 409', async () => {
    conDestino(destino({ eeCreacion: null }))
    await expect(svc.listDimOmDisponiblesService(ID)).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('designarDimDesdeOmService', () => {
  it('setea el salto, designa al integrante y deja el subEstado en f-ifacs', async () => {
    conDestino(destino())
    db.dimOrdenMeritoIntegranteCph.findUnique.mockResolvedValue(integranteCompleto())
    await svc.designarDimDesdeOmService(ID, INTEG, undefined, 'u1')
    expect(db.dimOrdenMeritoIntegranteCph.updateMany).toHaveBeenCalledWith({
      where: { id: INTEG, designado: false, anulado: false },
      data: { designado: true, concursoDesignadoId: ID },
    })
    const data = db.dimConcursoCph.update.mock.calls[0]![0].data
    expect(data).toMatchObject({ saltoOmIntegranteId: INTEG, personaDesignadaId: 'per1', subEstado: 'f-ifacs' })
    expect(data.saltoOmAt).toBeInstanceOf(Date)
    expect(crearNotificacion).toHaveBeenCalledTimes(1)
  })
  it('persona ya designada en otro concurso: 409', async () => {
    conDestino(destino())
    db.dimOrdenMeritoIntegranteCph.findUnique.mockResolvedValue(integranteCompleto())
    db.dimOrdenMeritoIntegranteCph.updateMany.mockResolvedValue({ count: 0 })
    await expect(svc.designarDimDesdeOmService(ID, INTEG, undefined, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('integrante anulado: 409', async () => {
    conDestino(destino())
    db.dimOrdenMeritoIntegranteCph.findUnique.mockResolvedValue(integranteCompleto({ anulado: true }))
    await expect(svc.designarDimDesdeOmService(ID, INTEG, undefined, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('especialidad distinta: 409', async () => {
    conDestino(destino())
    const i = integranteCompleto()
    i.ordenMerito.especialidad = 'Pediatria'
    db.dimOrdenMeritoIntegranteCph.findUnique.mockResolvedValue(i)
    await expect(svc.designarDimDesdeOmService(ID, INTEG, undefined, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('sin tipo de gestión: 409', async () => {
    conDestino(destino({}, { tipoGestion: null }))
    await expect(svc.designarDimDesdeOmService(ID, INTEG, undefined, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
})
