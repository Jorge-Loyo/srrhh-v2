import { describe, it, expect, vi, beforeEach } from 'vitest'
// =============================================================================
// Paso 3 (reescrito para D2/T9) — al aprobar SGRASV un alta_cargo sin operación se crea
// AUTOMÁTICAMENTE un dim_concurso "no_iniciado" (nuevo_cargo) por CADA cargo nuevo de dim_cargos,
// en la misma transacción. Se usan los servicios REALES (autorizaciones, operaciones-cargo y
// dim-incidencias) sobre una BD en memoria con rollback simulado. Ya no se escribe en la tabla
// legacy `cargos` ni en `concursos`.
// =============================================================================
interface FilaConcurso { tipo: string; codigoCargo: string | null; estado: string; observaciones: string | null; motivoOrigen: string }
const db = vi.hoisted(() => ({
  cargos: [] as { codigoCargo: string; modalidad: string; estado: string; subEstado: string; efector: string; codigoRegistro: string }[],
  concursos: [] as FilaConcurso[],
  cph: 0,
  ceetps: 0,
  solicitud: { estado: 'pendiente', cargosCreadosCodigos: [] as string[] },
  /** Hace fallar la creación del N-ésimo concurso (1-based) para probar el rollback. */
  fallarEnConcurso: 0,
  llamadasConcurso: 0,
}))
const ctx = vi.hoisted(() => ({
  solicitud: null as unknown,
  /** CR que tiene la carrera (escalafón) de la solicitud, para la deducción por carrera. */
  crsCarrera: [] as { id: string; codigo: string; escalafonId: string }[],
  /** Código del escalafón (Neon) de la solicitud y CR por código, para el fallback sin CR propios. */
  escCodigo: null as string | null,
  crsPorCodigo: [] as { id: string; codigo: string }[],
  /** CR por id (el explícito de la solicitud). */
  crPorId: {} as Record<string, string>,
  /** Último codigoRegistroId guardado en la solicitud. */
  solicitudCrId: undefined as string | undefined,
  notificarSgrasv: vi.fn(async () => undefined),
  /** Si es true, dim_concurso ya tiene un concurso abierto sobre los cargos que se crean. */
  concursoAbierto: false,
  /** Último tx simulado, para contar consultas. */
  ultimoTx: null as unknown,
}))
const TIPO_POR_CR: Record<string, string> = { '37': 'CPH', '22': 'CPH', '23': 'CPH', '85': 'CEETPS', '87': 'CEETPS' }
/** Contador de consultas: cada método del tx simulado suma 1 (para acotar el nº de round-trips). */
function crearTx() {
  return {
    dimAutorizacion: {
      update: vi.fn(async () => ({})),
      findUnique: vi.fn(async () => ({ id: 'aut1', estado: 'aprobada' })),
    },
    dimSolicitudAlta: {
      findUnique: vi.fn(async () => ctx.solicitud),
      update: vi.fn(async ({ data }: { data: { estado: string; cargosCreadosCodigos: string[]; codigoRegistroId?: string } }) => {
        ctx.solicitudCrId = data.codigoRegistroId
        db.solicitud = { estado: data.estado, cargosCreadosCodigos: data.cargosCreadosCodigos }
      }),
    },
    codigoRegistro: {
      findMany: vi.fn(async () => ctx.crsCarrera),
      findUnique: vi.fn(async ({ where }: { where: { id?: string; codigo?: string } }) => {
        if (where.id) {
          const porCarrera = ctx.crsCarrera.find((c) => c.id === where.id)
          const codigo = ctx.crPorId[where.id] ?? porCarrera?.codigo
          return codigo ? { codigo } : null
        }
        return ctx.crsPorCodigo.find((c) => c.codigo === where.codigo) ?? null
      }),
    },
    escalafon: { findUnique: vi.fn(async () => (ctx.escCodigo ? { codigo: ctx.escCodigo } : null)) },
    usuario: { findUnique: vi.fn(async () => ({ role: { slug: 'rol_solicitante' } })) },
    dimCargos: {
      create: vi.fn(async ({ data }: { data: (typeof db.cargos)[number] }) => {
        db.cargos.push({ ...data })
        return data
      }),
      findMany: vi.fn(async ({ where }: { where: { OR: { codigoCargo?: { in: string[] } }[] } }) => {
        const codigos = where.OR.flatMap((o) => o.codigoCargo?.in ?? [])
        return db.cargos.filter((c) => codigos.includes(c.codigoCargo)).map((c) => ({ cargoIdSistema: null, codigoCargo: c.codigoCargo, tipoCargoid: null, especialidadId: null }))
      }),
    },
    dimGestionables: {
      findUnique: vi.fn(async ({ where }: { where: { codigoRegistro: string } }) => {
        const tipo = TIPO_POR_CR[where.codigoRegistro]
        return tipo ? { tipoConcurso: tipo } : null
      }),
    },
    dimTiposCargos: { findFirst: vi.fn(async () => null) },
    dimEspecialidades: { findFirst: vi.fn(async () => null) },
    dimConcurso: {
      findFirst: vi.fn(async () => (db.concursos.length ? { id: 'conc1' } : null)),
      findMany: vi.fn(async () => (ctx.concursoAbierto ? db.cargos.map((c) => ({ codigoCargo: c.codigoCargo })) : [])),
      createManyAndReturn: vi.fn(async ({ data }: { data: FilaConcurso[] }) => {
        db.llamadasConcurso++
        if (db.fallarEnConcurso && db.llamadasConcurso === db.fallarEnConcurso) throw new Error('falla al crear concurso')
        db.concursos.push(...data)
        return data.map((_, i) => ({ id: `conc${db.concursos.length - data.length + i + 1}` }))
      }),
    },
    dimGestionConcurso: { updateMany: vi.fn(async () => ({ count: 1 })) },
    dimConcursoCph: { createMany: vi.fn(async ({ data }: { data: unknown[] }) => { db.cph += data.length }) },
    dimConcursoCeetps: { createMany: vi.fn(async ({ data }: { data: unknown[] }) => { db.ceetps += data.length }) },
    dimOrganigrama: { findUnique: vi.fn(async () => null) },
    dimCargosReparticion: { upsert: vi.fn(async () => ({})) },
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => [{ max_seq: db.cargos.length }]),
  }
}
const prismaMock = vi.hoisted(() => ({
  dimAutorizacion: { findUnique: vi.fn() },
  usuario: { findUnique: vi.fn(async () => ({ role: { slug: 'rol_solicitante' } })) },
  $transaction: vi.fn(),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn(async () => ({})) }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn(async () => ({})) }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: ctx.notificarSgrasv }))
vi.mock('../modules/tareas/tareas.service.js', () => ({ crearTareaPendiente: vi.fn(), mensajeTareaRechazo: vi.fn() }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ crearTareaPendiente: vi.fn(), mensajeTareaRechazo: vi.fn() }))
const { TX_OPTS_LARGA } = await import('../shared/txOpts.js')
const { aprobarAutorizacionService } = await import('../modules/autorizaciones/autorizaciones.service.js')
function solicitud(opts: { cr: string | null; cantidad: number; literal?: string; expediente?: string | null; sinCrId?: boolean }) {
  if (opts.cr && !opts.sinCrId) ctx.crPorId['cr1'] = opts.cr
  return {
    id: 'sol1', hospitalId: 'h1', escalafonId: 'esc1', codigoRegistroId: opts.sinCrId ? null : 'cr1', puestoCargoId: null,
    especialidadPuestoId: null, literalPuesto: opts.literal ?? 'MEDICO', especialidad: null,
    regimen: null, expediente: opts.expediente === undefined ? 'EX-1' : opts.expediente,
    desde: null, cantidad: opts.cantidad, observaciones: null,
    hospital: { sigla: 'HGAT' }, escalafon: { nombre: 'CPH' }, codigoRegistro: opts.cr ? { codigo: opts.cr } : null, puestoCargo: null,
  }
}
const SGRASV = 'rol_sgrasv'
const autAlta = { id: 'aut1', tipo: 'alta_cargo', estado: 'pendiente', referenciaId: 'sol1', resolverPorRolSlug: SGRASV, solicitadoPorId: 'u0' }
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(db, { cargos: [], concursos: [], cph: 0, ceetps: 0, fallarEnConcurso: 0, llamadasConcurso: 0 })
  db.solicitud = { estado: 'pendiente', cargosCreadosCodigos: [] }
  ctx.crsCarrera = []; ctx.escCodigo = null; ctx.crsPorCodigo = []; ctx.crPorId = {}; ctx.solicitudCrId = undefined
  ctx.concursoAbierto = false; ctx.ultimoTx = null
  prismaMock.dimAutorizacion.findUnique.mockResolvedValue(autAlta)
  // $transaction con rollback simulado: si el callback falla, se restaura el estado.
  prismaMock.$transaction.mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => {
    const snap = structuredClone({ cargos: db.cargos, concursos: db.concursos, solicitud: db.solicitud, cph: db.cph, ceetps: db.ceetps })
    try {
      const tx = crearTx()
      ctx.ultimoTx = tx
      return await fn(tx)
    } catch (e) {
      Object.assign(db, snap)
      throw e
    }
  })
})
describe('aprobar alta_cargo — concursos automáticos (Paso 3, dim_*)', () => {
  it('1 cargo CPH: crea 1 dim_concurso no_iniciado nuevo_cargo con el expediente del alta', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 1 })
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as { concursosCreados: number; concursosSinTipo: number }
    expect(r).toMatchObject({ concursosCreados: 1, concursosSinTipo: 0, concursosYaExistentes: 0 })
    expect(db.cargos).toHaveLength(1)
    expect(db.cargos[0]).toMatchObject({ modalidad: 'POF', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGAT', codigoRegistro: '37' })
    expect(db.concursos).toEqual([
      expect.objectContaining({
        tipo: 'cph', codigoCargo: db.cargos[0]!.codigoCargo, estado: 'no_iniciado', motivoOrigen: 'nuevo_cargo',
        observaciones: 'Expediente de alta: EX-1',
      }),
    ])
    expect(db.cph).toBe(1)
  })
  it('varios cargos (cantidad 3): TODOS reciben su concurso y se guardan los códigos creados', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 3 })
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as { concursosCreados: number }
    expect(r.concursosCreados).toBe(3)
    const codigos = db.cargos.map((c) => c.codigoCargo)
    expect(new Set(codigos).size).toBe(3)
    expect(db.concursos.map((c) => c.codigoCargo).sort()).toEqual([...codigos].sort())
    expect(db.cph).toBe(3)
    expect((db.solicitud as { cargosCreadosCodigos: string[] }).cargosCreadosCodigos).toEqual(codigos)
  })
  it('CEETPS: crea el concurso en dim_concurso_ceetps', async () => {
    ctx.solicitud = solicitud({ cr: '85', cantidad: 2 })
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as { concursosCreados: number }
    expect(r.concursosCreados).toBe(2)
    expect(db.ceetps).toBe(2)
    expect(db.cph).toBe(0)
    expect(db.concursos.every((c) => c.tipo === 'ceetps' && c.estado === 'no_iniciado')).toBe(true)
  })
  it('lote mixto: cada solicitud crea el suyo en la tabla de su tipo (CPH y CEETPS)', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 1 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    ctx.solicitud = solicitud({ cr: '87', cantidad: 1 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    expect(db.cph).toBe(1)
    expect(db.ceetps).toBe(1)
    expect(db.concursos).toHaveLength(2)
  })
  it('carrera sin tipo de concurso (CR 83 no gestionable): crea el cargo, no crea concurso y lo informa', async () => {
    ctx.solicitud = solicitud({ cr: '83', cantidad: 2, literal: 'Administrativo' })
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as unknown as Record<string, number>
    expect(r).toMatchObject({ concursosCreados: 0, concursosSinTipo: 2 })
    expect(db.cargos).toHaveLength(2)
    expect(db.concursos).toHaveLength(0)
    expect((db.solicitud as { estado: string }).estado).toBe('aprobada')
    expect(ctx.notificarSgrasv).not.toHaveBeenCalled()
  })
  it('solicitud sin código de registro ni carrera deducible: 409 y no se crea nada', async () => {
    ctx.solicitud = solicitud({ cr: null, cantidad: 1 })
    await expect(aprobarAutorizacionService('aut1', 'u1', SGRASV)).rejects.toMatchObject({ statusCode: 409 })
    expect(db.cargos).toHaveLength(0)
    expect((db.solicitud as { estado: string }).estado).toBe('pendiente')
  })
  it('el cargo nuevo queda Vigente + Vacante (no pasa a concurso hasta que se autoriza)', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 2 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    expect(db.cargos.map((c) => c.subEstado)).toEqual(['Vacante', 'Vacante'])
    expect(db.concursos.every((c) => c.estado === 'no_iniciado')).toBe(true)
  })
  it('idempotencia: si el cargo ya tiene un concurso abierto no crea otro', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 1 })
    ctx.concursoAbierto = true
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as unknown as Record<string, number>
    expect(r).toMatchObject({ concursosCreados: 0 })
    expect(db.cargos).toHaveLength(1)
    expect(db.concursos).toHaveLength(0)
    expect(db.cph).toBe(0)
  })
  it('aprobar dos veces: la segunda se rechaza y no duplica concursos', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 1 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    prismaMock.dimAutorizacion.findUnique.mockResolvedValue({ ...autAlta, estado: 'aprobada' })
    await expect(aprobarAutorizacionService('aut1', 'u1', SGRASV)).rejects.toThrow(/ya fue resuelta/)
    expect(db.concursos).toHaveLength(1)
  })
  it('rollback: si falla la creación de un concurso, no queda nada a medias (ni cargos ni solicitud aprobada)', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 3 })
    db.fallarEnConcurso = 1 // el alta crea todos los concursos en una sola llamada por lote
    await expect(aprobarAutorizacionService('aut1', 'u1', SGRASV)).rejects.toThrow('falla al crear concurso')
    expect(db.cargos).toHaveLength(0)
    expect(db.concursos).toHaveLength(0)
    expect(db.cph).toBe(0)
    expect((db.solicitud as { estado: string }).estado).toBe('pendiente')
  })
  it('notifica UNA vez a SGRASV y sus hijos con el resumen (no una por concurso)', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 3 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    expect(ctx.notificarSgrasv).toHaveBeenCalledTimes(1)
    expect(ctx.notificarSgrasv).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'concurso_iniciado', mensaje: expect.stringContaining('3 concurso(s)') }),
    )
  })
  it('los avisos corren DESPUÉS del commit: un fallo al notificar no revierte el alta', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 2 })
    ctx.notificarSgrasv.mockRejectedValueOnce(new Error('falla notificar'))
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as { concursosCreados: number }
    expect(r.concursosCreados).toBe(2)
    expect(db.cargos).toHaveLength(2)
    expect((db.solicitud as { estado: string }).estado).toBe('aprobada')
  })
})
describe('aprobar alta_cargo — transacción larga (timeout "Transaction not found")', () => {
  it('pasa timeout y maxWait explícitos y generosos a $transaction', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 1 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), TX_OPTS_LARGA)
    expect(TX_OPTS_LARGA.timeout).toBeGreaterThanOrEqual(60_000)
    expect(TX_OPTS_LARGA.maxWait).toBeGreaterThanOrEqual(10_000)
  })
  it('con 20 cargos el costo por cargo es constante: no crece más que con 1 (acotado por cargo)', async () => {
    /** Suma de llamadas a todos los métodos simulados del tx de la última aprobación. */
    const consultas = async (cantidad: number) => {
      db.cargos = []; db.concursos = []; db.cph = 0
      ctx.solicitud = solicitud({ cr: '37', cantidad })
      await aprobarAutorizacionService('aut1', 'u1', SGRASV)
      const tx = ctx.ultimoTx as Record<string, unknown>
      let n = 0
      for (const v of Object.values(tx)) {
        if (typeof v === 'function' && 'mock' in v) n += (v as { mock: { calls: unknown[] } }).mock.calls.length
        else if (v && typeof v === 'object') for (const f of Object.values(v)) if (typeof f === 'function' && 'mock' in f) n += (f as { mock: { calls: unknown[] } }).mock.calls.length
      }
      return n
    }
    const n1 = await consultas(1)
    const n20 = await consultas(20)
    expect(db.cph).toBe(20)
    // Los concursos se crean en una sola pasada: por cargo solo cuestan el código (2 consultas) y el insert.
    expect((n20 - n1) / 19).toBeLessThanOrEqual(3)
    expect(n20).toBeLessThanOrEqual(3 * 20 + 20)
    // El helper de concursos corre una vez para todos los cargos (no una por cargo).
    expect((ctx.ultimoTx as ReturnType<typeof crearTx>).dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    expect((ctx.ultimoTx as ReturnType<typeof crearTx>).dimGestionables.findUnique).toHaveBeenCalledTimes(1)
  })
  it('alta de 25 cargos: una sola pasada de concursos (1 lectura de abiertos, 1 insert)', async () => {
    ctx.solicitud = solicitud({ cr: '37', cantidad: 25 })
    const r = (await aprobarAutorizacionService('aut1', 'u1', SGRASV)) as { concursosCreados: number }
    const tx = ctx.ultimoTx as ReturnType<typeof crearTx>
    expect(r.concursosCreados).toBe(25)
    expect(tx.dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    expect(tx.dimConcurso.findMany).toHaveBeenCalledTimes(1)
  })
  it('CEETPS con 20 cargos: una sola transacción y todos los cargos quedan vacantes', async () => {
    ctx.solicitud = solicitud({ cr: '85', cantidad: 20 })
    await aprobarAutorizacionService('aut1', 'u1', SGRASV)
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
    expect(db.ceetps).toBe(20)
    expect(db.cargos.every((c) => c.subEstado === 'Vacante')).toBe(true)
  })
})
describe('aprobar alta_cargo — CR deducido de la carrera cuando la solicitud no lo trae', () => {
  const aprobar = () => aprobarAutorizacionService('aut1', 'u1', SGRASV) as Promise<{ concursosCreados: number; concursosSinTipo: number }>
  it('carrera CPH (CR 22 y 37): deduce el 37, crea concurso CPH y guarda el CR en la solicitud', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 2 })
    ctx.crsCarrera = [{ id: 'cr22', codigo: '22', escalafonId: 'esc1' }, { id: 'cr37', codigo: '37', escalafonId: 'esc1' }]
    const r = await aprobar()
    expect(r).toMatchObject({ concursosCreados: 2, concursosSinTipo: 0 })
    expect(db.cph).toBe(2)
    expect(db.concursos.every((c) => c.estado === 'no_iniciado' && c.motivoOrigen === 'nuevo_cargo')).toBe(true)
    expect(db.cargos.map((c) => c.codigoRegistro)).toEqual(['37', '37'])
    expect(ctx.solicitudCrId).toBe('cr37')
  })
  it('CR 22 explícito se normaliza a 37 al crear el cargo', async () => {
    ctx.solicitud = solicitud({ cr: '22', cantidad: 1 })
    const r = await aprobar()
    expect(r.concursosCreados).toBe(1)
    expect(db.cargos[0]!.codigoRegistro).toBe('37')
    expect(db.cph).toBe(1)
  })
  it('carrera CEETPS (enfermería, CR 87): crea concurso CEETPS', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1, literal: 'Enfermero' })
    ctx.crsCarrera = [{ id: 'cr87', codigo: '87', escalafonId: 'esc1' }]
    const r = await aprobar()
    expect(r.concursosCreados).toBe(1)
    expect(db.ceetps).toBe(1)
    expect(db.cph).toBe(0)
    expect(db.cargos[0]!.codigoRegistro).toBe('87')
  })
  it('carrera sin mapeo (CR 19 / 83 fuera de Anexo II): 409 y no se crea nada', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1, literal: 'Administrativo' })
    ctx.crsCarrera = [{ id: 'cr83', codigo: '83', escalafonId: 'esc1' }, { id: 'cr19', codigo: '19', escalafonId: 'esc1' }]
    await expect(aprobar()).rejects.toMatchObject({ statusCode: 409 })
    expect(db.cargos).toHaveLength(0)
    expect(ctx.solicitudCrId).toBeUndefined()
  })
  it('escalafón 87 SIN CR en codigos_registro: cae al código del escalafón => CEETPS, CR 87', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1, literal: 'Enfermero' })
    ctx.escCodigo = '87'
    ctx.crsPorCodigo = [{ id: 'cr87', codigo: '87' }]
    ctx.crsCarrera = []
    ctx.crPorId = { cr87: '87' }
    const r = await aprobar()
    expect(r.concursosCreados).toBe(1)
    expect(db.ceetps).toBe(1)
    expect(db.cargos[0]!.codigoRegistro).toBe('87')
  })
  it('escalafón 85 sin CR propios => CEETPS, CR 85', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1, literal: 'Técnico' })
    ctx.escCodigo = '85'
    ctx.crsPorCodigo = [{ id: 'cr85', codigo: '85' }]
    ctx.crPorId = { cr85: '85' }
    await aprobar()
    expect(db.ceetps).toBe(1)
    expect(db.cargos[0]!.codigoRegistro).toBe('85')
  })
  it('escalafón 37 sin CR propios => CPH, CR 37', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1 })
    ctx.escCodigo = '37'
    ctx.crsPorCodigo = [{ id: 'cr37', codigo: '37' }]
    ctx.crPorId = { cr37: '37' }
    await aprobar()
    expect(db.cph).toBe(1)
    expect(db.cargos[0]!.codigoRegistro).toBe('37')
  })
  it('escalafón no gestionado (24) sin CR propios: sin regla de código, 409', async () => {
    ctx.solicitud = solicitud({ cr: null, sinCrId: true, cantidad: 1 })
    ctx.escCodigo = '24'
    await expect(aprobar()).rejects.toMatchObject({ statusCode: 409 })
    expect(db.cargos).toHaveLength(0)
  })
  it('CR explícito tiene prioridad: no se pisa con el de la carrera', async () => {
    ctx.solicitud = solicitud({ cr: '85', cantidad: 1 })
    ctx.crsCarrera = [{ id: 'cr37', codigo: '37', escalafonId: 'esc1' }]
    const r = await aprobar()
    expect(r.concursosCreados).toBe(1)
    expect(db.ceetps).toBe(1)
    expect(db.cph).toBe(0)
    expect(ctx.solicitudCrId).toBeUndefined()
  })
})
