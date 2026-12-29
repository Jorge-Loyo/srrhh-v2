import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// D2: operaciones sobre cargos existentes (Eliminar, Pasar POU a POF, Modificar cargo POU).
// Aprobar actúa sobre el cargo original de dim_cargos y crea a lo sumo un cargo nuevo; nunca
// toca la tabla legacy `cargos`. Rechazar no escribe en dim_cargos. Con concurso abierto en el
// origen la cadena es director -> SGRASV y solo SGRASV ejecuta.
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
  dimTiposCargos, dimEspecialidades, dimGestionables, dimOrganigrama, codigoRegistro, dimSolicitudAlta,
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

describe('aprobar (SGRASV)', () => {
  it('Eliminar: el origen pasa a No vigente con sub_estado null y no se crea cargo', async () => {
    prepararAprobacion(`pou_eliminar:${ORIGEN}`)
    const r = await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: ORIGEN }, data: { estado: 'No vigente', subEstado: null } })
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'aprobada', cargosCreadosCodigos: [] } })
    expect(r).toMatchObject({ operacion: { operacion: 'pou_eliminar', origenCodigo: ORIGEN, codigosCreados: [] } })
    noTocoLegacy()
  })

  it('Pasar a POF vacante: baja del origen, un cargo POF vacante y su concurso', async () => {
    prepararAprobacion(`pou_a_pof:${ORIGEN}`)
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: ORIGEN }, data: { estado: 'No vigente', subEstado: null } })
    expect(dimCargos.create).toHaveBeenCalledTimes(1)
    expect(dimCargos.create.mock.calls[0]![0].data).toMatchObject({
      codigoCargo: 'CPH-G-00042', modalidad: 'POF', estado: 'Vigente', subEstado: 'Vacante',
      efector: 'HGA', codigoRegistro: '37', tipoCargoid: 7, especialidadId: 70,
    })
    expect(dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    expect(dimActividadHechos.updateMany).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'aprobada', cargosCreadosCodigos: ['CPH-G-00042'] } })
    noTocoLegacy()
  })

  it('Pasar a POF con ocupante: mueve las filas abiertas y el cargo nuevo queda Ocupado sin concurso', async () => {
    prepararAprobacion(`pou_a_pof:${ORIGEN}`, origen({ subEstado: 'Ocupado' }))
    dimActividadHechos.findFirst.mockResolvedValue({ id: 1 })
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.create).toHaveBeenCalledTimes(1)
    expect(dimCargos.create.mock.calls[0]![0].data).toMatchObject({ modalidad: 'POF', subEstado: 'Ocupado' })
    expect(dimActividadHechos.updateMany).toHaveBeenCalledWith({
      where: { codigoCargo: ORIGEN, fechaHasta: null },
      data: { codigoCargo: 'CPH-G-00042' },
    })
    expect(dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
    noTocoLegacy()
  })

  it('Modificar: baja del origen y un cargo POU CPH-G con el puesto de la solicitud', async () => {
    prepararAprobacion(`pou_modificar:${ORIGEN}`)
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: ORIGEN }, data: { estado: 'No vigente', subEstado: null } })
    expect(dimCargos.create).toHaveBeenCalledTimes(1)
    expect(dimCargos.create.mock.calls[0]![0].data).toMatchObject({
      codigoCargo: 'CPH-G-00042', modalidad: 'POU', subEstado: 'Vacante', efector: 'HGA', codigoRegistro: '37',
      literalPuestoLegacy: 'Kinesiologo de guardia', tipoCargoid: 8,
    })
    expect(dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    noTocoLegacy()
  })

  it('el origen por UUID legacy se resuelve por cargo_id_sistema', async () => {
    const uuid = '5b1f0c0e-1111-4222-8333-944455556666'
    prepararAprobacion(`pou_eliminar:${uuid}`, null as never)
    dimCargos.findFirst.mockResolvedValue(origen({ cargoIdSistema: uuid }))
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimCargos.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { cargoIdSistema: uuid } }))
    expect(dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: ORIGEN }, data: { estado: 'No vigente', subEstado: null } })
  })
})

describe('errores al aprobar: no se escribe en dim_cargos y la solicitud no se aprueba', () => {
  const sinEscritura = () => {
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).not.toHaveBeenCalled()
    noTocoLegacy()
  }

  it('404 si el código no existe', async () => {
    prepararAprobacion(`pou_eliminar:${ORIGEN}`, null as never)
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 404 })
    sinEscritura()
  })

  it('409 si un UUID legacy no resuelve', async () => {
    prepararAprobacion('pou_eliminar:5b1f0c0e-1111-4222-8333-944455556666', null as never)
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })

  it('409 si el origen no está Vigente', async () => {
    prepararAprobacion(`pou_a_pof:${ORIGEN}`, origen({ estado: 'No vigente' }))
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })

  it('409 si el origen no es POU', async () => {
    prepararAprobacion(`pou_a_pof:${ORIGEN}`, origen({ modalidad: 'POF' }))
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    sinEscritura()
  })

  it('409 si se elimina o modifica un cargo con ocupante', async () => {
    for (const op of ['pou_eliminar', 'pou_modificar']) {
      prepararAprobacion(`${op}:${ORIGEN}`)
      dimActividadHechos.findFirst.mockResolvedValue({ id: 1 })
      await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    }
    sinEscritura()
  })

  it('422 si el origen no está en la norma POU', async () => {
    prepararAprobacion(`pou_eliminar:${ORIGEN}`)
    dimPouOcupacion.findFirst.mockResolvedValue(null)
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 422 })
    sinEscritura()
  })

  it('422 si el cargo nuevo de Modificar no está en la norma POU', async () => {
    prepararAprobacion(`pou_modificar:${ORIGEN}`)
    dimPouOcupacion.findFirst.mockResolvedValueOnce({ id: 'pou1' }).mockResolvedValueOnce(null)
    await expect(aprobarAutorizacionService('a1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 422 })
    sinEscritura()
  })
})

describe('rechazar', () => {
  it.each(['pou_eliminar', 'pou_a_pof', 'pou_modificar'])('%s: no escribe en dim_cargos y la solicitud queda rechazada', async (op) => {
    dimAutorizacion.findUnique.mockResolvedValue(aut())
    dimSolicitudAlta.findUnique.mockResolvedValue({ observaciones: `${op}:${ORIGEN}` })
    await rechazarAutorizacionService('a1', 'u1', SGRASV, 'No corresponde')
    expect(dimSolicitudAlta.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { estado: 'rechazada', observaciones: 'No corresponde' } })
    expect(dimAutorizacion.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { referenciaId: 's1', tipo: 'alta_cargo', estado: 'pendiente', id: { not: 'a1' } },
    }))
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimCargos.create).not.toHaveBeenCalled()
    noTocoLegacy()
  })
})

describe('cadena de autorizaciones', () => {
  function cargarCatalogo() {
    hospital.findMany.mockResolvedValue([{ id: 'h1' }])
    escalafon.findMany.mockResolvedValue([{ id: 'e1', codigo: 'CPH' }])
    puestoCargo.findMany.mockResolvedValue([{ id: 'p1', nombre: 'Profesional guardia medico', escalafonId: 'e1' }])
    codigoRegistro.findMany.mockResolvedValue([])
    especialidadPuesto.findMany.mockResolvedValue([])
    dimSolicitudAlta.create.mockResolvedValue({ id: 's1' })
    dimSolicitudAlta.findUnique.mockResolvedValue({ id: 's1', estado: 'pendiente' })
  }
  const item = (observaciones: string) => ({ hospitalId: 'h1', escalafonId: 'e1', puestoCargoId: 'p1', cantidad: 1, observaciones })

  it('Eliminar con concurso abierto: la primera autorización es del director', async () => {
    cargarCatalogo()
    dimCargos.findUnique.mockResolvedValue(origen())
    dimConcurso.findFirst.mockResolvedValue({ id: 'conc-abierto' })
    await createSolicitudesAltaBatchService({ items: [item(`pou_eliminar:${ORIGEN}`)] } as never, 'u9')
    expect(dimConcurso.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { codigoCargo: ORIGEN, estado: { in: ['no_iniciado', 'autorizado', 'activo'] } },
    }))
    expect(dimAutorizacion.create).toHaveBeenCalledTimes(1)
    expect(dimAutorizacion.create.mock.calls[0]![0].data).toMatchObject({ tipo: 'alta_cargo', resolverPorRolSlug: 'director' })
  })

  it('Eliminar sin concurso abierto: va directo a SGRASV', async () => {
    cargarCatalogo()
    dimCargos.findUnique.mockResolvedValue(origen())
    await createSolicitudesAltaBatchService({ items: [item(`pou_eliminar:${ORIGEN}`)] } as never, 'u9')
    expect(dimAutorizacion.create.mock.calls[0]![0].data).toMatchObject({ resolverPorRolSlug: SGRASV })
  })

  it('crear la solicitud con un origen inválido falla antes de abrir la tx', async () => {
    cargarCatalogo()
    dimCargos.findUnique.mockResolvedValue(origen({ modalidad: 'POF' }))
    await expect(
      createSolicitudesAltaBatchService({ items: [item(`pou_a_pof:${ORIGEN}`)] } as never, 'u9'),
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  it('el director aprueba: se crea la de SGRASV y no se ejecuta nada', async () => {
    dimAutorizacion.findUnique.mockResolvedValue(aut('director'))
    dimSolicitudAlta.findUnique.mockResolvedValue(solicitud(`pou_eliminar:${ORIGEN}`))
    dimCargos.findUnique.mockResolvedValue(origen())
    await aprobarAutorizacionService('a1', 'u1', 'director')
    expect(dimAutorizacion.create).toHaveBeenCalledTimes(1)
    expect(dimAutorizacion.create.mock.calls[0]![0].data).toMatchObject({
      tipo: 'alta_cargo', referenciaId: 's1', resolverPorRolSlug: SGRASV,
    })
    expect(dimCargos.update).not.toHaveBeenCalled()
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimSolicitudAlta.update).not.toHaveBeenCalled()
    noTocoLegacy()
  })

  it('después del director, SGRASV ejecuta la operación', async () => {
    prepararAprobacion(`pou_eliminar:${ORIGEN}`)
    dimConcurso.findFirst.mockResolvedValue({ id: 'conc-abierto' })
    await aprobarAutorizacionService('a1', 'u1', SGRASV)
    expect(dimAutorizacion.create).not.toHaveBeenCalled()
    expect(dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: ORIGEN }, data: { estado: 'No vigente', subEstado: null } })
  })
})
