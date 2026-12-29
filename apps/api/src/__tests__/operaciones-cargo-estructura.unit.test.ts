import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// D2: Editar Estructura (repartición del cargo en dim_cargos_reparticion).
// Aprobar escribe/pisa la fila del cargo original y no crea cargo ni cambia estado. Rechazar no escribe.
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
const { reparticionDeCargo } = await import('../dominio/solicitudes/operaciones-cargo.js')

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

const NODO = 'nodo:HGA|REP-9|Hospital > Servicio'
const CONDUCCION = 'CPH-J-POF-000010'
function condOrigen(over: Record<string, unknown> = {}) {
  return origen({ codigoCargo: CONDUCCION, modalidad: 'POF', ...over })
}
function marca(codigo = CONDUCCION) {
  return `${NODO}|origen:${codigo}`
}
describe('Editar Estructura: aprobar (SGRASV)', () => {
  it('escribe la fila del cargo original y no crea cargo ni cambia estado', async () => {
    prepararAprobacion(marca(), condOrigen())
    const r = await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargosReparticion.upsert).toHaveBeenCalledTimes(1)
    expect(dimCargosReparticion.upsert.mock.calls[0]![0]).toMatchObject({
      where: { codigoCargo: CONDUCCION },
      create: { codigoCargo: CONDUCCION, codigoReparticion: 'REP-9', asignadoPorId: 'u1' },
      update: { codigoReparticion: 'REP-9', asignadoPorId: 'u1' },
    })
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimActividadHechos.updateMany).not.toHaveBeenCalled()
    expect(dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'aprobada', cargosCreadosCodigos: [] } })
    expect(r).toMatchObject({ operacion: { operacion: 'editar_estructura', origenCodigo: CONDUCCION, codigosCreados: [] } })
    noTocoLegacy()
  })
  it('un cargo CR 25 sin prefijo de conducción también es de conducción', async () => {
    prepararAprobacion(marca('AS-000001'), condOrigen({ codigoCargo: 'AS-000001', codigoRegistro: '25' }))
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargosReparticion.upsert).toHaveBeenCalledTimes(1)
  })
  it('el director aprueba: solo encadena SGRASV, no escribe la repartición', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut('director'))
    dimSolicitudAlta.findUnique.mockResolvedValue(solicitud(marca()))
    await aprobarAutorizacionService('a1', 'u1', 'director')
    expect(dimAutorizacion.create.mock.calls[0]![0].data).toMatchObject({ resolverPorRolSlug: SGRASV })
    expect(dimCargosReparticion.upsert).not.toHaveBeenCalled()
  })
})
describe('Editar Estructura: 409 sin escritura', () => {
  const sinEscritura = () => {
    expect(dimCargosReparticion.upsert).not.toHaveBeenCalled()
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).not.toHaveBeenCalled()
    noTocoLegacy()
  }
  it('si el cargo no es de conducción', async () => {
    prepararAprobacion(marca('CPH-P-000020'), condOrigen({ codigoCargo: 'CPH-P-000020' }))
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })
  it('si el nodo no existe en el organigrama', async () => {
    prepararAprobacion(marca(), condOrigen())
    dimOrganigrama.findUnique.mockResolvedValue(null)
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })
  it('si el nodo es de otro efector', async () => {
    prepararAprobacion(marca(), condOrigen())
    dimOrganigrama.findUnique.mockResolvedValue({ sigla: 'HZ' })
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })
  it('si el cargo no está Vigente', async () => {
    prepararAprobacion(marca(), condOrigen({ estado: 'No vigente' }))
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })
})
describe('Editar Estructura: rechazar', () => {
  it('no escribe la repartición y la solicitud queda rechazada', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut())
    dimSolicitudAlta.findUnique.mockResolvedValue({ observaciones: marca() })
    await rechazarAutorizacionService('a1', 'u1', SGRASV, 'No corresponde')
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'rechazada', observaciones: 'No corresponde' } })
    expect(dimCargosReparticion.upsert).not.toHaveBeenCalled()
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimCargos.create).not.toHaveBeenCalled()
  })
})
describe('reparticionDeCargo: orden de reglas.md §5', () => {
  it('1) con ocupante manda la repartición de su puesto', async () => {
    dimActividadHechos.findFirst.mockResolvedValueOnce({ idSialRol: 'ROL1' })
    dimPuestos.findUnique.mockResolvedValue({ codRep: 'REP-PUESTO' })
    dimCargosReparticion.findUnique.mockResolvedValue({ codigoReparticion: 'REP-ASIG' })
    expect(await reparticionDeCargo(db as never, CONDUCCION)).toBe('REP-PUESTO')
    expect(dimPuestos.findUnique).toHaveBeenCalledWith({ where: { idSialRol: 'ROL1' }, select: { codRep: true } })
  })
  it('2) vacante: la asignada en dim_cargos_reparticion', async () => {
    dimCargosReparticion.findUnique.mockResolvedValue({ codigoReparticion: 'REP-ASIG' })
    expect(await reparticionDeCargo(db as never, CONDUCCION)).toBe('REP-ASIG')
  })
  it('3) sin asignada: la del último puesto que tuvo', async () => {
    dimActividadHechos.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ idSialRol: 'ROL0' })
    dimPuestos.findUnique.mockResolvedValue({ codRep: 'REP-ANTERIOR' })
    expect(await reparticionDeCargo(db as never, CONDUCCION)).toBe('REP-ANTERIOR')
  })
  it('4) sin ocupante ni asignación: null', async () => {
    expect(await reparticionDeCargo(db as never, CONDUCCION)).toBeNull()
  })
})
