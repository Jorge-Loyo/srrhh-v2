import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// Documentos de inicio de concursos: la ampliación se registra cuando autoriza el director (alta nueva,
// pou_modificar y pou_a_pof con cargo vacante) y SGRASV completa codigoCargo y concursoId.
// Patrón del repo: *.unit.test.ts con vi.mock de ../shared/prisma.js (sin base).
// =============================================================================

const fn = () => vi.fn()
const dimCargos = { findUnique: fn(), findFirst: fn(), findMany: fn(), create: fn(), update: fn() }
const dimActividadHechos = { findFirst: fn(), updateMany: fn() }
const dimConcurso = { findFirst: fn(), findMany: fn(), createManyAndReturn: fn() }
const dimConcursoCph = { createMany: fn() }
const dimGestionConcurso = { upsert: fn(), updateMany: fn() }
const dimCarreras = { findUnique: fn() }
const dimConcursoCeetps = { createMany: fn() }
const dimPouOcupacion = { findFirst: fn() }
const dimTiposCargos = { findFirst: fn() }
const dimEspecialidades = { findFirst: fn() }
const dimGestionables = { findUnique: fn() }
const dimOrganigrama = { findUnique: fn() }
const dimCargosReparticion = { upsert: fn(), findUnique: fn() }
const dimPuestos = { findUnique: fn() }
const codigoRegistro = { findUnique: fn(), findMany: fn() }
const dimSolicitudAlta = { findUnique: fn(), update: fn(), create: fn() }
const dimAutorizacion = { findUnique: fn(), update: fn(), create: fn(), updateMany: fn() }
const role = { findMany: fn() }
const usuario = { findUnique: fn() }
const cargo = { createMany: fn(), findMany: fn(), updateMany: fn(), update: fn() }
const hospital = { findMany: fn() }
const escalafon = { findMany: fn() }
const puestoCargo = { findMany: fn() }
const especialidadPuesto = { findMany: fn() }

const db = {
  dimCargos, dimActividadHechos, dimConcurso, dimConcursoCph, dimGestionConcurso, dimCarreras, dimConcursoCeetps, dimPouOcupacion,
  dimTiposCargos, dimEspecialidades, dimGestionables, dimOrganigrama, dimCargosReparticion, dimPuestos, codigoRegistro, dimSolicitudAlta,
  dimAutorizacion, role, usuario, cargo, hospital, escalafon, puestoCargo, especialidadPuesto,
  $executeRaw: fn(),
  $queryRaw: fn(),
  $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(db)),
}

vi.mock('../shared/prisma.js', () => ({ prisma: db }))
const crearNotificacion = vi.fn(async () => ({ id: 'notif' }))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({
  crearNotificacion: (...a: unknown[]) => crearNotificacion(...(a as [])),
}))
vi.mock('../dominio/notificaciones/crear.js', () => ({
  crearNotificacion: (...a: unknown[]) => crearNotificacion(...(a as [])),
}))
vi.mock('../modules/tareas/tareas.service.js', () => ({
  crearTareaPendiente: vi.fn(async () => ({ id: 'tarea' })),
  mensajeTareaRechazo: vi.fn(() => 'motivo'),
}))
vi.mock('../dominio/tareas/pendientes.js', () => ({
  crearTareaPendiente: vi.fn(async () => ({ id: 'tarea' })),
  mensajeTareaRechazo: vi.fn(() => 'motivo'),
}))

const { aprobarAutorizacionService, rechazarAutorizacionService } = await import('../modules/autorizaciones/autorizaciones.service.js')
const { createSolicitudesAltaBatchService } = await import('../modules/solicitudes-alta/solicitudes-alta.service.js')

const SGRASV = 'sgrasv_5ac494e'
const ORIGEN = 'CPH-G-00010'

function origen(over: Record<string, unknown> = {}) {
  return {
    codigoCargo: ORIGEN, codigoRegistro: '37', tipoCargoid: 7, especialidadId: 70, efector: 'HGA',
    modalidad: 'POU', estado: 'Vigente', subEstado: 'Vacante', cargoIdSistema: null,
    literalPuestoLegacy: 'Profesional guardia medico', especialidadLegacy: null, ...over,
  }
}

function solicitud(observaciones: string, over: Record<string, unknown> = {}) {
  return {
    id: 's1', literalPuesto: 'Kinesiologo de guardia', especialidad: null, codigoRegistroId: 'cr37',
    expediente: 'EX-1', observaciones, cantidad: 1, hospital: { sigla: 'HGA' }, escalafon: { nombre: 'CPH' },
    codigoRegistro: { codigo: '37' }, puestoCargo: {}, ...over,
  }
}

function aut(resolverPorRolSlug = SGRASV) {
  return { id: 'a1', tipo: 'alta_cargo', estado: 'pendiente', referenciaId: 's1', resolverPorRolSlug, solicitadoPorId: 'u9' }
}

function prepararAprobacion(obs: string, cargoOrigen = origen(), sol = solicitud(obs)) {
  dimAutorizacion.findUnique.mockResolvedValue(aut())
  dimSolicitudAlta.findUnique.mockResolvedValue(sol)
  dimCargos.findUnique.mockResolvedValue(cargoOrigen)
}

beforeEach(() => {
  vi.clearAllMocks()
  dimAutorizacion.update.mockResolvedValue({})
  dimAutorizacion.create.mockResolvedValue({ id: 'a-sgrasv' })
  dimAutorizacion.updateMany.mockResolvedValue({ count: 0 })
  dimSolicitudAlta.update.mockResolvedValue({})
  dimCargos.findUnique.mockResolvedValue(null)
  dimCargos.findFirst.mockResolvedValue(null)
  dimCargos.findMany.mockResolvedValue([{ cargoIdSistema: null, codigoCargo: 'CPH-G-00042', tipoCargoid: 7, especialidadId: 70 }])
  dimCargosReparticion.upsert.mockResolvedValue({})
  dimCargosReparticion.findUnique.mockResolvedValue(null)
  dimPuestos.findUnique.mockResolvedValue(null)
  dimOrganigrama.findUnique.mockResolvedValue({ sigla: 'HGA', codigoReparticion: 'REP-9' })
  dimCargos.create.mockResolvedValue({})
  dimCargos.update.mockResolvedValue({})
  dimActividadHechos.findFirst.mockResolvedValue(null)
  dimActividadHechos.updateMany.mockResolvedValue({ count: 1 })
  dimConcurso.findFirst.mockResolvedValue(null)
  dimConcurso.findMany.mockResolvedValue([])
  dimConcurso.createManyAndReturn.mockResolvedValue([{ id: 'conc1' }])
  dimConcursoCph.createMany.mockResolvedValue({ count: 1 })
  dimGestionConcurso.upsert.mockResolvedValue({ id: 'g1' })
  dimGestionConcurso.updateMany.mockResolvedValue({ count: 1 })
  dimCarreras.findUnique.mockResolvedValue({ codigoRegistro: '37' })
  dimPouOcupacion.findFirst.mockResolvedValue({ id: 'pou1' })
  dimTiposCargos.findFirst.mockResolvedValue({ id: 8 })
  dimEspecialidades.findFirst.mockResolvedValue(null)
  dimGestionables.findUnique.mockResolvedValue({ tipoConcurso: 'CPH' })
  codigoRegistro.findUnique.mockResolvedValue({ codigo: '37' })
  db.$executeRaw.mockResolvedValue(1)
  db.$queryRaw.mockResolvedValue([{ max_seq: 41 }])
  role.findMany.mockResolvedValue([{ slug: SGRASV }])
  usuario.findUnique.mockResolvedValue({ role: { slug: 'operador' } })
})

function noTocoLegacy() {
  expect(cargo.createMany).not.toHaveBeenCalled()
  expect(cargo.updateMany).not.toHaveBeenCalled()
  expect(cargo.findMany).not.toHaveBeenCalled()
}

function altaSol(over: Record<string, unknown> = {}, obs = 'Ejecución POF') {
  return solicitud(obs, { literalPuesto: 'Kinesiologo', cantidad: 2, escalafonId: 'e1', puestoCargo: { nombre: 'Kinesiologo' }, ...over })
}
function prepararDirector(sol: ReturnType<typeof solicitud>, cargoOrigen: unknown = origen()) {
  dimAutorizacion.findUnique.mockResolvedValue(aut('director'))
  dimSolicitudAlta.findUnique.mockResolvedValue(sol)
  dimCargos.findUnique.mockResolvedValue(cargoOrigen)
}
describe('director autoriza: registra la ampliación', () => {
  it('alta nueva: una gestión con el expediente, el efector y el director', async () => {
    prepararDirector(altaSol())
    await aprobarAutorizacionService('a1', 'u7', 'director')
    expect(dimGestionConcurso.upsert).toHaveBeenCalledTimes(1)
    expect(dimGestionConcurso.upsert).toHaveBeenCalledWith({
      where: { solicitudAltaId: 's1' },
      update: {},
      create: {
        tipo: 'ampliacion', usuarioId: 'u7', efector: 'HGA', codigoRegistro: '37', puesto: 'Kinesiologo',
        especialidad: null, documentoOrigen: 'EX-1', cantidad: 2, solicitudAltaId: 's1',
      },
    })
  })
  it('pou_a_pof con cargo vacante: una gestión', async () => {
    prepararDirector(solicitud(`pou_a_pof:${ORIGEN}`))
    await aprobarAutorizacionService('a1', 'u7', 'director')
    expect(dimGestionConcurso.upsert).toHaveBeenCalledTimes(1)
  })
  it('pou_a_pof con cargo ocupado: ninguna (la persona pasa al cargo nuevo sin concurso)', async () => {
    prepararDirector(solicitud(`pou_a_pof:${ORIGEN}`), origen({ subEstado: 'Ocupado' }))
    dimActividadHechos.findFirst.mockResolvedValue({ id: 1 })
    await aprobarAutorizacionService('a1', 'u7', 'director')
    expect(dimGestionConcurso.upsert).not.toHaveBeenCalled()
    expect(dimAutorizacion.create).toHaveBeenCalledTimes(1)
  })
  it('pou_modificar con cargo vacante: una gestión', async () => {
    prepararDirector(solicitud(`pou_modificar:${ORIGEN}`))
    await aprobarAutorizacionService('a1', 'u7', 'director')
    expect(dimGestionConcurso.upsert).toHaveBeenCalledTimes(1)
  })
  it('pou_modificar con ocupante: 409 y ninguna gestión', async () => {
    prepararDirector(solicitud(`pou_modificar:${ORIGEN}`), origen({ subEstado: 'Ocupado' }))
    await expect(aprobarAutorizacionService('a1', 'u7', 'director')).rejects.toMatchObject({ statusCode: 409 })
    expect(dimGestionConcurso.upsert).not.toHaveBeenCalled()
  })
  it.each([
    ['pou_eliminar', `pou_eliminar:${ORIGEN}`],
    ['editar_estructura', `nodo:HGA|REP-9|Hospital > Servicio|origen:${ORIGEN}`],
  ])('%s: ninguna gestión', async (_op, obs) => {
    prepararDirector(solicitud(obs))
    await aprobarAutorizacionService('a1', 'u7', 'director')
    expect(dimGestionConcurso.upsert).not.toHaveBeenCalled()
  })
})
describe('SGRASV resuelve: completa codigoCargo y concursoId', () => {
  it('alta nueva: primer código creado y su primer concurso', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut())
    dimSolicitudAlta.findUnique.mockResolvedValue(altaSol())
    db.$queryRaw.mockResolvedValueOnce([{ max_seq: 41 }]).mockResolvedValueOnce([{ max_seq: 42 }])
    dimConcurso.createManyAndReturn.mockResolvedValueOnce([{ id: 'conc1' }, { id: 'conc2' }])
    dimConcurso.findFirst.mockResolvedValue({ id: 'conc1' })
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimConcurso.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { codigoCargo: 'CPH-P-00042' } }))
    expect(dimGestionConcurso.updateMany).toHaveBeenCalledWith({
      where: { solicitudAltaId: 's1' },
      data: { codigoCargo: 'CPH-P-00042', concursoId: 'conc1' },
    })
    expect(dimGestionConcurso.upsert).not.toHaveBeenCalled()
  })
  it('D2 (pou_modificar): completa con el cargo nuevo', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut())
    dimSolicitudAlta.findUnique.mockResolvedValue(solicitud(`pou_modificar:${ORIGEN}`))
    dimCargos.findUnique.mockResolvedValue(origen())
    dimConcurso.findFirst.mockResolvedValue({ id: 'conc9' })
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimGestionConcurso.updateMany).toHaveBeenCalledWith({
      where: { solicitudAltaId: 's1' },
      data: { codigoCargo: 'CPH-G-00042', concursoId: 'conc9' },
    })
    expect(dimGestionConcurso.upsert).not.toHaveBeenCalled()
  })
})
