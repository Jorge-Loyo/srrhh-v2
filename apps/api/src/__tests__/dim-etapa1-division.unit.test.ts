import { describe, it, expect, vi, beforeEach } from 'vitest'
// Aprobar la etapa 1 pasando por aprobarAutorizacionService (el camino real de POST /autorizaciones/:id/aprobar).
const fn = () => vi.fn()
const db = {
  dimConcurso: { findUnique: fn(), findFirst: fn(), update: fn(), create: fn(), count: fn() },
  dimEtiquetaConcurso: { findMany: fn(), createMany: fn() },
  rolePermiso: { findFirst: fn() },
  dimCargos: { findUnique: fn(), update: fn(), create: fn() },
  dimEfectores: { findMany: fn() },
  dimGestionables: { findUnique: fn() },
  dimTiposCargos: { findUnique: fn() },
  dimEspecialidades: { findUnique: fn(), count: fn() },
  dimAutorizacion: { findUnique: fn(), findMany: fn(), create: fn(), update: fn(), updateMany: fn(), count: fn() },
  dimActividadHechos: { findFirst: fn() },
  dimConcursoCph: { update: fn() },
  dimConcursoCeetps: { update: fn(), create: fn() },
  dimGestionConcurso: { updateMany: fn(), findUnique: fn(), create: fn() },
  dimSorteoJuradoCph: { count: fn() }, dimInscriptoCph: { count: fn() }, dimOrdenMeritoCph: { count: fn() },
  dimMiembroJuradoCeetps: { count: fn() }, dimInscriptoCeetps: { count: fn() }, dimOrdenMeritoCeetps: { count: fn() },
  dimConcursoDesierto: { count: fn() },
  usuario: { findUnique: fn() },
  role: { findMany: fn() },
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
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../modules/tareas/tareas.service.js', () => ({
  cerrarTareasDeConcurso: vi.fn(), crearTareaPendiente: vi.fn(), mensajeTareaRechazo: (o?: string) => `rechazo ${o ?? ''}`,
}))
const { aprobarAutorizacionService } = await import('../modules/autorizaciones/autorizaciones.service.js')
const { guardarEtapa1Service } = await import('../modules/dim-concursos-comun/etapa1.service.js')
const { etapa1BodySchema } = await import('../modules/dim-concursos-comun/etapa1.schema.js')
const { concursoIdEfectivo } = await import('../modules/dim-concursos-comun/etapa1.core.js')
const UPDATED = new Date('2026-12-01T10:00:00.000Z')
const ID = '11111111-1111-4111-8111-111111111111'
const PRINCIPAL = '22222222-2222-4222-8222-222222222222'
const concurso = (over: Record<string, unknown> = {}) => ({
  id: ID, tipo: 'ceetps', estado: 'activo', etapa: 1, updatedAt: UPDATED, motivoOrigen: 'alta_por_baja',
  codigoCargo: 'ENF-00100', efector: 'HGAIP', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null,
  eeConcurso: null, eeBaja: 'EX-BAJA', eeCreacion: null, idSialRolBaja: 'R1', sesionId: null, observaciones: null, concursoPrincipalId: null,
  tipoCargo: { id: 10, nombre: 'Enfermero', codigoRegistro: '87' }, especialidad: null, cph: null,
  ceetps: { subEstado: 'a-caratulado', suspendido: false, fechaAutorizacion: null, ifAutorizacion: null, expedienteConcurso: null, fechaBaja: null, tipoGestion: null },
  ...over,
})
const CARGO = { codigoCargo: 'ENF-00100', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGAIP', modalidad: 'POF', codigoRegistro: '87', tipoCargoid: 10, especialidadId: null, cargoIdSistema: null, literalPuestoLegacy: 'Enfermero', especialidadLegacy: null }
const DIVISION = { expedientes: ['EX-2026-1', 'EX-2026-2'] as [string, string] }
const body = (o: Record<string, unknown> = {}) => ({ version: UPDATED.toISOString(), eeConcurso: 'EX-2026-1', division: DIVISION, ...o })
let esSgrasv = false
beforeEach(() => {
  vi.clearAllMocks()
  esSgrasv = false
  db.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prismaMock))
  db.role.findMany.mockImplementation(async () => [{ slug: 'sgrasv' }])
  db.rolePermiso.findFirst.mockImplementation(async () => (esSgrasv ? { id: 1 } : null))
  db.dimConcurso.findUnique.mockResolvedValue(concurso())
  db.dimConcurso.findFirst.mockResolvedValue(null)
  db.dimConcurso.count.mockResolvedValue(0)
  db.dimConcurso.create.mockResolvedValue({ id: 'hermano-id' })
  db.dimCargos.findUnique.mockResolvedValue(CARGO)
  db.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP', activo: true }, { sigla: 'HGNPM', activo: true }])
  db.dimTiposCargos.findUnique.mockResolvedValue({ id: 10, nombre: 'Enfermero', activo: true, codigoRegistro: '87' })
  db.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '85', activo: true, tipoConcurso: 'ceetps' })
  db.dimAutorizacion.update.mockResolvedValue({ id: 'a1' })
  db.dimAutorizacion.findMany.mockResolvedValue([])
  db.dimAutorizacion.count.mockResolvedValue(1)
  db.dimAutorizacion.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'a' + db.dimAutorizacion.create.mock.calls.length, ...data }))
  db.dimActividadHechos.findFirst.mockResolvedValue(null)
  db.usuario.findUnique.mockResolvedValue({ role: { id: 'r1', slug: 'rol' } })
  for (const m of [db.dimSorteoJuradoCph, db.dimInscriptoCph, db.dimOrdenMeritoCph, db.dimMiembroJuradoCeetps, db.dimInscriptoCeetps, db.dimOrdenMeritoCeetps, db.dimConcursoDesierto]) m.count.mockResolvedValue(0)
  db.dimEspecialidades.count.mockResolvedValue(0)
  db.dimEtiquetaConcurso.findMany.mockResolvedValue([{ etiquetaId: 'et1' }])
  db.dimGestionConcurso.findUnique.mockResolvedValue({ tipo: 'alta_por_baja', usuarioId: 'u1', puesto: 'Enfermero', especialidad: null, documentoOrigen: 'EX-BAJA' })
  db.$executeRaw.mockResolvedValue(1)
  db.$queryRaw.mockResolvedValueOnce([{ max_seq: 100 }]).mockResolvedValueOnce([{ max_seq: 101 }])
  db.dimCargos.create.mockResolvedValue({})
})
const USER = { id: 'u1', roleSlug: 'concursales_ceetps' }
describe('división 1 -> 2 (ENF- -> dos ENF-ATP-)', () => {
  it('el esquema pide 2 expedientes distintos, el primero igual a eeConcurso, y no se combina con transformar', () => {
    const ok = { version: 'v', eeConcurso: 'A', division: { expedientes: ['A', 'B'] } }
    expect(etapa1BodySchema.safeParse(ok).success).toBe(true)
    expect(etapa1BodySchema.safeParse({ ...ok, division: { expedientes: ['A', 'A'] } }).success).toBe(false)
    expect(etapa1BodySchema.safeParse({ ...ok, division: { expedientes: ['X', 'B'] } }).success).toBe(false)
    expect(etapa1BodySchema.safeParse({ ...ok, division: { expedientes: ['A'] } }).success).toBe(false)
    expect(etapa1BodySchema.safeParse({ ...ok, transformar: { prefijo: 'ENF-ATP' } }).success).toBe(false)
  })
  it('sin permiso SGRASV: queda el paso SGRASV pendiente con la división en el payload y no se toca ningún cargo', async () => {
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r).toMatchObject({ aplicado: false, paso: 'sgrasv' })
    expect(db.dimAutorizacion.create.mock.calls[0]![0].data.payload.propuesta.division).toEqual(DIVISION)
    expect(db.dimCargos.update).not.toHaveBeenCalled()
    expect(db.dimCargos.create).not.toHaveBeenCalled()
    expect(db.dimConcurso.create).not.toHaveBeenCalled()
  })
  it('SGRASV guarda sin cambio de efector ni carrera: origen No vigente, 2 cargos ENF-ATP y hermano vinculado', async () => {
    esSgrasv = true
    const r = await guardarEtapa1Service('ceetps', ID, body() as never, USER)
    expect(r).toMatchObject({ aplicado: true })
    expect(db.dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { estado: 'No vigente', subEstado: null } })
    expect(db.dimCargos.create.mock.calls.map((c) => c[0].data.codigoCargo)).toEqual(['ENF-ATP-00101', 'ENF-ATP-00102'])
    const padre = db.dimConcurso.update.mock.calls.at(-1)![0].data
    expect(padre).toMatchObject({ codigoCargo: 'ENF-ATP-00101', eeConcurso: 'EX-2026-1', estado: 'autorizado', etapa: 2 })
    expect(padre.observaciones).toContain('dividido en ENF-ATP-00101 y ENF-ATP-00102')
    const h = db.dimConcurso.create.mock.calls[0]![0].data
    expect(h).toMatchObject({ codigoCargo: 'ENF-ATP-00102', eeConcurso: 'EX-2026-2', concursoPrincipalId: ID, estado: 'autorizado', etapa: 2, eeBaja: 'EX-BAJA', idSialRolBaja: 'R1', efector: 'HGAIP', codigoRegistro: '87' })
    expect(db.dimConcursoCeetps.create.mock.calls[0]![0].data).toMatchObject({ concursoId: 'hermano-id', expedienteConcurso: 'EX-2026-2', subEstado: 'a-autzn' })
    expect(db.dimEtiquetaConcurso.createMany.mock.calls[0]![0].data).toEqual([{ etiquetaId: 'et1', concursoId: 'hermano-id' }])
    expect(db.dimGestionConcurso.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'ENF-ATP-00102', concursoId: 'hermano-id' })
  })
  it('cadena completa por aprobarAutorizacionService con cambio de efector: SGRASV -> Director y recién ahí se divide', async () => {
    const aut1 = (await guardarEtapa1Service('ceetps', ID, body({ efector: 'HGNPM' }) as never, USER), db.dimAutorizacion.create.mock.calls[0]![0].data)
    expect(aut1.payload).toMatchObject({ paso: 'sgrasv', requiereDirector: true })
    expect(db.dimConcurso.create).not.toHaveBeenCalled()
    db.dimConcurso.findUnique.mockResolvedValue(concurso({ eeConcurso: 'EX-2026-1', ceetps: { ...concurso().ceetps, expedienteConcurso: 'EX-2026-1' } }))
    db.dimAutorizacion.findMany.mockResolvedValue([{ estado: 'aprobada' }])
    db.dimAutorizacion.findUnique.mockResolvedValue({ ...aut1, id: 'a1', estado: 'pendiente', referenciaTipo: 'dim_concurso' })
    await aprobarAutorizacionService('a1', 'u2', 'sgrasv')
    const aut2 = db.dimAutorizacion.create.mock.calls.at(-1)![0].data
    expect(aut2.payload).toMatchObject({ paso: 'director' })
    expect(db.dimConcurso.create).not.toHaveBeenCalled()
    db.dimAutorizacion.findUnique.mockResolvedValue({ ...aut2, id: 'a2', estado: 'pendiente' })
    db.$queryRaw.mockReset().mockResolvedValueOnce([{ max_seq: 100 }]).mockResolvedValueOnce([{ max_seq: 101 }])
    await aprobarAutorizacionService('a2', 'u3', aut2.resolverPorRolSlug)
    expect(db.dimCargos.update).toHaveBeenCalledWith({ where: { codigoCargo: 'ENF-00100' }, data: { estado: 'No vigente', subEstado: null } })
    expect(db.dimCargos.create.mock.calls.map((c) => c[0].data)).toEqual([
      expect.objectContaining({ codigoCargo: 'ENF-ATP-00101', efector: 'HGNPM' }),
      expect.objectContaining({ codigoCargo: 'ENF-ATP-00102', efector: 'HGNPM' }),
    ])
    expect(db.dimConcurso.create.mock.calls[0]![0].data).toMatchObject({ efector: 'HGNPM', concursoPrincipalId: ID })
  })
  it.each([
    ['ya tiene hermanos', () => db.dimConcurso.count.mockResolvedValue(1)],
    ['es hermano de otro', () => db.dimConcurso.findUnique.mockResolvedValue(concurso({ concursoPrincipalId: PRINCIPAL }))],
    ['un expediente ya lo usa otro concurso', () => db.dimConcurso.findFirst.mockResolvedValue({ eeConcurso: 'EX-2026-2' })],
    ['el cargo no existe en dim_cargos', () => db.dimCargos.findUnique.mockResolvedValue(null)],
    ['el cargo tiene ocupante', () => db.dimActividadHechos.findFirst.mockResolvedValue({ id: 1 })],
    ['la carrera resultante no es la 87', () => db.dimConcurso.findUnique.mockResolvedValue(concurso({ codigoRegistro: '85' }))],
  ])('409 y no escribe nada si %s', async (_n, preparar) => {
    esSgrasv = true
    preparar()
    await expect(guardarEtapa1Service('ceetps', ID, body() as never, USER)).rejects.toMatchObject({ statusCode: 409 })
    expect(db.dimCargos.update).not.toHaveBeenCalled()
    expect(db.dimCargos.create).not.toHaveBeenCalled()
    expect(db.dimConcurso.create).not.toHaveBeenCalled()
  })
  it('concursoIdEfectivo: el hermano usa el id del principal', () => {
    expect(concursoIdEfectivo({ id: 'h', concursoPrincipalId: 'p' })).toBe('p')
    expect(concursoIdEfectivo({ id: 'p', concursoPrincipalId: null })).toBe('p')
  })
})
