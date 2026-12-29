import { describe, it, expect, vi, beforeEach } from 'vitest'
// Etapa 5 sobre dim_*: validación contra el padrón, persona designada y bloqueo de nuevo cargo.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn() },
  dimConcursoCph: { findUnique: fn(), updateMany: fn(), update: fn() },
  dimOrdenMeritoIntegranteCph: { findFirst: fn() },
  persona: { findUnique: fn(), findFirst: fn() },
  cargo: { findFirst: fn() },
  ocupacion: { findFirst: fn() },
  $queryRaw: fn(),
  $transaction: fn(),
}
const crearNotificacion = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: db }))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ cerrarTareasDeConcurso: vi.fn() }))
vi.mock('../dominio/cargos/subEstado.repo.js', () => ({ recalcularSubEstado: vi.fn() }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: vi.fn() }))
vi.mock('../dominio/concursos/etapa1.service.js', () => ({
  cargoDeSuspendidoANoVigenteTx: vi.fn(), rechazarCamposDeEtapa1: vi.fn(), CAMPOS_ETAPA1_CPH: [],
}))
const { getDimDesignacionEstadoService, getDimPersonaDesignadaService, especialidadCoincide } =
  await import('../modules/dim-concursos-cph/dim-designacion.service.js')
const { designarDimConcursoCphService, asignarDesignadoDimCphService } =
  await import('../modules/dim-concursos-cph/dim-concursos-cph.service.js')

const ID = '11111111-1111-4111-8111-111111111111'
const PID = '22222222-2222-4222-8222-222222222222'
const ESC = 'esc-1'
function cph(over: Record<string, unknown> = {}) {
  return {
    concursoId: ID, personaDesignadaId: PID, inscriptoReservadoId: null, especialidadSolicitada: 'Cardiología', cargoSial: null,
    validado: false, codigoRegistroSolicitado: { escalafon: { id: ESC, nombre: 'Profesional' } },
    concurso: { codigoCargo: 'CPH-1' }, inscriptoReservado: null, ...over,
  }
}
const persona = { id: PID, cuil: '20123456789', apellidoNombre: 'Pérez Juan', especialidadCph: null, activo: true, fechaNacimiento: null, antiguedadDesde: null }
function ocup(over: Record<string, unknown> = {}) {
  return {
    idSialRol: '777-20123456789-1', situacionRevista: 'titular', fechaBloqueo: null, desde: new Date('2026-01-01'), hasta: null,
    cargoCodigo: 'CPH-1', cargoIdSial: '777', literalPuesto: 'Médico', escalafonId: ESC, escalafonNombre: 'Profesional',
    especialidad: 'Cardiología', especialidadLegacy: null, cargoEstado: 'vigente', hospitalSigla: 'HX', ...over,
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  db.dimConcursoCph.findUnique.mockResolvedValue(cph())
  db.persona.findUnique.mockResolvedValue(persona)
  db.dimConcursoCph.updateMany.mockResolvedValue({ count: 1 })
  db.$queryRaw.mockResolvedValue([])
})

describe('getDimDesignacionEstadoService', () => {
  it('404 si no existe el hijo dim', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(null)
    await expect(getDimDesignacionEstadoService(ID)).rejects.toMatchObject({ statusCode: 404 })
  })
  it('sin_persona cuando no hay designado ni reservado', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ personaDesignadaId: null }))
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.estado).toBe('sin_persona')
    expect(db.dimConcursoCph.updateMany).not.toHaveBeenCalled()
  })
  it('sin_persona si el reservado no está en el padrón (CUIL normalizado)', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(
      cph({ personaDesignadaId: null, inscriptoReservado: { cuil: '20-12345678-9', apellido: 'A', nombre: 'B' } }),
    )
    db.persona.findFirst.mockResolvedValue(null)
    const r = await getDimDesignacionEstadoService(ID)
    expect(db.persona.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { cuil: '20123456789' } }))
    expect(r.validacion.estado).toBe('sin_persona')
    expect(r.fuente).toBe('inscripto_reservado')
  })
  it('esperando_padron: en el padrón pero sin rol vigente', async () => {
    db.$queryRaw.mockResolvedValue([ocup({ hasta: new Date('2025-01-01') })])
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.estado).toBe('esperando_padron')
    expect(r.ultimaOcupacion).not.toBeNull()
  })
  it('rol_no_coincide: rol vigente en otro escalafón', async () => {
    db.$queryRaw.mockResolvedValue([ocup({ escalafonId: 'otro' })])
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.estado).toBe('rol_no_coincide')
    expect(db.dimConcursoCph.updateMany).not.toHaveBeenCalled()
  })
  it('rol_no_coincide: carrera igual pero especialidad distinta', async () => {
    db.$queryRaw.mockResolvedValue([ocup({ especialidad: 'Pediatría' })])
    expect((await getDimDesignacionEstadoService(ID)).validacion.estado).toBe('rol_no_coincide')
  })
  it('validado: persiste, notifica una vez y usa dim_cph_validado como origenKey', async () => {
    db.$queryRaw.mockResolvedValue([ocup()])
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.estado).toBe('validado')
    expect(r.validacion.idSialRolValidado).toBe('777-20123456789-1')
    expect(db.dimConcursoCph.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { concursoId: ID, validado: false } }),
    )
    expect(crearNotificacion).toHaveBeenCalledTimes(1)
    expect(crearNotificacion).toHaveBeenCalledWith(expect.objectContaining({ origenKey: `dim_cph_validado:${ID}`, origenTipo: 'dim_concurso' }))
  })
  it('idempotente: si ya estaba validado no escribe ni notifica', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ validado: true }))
    db.$queryRaw.mockResolvedValue([ocup()])
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.estado).toBe('validado')
    expect(db.dimConcursoCph.updateMany).not.toHaveBeenCalled()
    expect(crearNotificacion).not.toHaveBeenCalled()
  })
  it('carrera de dos lecturas: updateMany con count 0 no notifica', async () => {
    db.dimConcursoCph.updateMany.mockResolvedValue({ count: 0 })
    db.$queryRaw.mockResolvedValue([ocup()])
    await getDimDesignacionEstadoService(ID)
    expect(crearNotificacion).not.toHaveBeenCalled()
  })
  it('triangula con el cargo SIAL cargado', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ cargoSial: '888' }))
    db.$queryRaw.mockResolvedValue([ocup({ cargoIdSial: '777' }), ocup({ idSialRol: '888-20123456789-1', cargoIdSial: '888' })])
    const r = await getDimDesignacionEstadoService(ID)
    expect(r.validacion.idSialRolValidado).toBe('888-20123456789-1')
    expect(r.validacion.mensaje).toContain('Triangulado')
  })
  it('sin cargo SIAL toma el primer rol que coincide', async () => {
    db.$queryRaw.mockResolvedValue([ocup({ idSialRol: 'A' }), ocup({ idSialRol: 'B' })])
    expect((await getDimDesignacionEstadoService(ID)).validacion.idSialRolValidado).toBe('A')
  })
  it('"SIN ESPECIALIDAD" no se exige: alcanza con la carrera', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ especialidadSolicitada: 'SIN ESPECIALIDAD' }))
    db.$queryRaw.mockResolvedValue([ocup({ especialidad: 'Pediatría' })])
    expect((await getDimDesignacionEstadoService(ID)).validacion.estado).toBe('validado')
  })
  it('P7: sin escalafón solicitado usa el del cargo por código', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ codigoRegistroSolicitado: null }))
    db.cargo.findFirst.mockResolvedValue({ escalafon: { id: ESC, nombre: 'Profesional' } })
    db.$queryRaw.mockResolvedValue([ocup()])
    const r = await getDimDesignacionEstadoService(ID)
    expect(db.cargo.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { codigo: 'CPH-1' } }))
    expect(r.validacion.estado).toBe('validado')
  })
  it('P7: si no se resuelve el escalafón queda rol_no_coincide sin error', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue(cph({ codigoRegistroSolicitado: null }))
    db.cargo.findFirst.mockResolvedValue(null)
    db.$queryRaw.mockResolvedValue([ocup()])
    expect((await getDimDesignacionEstadoService(ID)).validacion.estado).toBe('rol_no_coincide')
  })
})

describe('especialidadCoincide', () => {
  it('compara sin tildes ni mayúsculas, y por especialidadCph de la persona', () => {
    expect(especialidadCoincide('CARDIOLOGÍA', 'cardiologia', null)).toBe(true)
    expect(especialidadCoincide('Cardiología', 'Otra', 'cardiologia')).toBe(true)
    expect(especialidadCoincide('Cardiología', 'Otra', null)).toBe(false)
    expect(especialidadCoincide(null, 'x', null)).toBe(true)
  })
})

describe('getDimPersonaDesignadaService', () => {
  it('prioriza la FK directa', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue({ personaDesignadaId: PID, cargoSial: null })
    const r = await getDimPersonaDesignadaService(ID)
    expect(r.fuente).toBe('persona')
  })
  it('cae al integrante designado del OM dim', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue({ personaDesignadaId: null, cargoSial: null })
    db.dimOrdenMeritoIntegranteCph.findFirst.mockResolvedValue({ persona: persona, id: 'i1' })
    const r = await getDimPersonaDesignadaService(ID)
    expect(r.fuente).toBe('orden_merito')
    expect(db.dimOrdenMeritoIntegranteCph.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { concursoDesignadoId: ID, designado: true } }),
    )
  })
  it('404 si no hay nadie', async () => {
    db.dimConcursoCph.findUnique.mockResolvedValue({ personaDesignadaId: null, cargoSial: null })
    db.dimOrdenMeritoIntegranteCph.findFirst.mockResolvedValue(null)
    await expect(getDimPersonaDesignadaService(ID)).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('bloqueo de nuevo cargo sin autorizar', () => {
  const nuevo = { id: ID, tipo: 'cph', estado: 'activo', motivoOrigen: 'nuevo_cargo', eeCreacion: null, codigoCargo: null, cph: {} }
  it('designar devuelve 409', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(nuevo)
    await expect(designarDimConcursoCphService(ID, { personaId: PID } as never)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('asignar-designado devuelve 409', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(nuevo)
    await expect(asignarDesignadoDimCphService(ID, { personaId: PID } as never)).rejects.toMatchObject({ statusCode: 409 })
    expect(db.dimConcursoCph.update).not.toHaveBeenCalled()
  })
})
