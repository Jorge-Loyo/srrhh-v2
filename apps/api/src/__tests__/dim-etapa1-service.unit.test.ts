import { describe, it, expect, vi, beforeEach } from 'vitest'

// Etapa 1 del wizard sobre dim_*: el mock expone SOLO modelos dim*; cualquier modelo legacy lanza.
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), findFirst: fn(), update: fn() },
  dimCargos: { findUnique: fn(), update: fn(), create: fn() },
  dimEfectores: { findMany: fn() },
  dimGestionables: { findUnique: fn() },
  dimTiposCargos: { findUnique: fn() },
  dimEspecialidades: { findUnique: fn(), count: fn() },
  dimAutorizacion: { findMany: fn(), create: fn(), update: fn(), updateMany: fn(), count: fn() },
  dimActividadHechos: { findFirst: fn() },
  dimConcursoCph: { update: fn(), create: fn(), delete: fn() },
  dimConcursoCeetps: { update: fn(), create: fn(), delete: fn() },
  dimGestionConcurso: { updateMany: fn() },
  dimSorteoJuradoCph: { count: fn() }, dimInscriptoCph: { count: fn() }, dimOrdenMeritoCph: { count: fn() },
  dimMiembroJuradoCeetps: { count: fn() }, dimInscriptoCeetps: { count: fn() }, dimOrdenMeritoCeetps: { count: fn() },
  dimConcursoDesierto: { count: fn() },
  usuario: { findUnique: fn() },
  rolePermiso: { findFirst: fn() },
  tareaPendiente: { updateMany: fn() },
  $executeRaw: fn(),
  $queryRaw: fn(),
  $transaction: fn(),
}
const LEGACY = ['cargo', 'concurso', 'concursoCph', 'concursoCeetps', 'persona', 'ocupacion', 'hospital', 'baja']
const prismaMock: Record<string, unknown> = new Proxy(db as Record<string, unknown>, {
  get(t, p: string) {
    if (LEGACY.includes(p)) throw new Error(`acceso a modelo legacy: ${p}`)
    return t[p]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
// La regla de la baja impactada en las bajas semanales tiene su propio test (baja-impactada.unit.test.ts).
vi.mock('../dominio/concursos/bajaImpactada.js', async (orig) => ({
  ...(await orig<typeof import('../dominio/concursos/bajaImpactada.js')>()),
  bajaImpactadaEnSemanales: async () => ({ aplica: false, impactada: true }),
}))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({
  resolverSlugPorPermiso: vi.fn(async (_tx: unknown, _m: string, accion: string) => `slug_${accion}`),
}))
vi.mock('../dominio/autorizaciones/permisos.js', () => ({
  resolverSlugPorPermiso: vi.fn(async (_tx: unknown, _m: string, accion: string) => `slug_${accion}`),
}))
vi.mock('../dominio/autorizaciones/resolutores.js', () => ({
  resolverSlugPorPermiso: vi.fn(async (_tx: unknown, _m: string, accion: string) => `slug_${accion}`),
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({
  cerrarTareasDeConcurso: vi.fn(),
  crearTareaPendiente: vi.fn(),
  mensajeTareaRechazo: (o?: string) => `rechazo ${o ?? ''}`,
}))
vi.mock('../dominio/tareas/pendientes.js', () => ({
  cerrarTareasDeConcurso: vi.fn(),
  crearTareaPendiente: vi.fn(),
  mensajeTareaRechazo: (o?: string) => `rechazo ${o ?? ''}`,
}))

const { guardarEtapa1Service } = await import('../dominio/concursos/etapa1.service.js')
const { aprobarEtapa1Dim } = await import('../dominio/concursos/etapa1.autorizacion.js')

const UPDATED = new Date('2026-12-01T10:00:00.000Z')
const ID = '11111111-1111-4111-8111-111111111111'
const USER = { id: 'u1', roleSlug: 'concursales_ceetps' }

function concurso(over: Record<string, unknown> = {}) {
  return {
    id: ID, tipo: 'ceetps', estado: 'activo', etapa: 1, updatedAt: UPDATED, motivoOrigen: 'alta_por_baja',
    codigoCargo: 'ENF-00100', efector: 'HGAIP', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null,
    eeConcurso: null, eeBaja: 'EX-BAJA', observaciones: null,
    tipoCargo: { id: 10, nombre: 'Enfermero', codigoRegistro: '87' }, especialidad: null,
    cph: null,
    ceetps: { subEstado: 'a-caratulado', suspendido: false, fechaAutorizacion: null, ifAutorizacion: null, expedienteConcurso: null, fechaBaja: null, tipoGestion: null },
    ...over,
  }
}
const CARGO = { codigoCargo: 'ENF-00100', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGAIP', modalidad: 'POF', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null, cargoIdSistema: null, literalPuestoLegacy: 'Enfermero', especialidadLegacy: null }
const body = (o: Record<string, unknown> = {}) => ({ version: UPDATED.toISOString(), eeConcurso: 'EX-2026-1', ...o })

let esSgrasv = false
beforeEach(() => {
  vi.clearAllMocks()
  esSgrasv = false
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.dimConcurso.findUnique.mockResolvedValue(concurso())
  db.dimConcurso.findFirst.mockResolvedValue(null)
  db.dimCargos.findUnique.mockResolvedValue(CARGO)
  db.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP', activo: true }, { sigla: 'HGNPM', activo: true }])
  db.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '85', activo: true, tipoConcurso: 'ceetps' })
  db.dimTiposCargos.findUnique.mockResolvedValue({ id: 10, nombre: 'Auxiliar de Enfermería', activo: true, codigoRegistro: '85' })
  db.dimAutorizacion.findMany.mockResolvedValue([])
  db.dimAutorizacion.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: `aut-${db.dimAutorizacion.create.mock.calls.length}`, ...data }))
  db.dimActividadHechos.findFirst.mockResolvedValue(null)
  db.usuario.findUnique.mockResolvedValue({ role: { id: 'r1', slug: 'rol' } })
  db.rolePermiso.findFirst.mockImplementation(async () => (esSgrasv ? { id: 1 } : null))
  for (const m of [db.dimSorteoJuradoCph, db.dimInscriptoCph, db.dimOrdenMeritoCph, db.dimMiembroJuradoCeetps, db.dimInscriptoCeetps, db.dimOrdenMeritoCeetps, db.dimConcursoDesierto]) m.count.mockResolvedValue(0)
  db.dimEspecialidades.count.mockResolvedValue(0)
  db.$executeRaw.mockResolvedValue(1)
  db.$queryRaw.mockResolvedValue([{ max_seq: 100 }])
  db.dimCargos.create.mockResolvedValue({})
})

const payloadCreado = (i: number) => db.dimAutorizacion.create.mock.calls[i]![0].data

describe('completar la etapa 1: el paso a la etapa 2 lo autoriza SGRASV', () => {
  it('sin permiso SGRASV (Supervisor de Concursos): queda pendiente de SGRASV y no pasa a la etapa 2', async () => {
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r).toMatchObject({ aplicado: false, paso: 'sgrasv', autorizacion: 'sgrasv' })
    expect(db.dimAutorizacion.create).toHaveBeenCalledTimes(1)
    const padres = db.dimConcurso.update.mock.calls.map((c: any[]) => c[0].data)
    expect(padres.some((d: any) => d.etapa === 2)).toBe(false)
  })
  it('SGRASV: primera carga se aplica en el acto y pasa a la etapa 2, sin crear autorizaciones', async () => {
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r).toMatchObject({ aplicado: true, autorizacionId: null, autorizacion: 'ninguna' })
    expect(db.dimAutorizacion.create).not.toHaveBeenCalled()
    const ultimoPadre = db.dimConcurso.update.mock.calls.at(-1)![0].data
    expect(ultimoPadre).toMatchObject({ estado: 'autorizado', etapa: 2 })
    expect(db.dimConcursoCeetps.update.mock.calls.at(-1)![0].data).toMatchObject({ subEstado: 'a-autzn', pendienteAutorizacion: false })
  })
  it('da lo mismo que el usuario tenga permiso de SGRASV', async () => {
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r).toMatchObject({ aplicado: true, autorizacionId: null })
    expect(db.dimAutorizacion.create).not.toHaveBeenCalled()
  })
  it('SGRASV con cambio de efector: no pide Director', async () => {
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body({ efector: 'HGNPM' }) as never, USER)
    expect(r).toMatchObject({ aplicado: true, autorizacion: 'ninguna' })
    expect(db.dimAutorizacion.create).not.toHaveBeenCalled()
  })
  it('SGRASV con cambio de carrera: no pide otra autorización', async () => {
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body({ codigoRegistro: '85' }) as never, USER)
    expect(r).toMatchObject({ aplicado: true, autorizacion: 'ninguna' })
    expect(db.dimAutorizacion.create).not.toHaveBeenCalled()
  })
})
describe('un solo concurso abierto por cargo y otras reglas', () => {
  it('rechaza (409) si el cargo ya tiene otro concurso abierto', async () => {
    db.dimConcurso.findFirst.mockResolvedValue({ id: 'otro-concurso' })
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('otro-concurso') })
    expect(db.dimAutorizacion.create).not.toHaveBeenCalled()
  })
  it('la consulta excluye al propio concurso', async () => {
    await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(db.dimConcurso.findFirst.mock.calls[0]![0].where).toMatchObject({ id: { not: ID }, estado: { in: ['no_iniciado', 'autorizado', 'activo'] } })
  })
  it('un cargo no concursable (jefatura) se rechaza', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ codigoCargo: 'ENF-J-00001' }))
    db.dimCargos.findUnique.mockResolvedValue({ ...CARGO, codigoCargo: 'ENF-J-00001' })
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('cargo de guardia (CPH-G): no se cambian sus atributos al caratular', async () => {
    esSgrasv = true
    db.dimCargos.findUnique.mockResolvedValue({ ...CARGO, codigoCargo: 'CPH-G-00010' })
    await expect(guardarEtapa1Service('ceetps', ID, body({ efector: 'HGNPM' }) as never, USER)).rejects.toMatchObject({ statusCode: 409 })
    db.dimCargos.findUnique.mockResolvedValue({ ...CARGO, codigoCargo: 'CPH-G-00010' })
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).resolves.toMatchObject({ aplicado: true })
  })
  it('un cargo No vigente no puede tener concurso', async () => {
    db.dimCargos.findUnique.mockResolvedValue({ ...CARGO, estado: 'No vigente' })
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('no está vigente') })
  })
  it('un concurso suspendido es de solo lectura', async () => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ estado: 'suspendido' }))
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('versión vieja: 409', async () => {
    await expect(guardarEtapa1Service('ceetps', ID, body({ version: '2020-01-01T00:00:00.000Z' }) as never, USER)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('una autorización pendiente que quedó se reemplaza al guardar, sea quien sea', async () => {
    db.dimAutorizacion.findMany.mockImplementation(async ({ where }: { where: { estado?: string } }) => (where.estado === 'pendiente' ? [{ id: 'p1' }] : [{ estado: 'pendiente' }]))
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r.aplicado).toBe(true)
    expect(db.dimAutorizacion.updateMany.mock.calls[0]![0]).toMatchObject({ where: { id: { in: ['p1'] } }, data: { estado: 'rechazada' } })
  })
})

describe('aprobar la cadena de la etapa 1', () => {
  const aut = (paso: 'sgrasv' | 'director', propuesta: Record<string, unknown>, requiereDirector = true) => ({
    id: 'a1', tipo: 'concurso_ceetps', referenciaId: ID, resolverPorRolSlug: `slug_resolver_${paso}`, solicitadoPorId: 'u1',
    payload: { version: 1, paso, requiereDirector, cambios: [], propuesta },
  })
  beforeEach(() => {
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ eeConcurso: 'EX-2026-1', ceetps: { ...concurso().ceetps, subEstado: 'a-caratulado', expedienteConcurso: 'EX-2026-1' } }))
    db.dimAutorizacion.update.mockResolvedValue({ id: 'a1' })
    db.dimAutorizacion.count.mockResolvedValue(1)
    db.dimAutorizacion.findMany.mockResolvedValue([{ estado: 'aprobada' }])
  })

  it('SGRASV aprueba y hace falta Director: crea el paso del Director y no aplica nada', async () => {
    await aprobarEtapa1Dim(aut('sgrasv', { eeConcurso: 'EX-2026-1', efector: 'HGNPM' }) as never, 'u2', 'slug_resolver_sgrasv')
    expect(db.dimAutorizacion.create).toHaveBeenCalledTimes(1)
    expect(payloadCreado(0)).toMatchObject({ resolverPorRolSlug: 'slug_resolver_director' })
    expect(db.dimCargos.update).not.toHaveBeenCalled()
    expect(db.dimConcurso.update).not.toHaveBeenCalled()
  })

  it('el Director no aprueba antes que SGRASV', async () => {
    db.dimAutorizacion.count.mockResolvedValue(0)
    await expect(aprobarEtapa1Dim(aut('director', { eeConcurso: 'EX-2026-1', efector: 'HGNPM' }) as never, 'u3', 'slug_resolver_director')).rejects.toMatchObject({ statusCode: 409 })
  })

  it('Director aprueba un cambio de efector: el cargo viejo queda No vigente y se crea el nuevo', async () => {
    await aprobarEtapa1Dim(aut('director', { eeConcurso: 'EX-2026-1', efector: 'HGNPM' }) as never, 'u3', 'slug_resolver_director')
    expect(db.dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { estado: 'No vigente', subEstado: null } })
    const nuevo = db.dimCargos.create.mock.calls[0]![0].data
    expect(nuevo).toMatchObject({ codigoCargo: 'ENF-00101', efector: 'HGNPM', estado: 'Vigente', subEstado: 'Vacante', codigoRegistro: '87' })
    const padre = db.dimConcurso.update.mock.calls.at(-1)![0].data
    expect(padre).toMatchObject({ codigoCargo: 'ENF-00101', efector: 'HGNPM', estado: 'autorizado', etapa: 2 })
    expect(padre.observaciones).toContain('ENF-00100 pasó a No vigente; nuevo cargo ENF-00101')
    expect(db.dimGestionConcurso.updateMany).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { codigoCargo: 'ENF-00101' } })
  })

  it('SGRASV sin Director aprueba una transformación ENF- -> ENF-ATP-', async () => {
    await aprobarEtapa1Dim(aut('sgrasv', { eeConcurso: 'EX-2026-1', transformar: { prefijo: 'ENF-ATP' } }, false) as never, 'u2', 'slug_resolver_sgrasv')
    expect(db.dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { estado: 'No vigente', subEstado: null } })
    expect(db.dimCargos.create.mock.calls[0]![0].data.codigoCargo).toMatch(/^ENF-ATP-\d{5}$/)
    expect(db.dimConcurso.update.mock.calls.at(-1)![0].data.codigoCargo).toMatch(/^ENF-ATP-/)
  })

  it('si al aprobar el cargo ya tiene ocupante, falla y no aplica nada', async () => {
    db.dimActividadHechos.findFirst.mockResolvedValue({ id: 1 })
    await expect(aprobarEtapa1Dim(aut('director', { eeConcurso: 'EX-2026-1', efector: 'HGNPM' }) as never, 'u3', 'slug_resolver_director')).rejects.toMatchObject({ statusCode: 409 })
    expect(db.dimCargos.create).not.toHaveBeenCalled()
  })

  it('aprobar sin cambios solo completa la etapa 1', async () => {
    await aprobarEtapa1Dim(aut('sgrasv', { eeConcurso: 'EX-2026-1' }, false) as never, 'u2', 'slug_resolver_sgrasv')
    expect(db.dimCargos.update).not.toHaveBeenCalled()
    expect(db.dimConcursoCeetps.update.mock.calls.at(-1)![0].data).toMatchObject({ subEstado: 'a-autzn' })
  })
})
