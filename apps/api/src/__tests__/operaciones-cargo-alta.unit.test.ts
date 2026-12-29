import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// D2: alta nueva (Ejecución POF y Estructura sin origen) sobre dim_cargos, en cadena director -> SGRASV.
// Aprobar crea N cargos en dim_cargos y ninguno en `cargos`; el director solo encadena SGRASV; rechazar no crea nada.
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

function altaSol(over: Record<string, unknown> = {}, obs = 'Ejecución POF') {
  return solicitud(obs, { literalPuesto: 'Kinesiologo', cantidad: 2, escalafonId: 'e1', puestoCargo: { nombre: 'Kinesiologo' }, ...over })
}
function prepararAlta(sol = altaSol(), rol = SGRASV) {
  dimAutorizacion.findUnique.mockResolvedValue(aut(rol))
  dimSolicitudAlta.findUnique.mockResolvedValue(sol)
  db.$queryRaw.mockResolvedValueOnce([{ max_seq: 41 }]).mockResolvedValueOnce([{ max_seq: 42 }])
}
describe('alta nueva: aprobar', () => {
  it('SGRASV crea N cargos en dim_cargos, ninguno en cargos, y los guarda en cargosCreadosCodigos', async () => {
    prepararAlta()
    dimConcurso.createManyAndReturn.mockResolvedValueOnce([{ id: 'conc1' }, { id: 'conc2' }])
    const r = await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.create).toHaveBeenCalledTimes(2)
    for (const [arg] of dimCargos.create.mock.calls) {
      expect(arg.data).toMatchObject({ modalidad: 'POF', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGA', codigoRegistro: '37' })
    }
    expect(dimCargos.create.mock.calls.map(([a]) => a.data.codigoCargo)).toEqual(['CPH-P-00042', 'CPH-P-00043'])
    const upd = dimSolicitudAlta.update.mock.calls[0]![0]
    expect(upd.data).toMatchObject({ estado: 'aprobada', cargosCreadosCodigos: ['CPH-P-00042', 'CPH-P-00043'] })
    // Un solo insert por lote con los 2 concursos (antes era uno por cargo: el N+1 de la transacción).
    expect(dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    expect(dimConcurso.createManyAndReturn.mock.calls[0]![0].data.map((c: { codigoCargo: string }) => c.codigoCargo)).toEqual(['CPH-P-00042', 'CPH-P-00043'])
    expect(r).toMatchObject({ concursosCreados: 2, concursosSinTipo: 0 })
    expect(dimCargosReparticion.upsert).not.toHaveBeenCalled()
    noTocoLegacy()
  })
  it('Estructura con nodo: deja la repartición de cada cargo en dim_cargos_reparticion', async () => {
    prepararAlta(altaSol({}, 'nodo:HGA|REP-9|Hospital > Servicio'))
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargosReparticion.upsert).toHaveBeenCalledTimes(2)
    expect(dimCargosReparticion.upsert.mock.calls[0]![0]).toMatchObject({ create: { codigoReparticion: 'REP-9', asignadoPorId: 'u1' } })
    noTocoLegacy()
  })
  it('el CR 22 se normaliza a 37 (prefijo CPH)', async () => {
    prepararAlta(altaSol({ codigoRegistro: { codigo: '22' } }))
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoRegistro: '37' })
  })
  it('el director aprueba: crea los cargos en el acto, sin pedir autorización a SGRASV', async () => {
    prepararAlta(altaSol(), 'director')
    await aprobarAutorizacionService('a1', 'u1', 'director')
    expect(dimAutorizacion.create).not.toHaveBeenCalled()
    expect(dimCargos.create).toHaveBeenCalled()
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's1' }, data: expect.objectContaining({ estado: 'aprobada' }) }))
    noTocoLegacy()
  })
  it('sin regla de código para la carrera: 409 y no se crea nada', async () => {
    prepararAlta(altaSol({ codigoRegistro: { codigo: '999' } }))
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).not.toHaveBeenCalled()
  })
})
describe('alta nueva: rechazar', () => {
  it('no crea nada y la solicitud queda rechazada', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut())
    dimSolicitudAlta.findUnique.mockResolvedValue({ observaciones: 'Ejecución POF' })
    await rechazarAutorizacionService('a1', 'u1', SGRASV, 'No corresponde')
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'rechazada', observaciones: 'No corresponde' } })
    expect(dimCargos.create).not.toHaveBeenCalled()
    noTocoLegacy()
  })
})
