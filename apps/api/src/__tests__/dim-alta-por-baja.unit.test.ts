import { describe, it, expect, vi, beforeEach } from 'vitest'

// B-17: Alta por Baja con concurso escribe solo dim_concurso (+ cph/ceetps). El mock expone SOLO
// modelos dim*: cualquier acceso a baja/cargo/concurso (legacy) lanza.
const dim = {
  dimCargos: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  dimActividadHechos: { findMany: vi.fn() },
  dimPersonas: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
  dimGestionables: { findUnique: vi.fn() },
  dimConcurso: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  dimConcursoCph: { create: vi.fn() },
  dimConcursoCeetps: { create: vi.fn() },
}
const LEGACY = ['baja', 'cargo', 'concurso', 'concursoCph', 'ocupacion', 'persona', 'hospital', 'codigoRegistro']
const prismaMock: Record<string, unknown> = new Proxy(dim as Record<string, unknown>, {
  get(target, prop: string) {
    if (LEGACY.includes(prop)) throw new Error(`acceso a modelo legacy: ${prop}`)
    if (prop === '$transaction') return async (cb: (tx: unknown) => unknown) => cb(prismaMock)
    return target[prop]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const { altaPorBajaService, actualizarCamposBajaConcursoService, listDimCargosService } = await import(
  '../modules/dim-incidencias/dim-incidencias.service.js'
)

const cargo = { codigoCargo: 'CPH-00010', efector: 'HGAIP', codigoRegistro: '37', tipoCargoid: 5, especialidadId: 9 }
const body = {
  codigoCargo: 'CPH-00010',
  motivoConcurso: 'alta_por_baja' as const,
  fechaBaja: '2026-12-01',
  eeBaja: 'EX-2026-1-GCABA',
  docRespaldatoria: 'doc.pdf',
  fechaPaseParalelo: '2026-12-05',
  partida: '1234',
  cargaHoraria: 30,
  tipoBaja: 'Renuncia',
  motivo: 'Jubilación',
  observaciones: 'obs',
}

beforeEach(() => {
  vi.clearAllMocks()
  dim.dimCargos.findUnique.mockResolvedValue(cargo)
  dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: 'CPH' })
  dim.dimConcurso.findFirst.mockResolvedValue(null)
  dim.dimConcurso.create.mockResolvedValue({ id: 'c1', tipo: 'cph' })
})

describe('altaPorBajaService (B-17)', () => {
  it('crea el dim_concurso por UN solo camino: una fila, sin pasar por crearDimConcursoDesdeBaja ni createBajaService', async () => {
    await altaPorBajaService(body)
    expect(dim.dimConcurso.create).toHaveBeenCalledTimes(1)
    expect(dim.dimConcursoCph.create).toHaveBeenCalledTimes(1)
    // crearDimConcursoDesdeBaja lee tx.codigoRegistro y createBajaService lee baja/cargo/concurso:
    // el mock lanza si se accede a cualquiera de ellos (LEGACY), asi que llegar aca prueba que no se uso.
  })
  it('crea dimConcurso + dimConcursoCph para una carrera CPH, con fecha_baja y ee_baja', async () => {
    const r = await altaPorBajaService(body)
    expect(r).toMatchObject({ id: 'c1' })
    const data = dim.dimConcurso.create.mock.calls[0]![0].data
    expect(data).toMatchObject({
      tipo: 'cph', motivoOrigen: 'alta_por_baja', efector: 'HGAIP', codigoRegistro: '37',
      tipoCargoid: 5, especialidadId: 9, codigoCargo: 'CPH-00010', eeBaja: 'EX-2026-1-GCABA',
      docRespaldatoria: 'doc.pdf', partidaPresupuestaria: '1234', cargaHoraria: 30, tipoBaja: 'Renuncia',
    })
    expect(data.fechaPaseParalelo).toEqual(new Date('2026-12-05'))
    expect(data.observaciones).toContain('Jubilación')
    expect(data.observaciones).toContain('obs')
    expect(dim.dimConcursoCph.create).toHaveBeenCalledWith({ data: { concursoId: 'c1', fechaBaja: new Date('2026-12-01') } })
    expect(dim.dimConcursoCeetps.create).not.toHaveBeenCalled()
  })

  it('crea dimConcursoCeetps cuando la carrera es ceetps', async () => {
    dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: 'CEETPS' })
    dim.dimConcurso.create.mockResolvedValue({ id: 'c2', tipo: 'ceetps' })
    await altaPorBajaService(body)
    expect(dim.dimConcurso.create.mock.calls[0]![0].data.tipo).toBe('ceetps')
    expect(dim.dimConcursoCeetps.create).toHaveBeenCalledWith({ data: { concursoId: 'c2', fechaBaja: new Date('2026-12-01') } })
    expect(dim.dimConcursoCph.create).not.toHaveBeenCalled()
  })

  it('400 cuando la carrera no tiene tipoConcurso', async () => {
    dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: null })
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 400 })
    expect(dim.dimConcurso.create).not.toHaveBeenCalled()
  })

  it('404 cuando el codigoCargo no existe', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(null)
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('409 cuando el cargo ya tiene un concurso abierto', async () => {
    dim.dimConcurso.findFirst.mockResolvedValue({ id: 'previo' })
    await expect(altaPorBajaService(body)).rejects.toMatchObject({ statusCode: 409 })
    expect(dim.dimConcurso.findFirst.mock.calls[0]![0].where).toMatchObject({
      codigoCargo: 'CPH-00010', estado: { not: 'finalizado' },
    })
    expect(dim.dimConcurso.create).not.toHaveBeenCalled()
  })
})

describe('actualizarCamposBajaConcursoService (B-17)', () => {
  it('404 si el concurso no existe', async () => {
    dim.dimConcurso.findUnique.mockResolvedValue(null)
    await expect(actualizarCamposBajaConcursoService('x', { docRespaldatoria: 'a' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('actualiza docRespaldatoria y fechaPaseParalelo', async () => {
    dim.dimConcurso.findUnique.mockResolvedValue({ id: 'c1' })
    dim.dimConcurso.update.mockResolvedValue({ id: 'c1' })
    await actualizarCamposBajaConcursoService('c1', { docRespaldatoria: 'a.pdf', fechaPaseParalelo: '2026-12-10' })
    expect(dim.dimConcurso.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { docRespaldatoria: 'a.pdf', fechaPaseParalelo: new Date('2026-12-10') },
    })
  })
})

describe('listDimCargosService (B-17)', () => {
  const fila = {
    codigoCargo: 'CPH-00010', efector: 'HGAIP', codigoRegistro: '37', estado: 'Vigente', subEstado: 'Ocupado',
    dimCarrera: { litCodReg: 'Profesionales' }, dimTipoCargo: { nombre: 'Médico' }, dimEspecialidad: { nombre: 'Cardiología' },
    literalPuestoLegacy: null, especialidadLegacy: null,
  }
  const q = (extra: Record<string, unknown> = {}) => ({ page: 1, limit: 40, ...extra }) as never
  beforeEach(() => {
    dim.dimCargos.findMany.mockResolvedValue([fila])
    dim.dimCargos.count.mockResolvedValue(1)
    dim.dimActividadHechos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-00010', idSialRol: '555', idSial: '99', cuil: '20111111112', situacionRevista: 'Activo', fechaHasta: null }])
    dim.dimPersonas.findMany.mockResolvedValue([{ cuil: '20111111112', apellidoNombre: 'PEREZ JUAN' }])
    dim.$queryRaw.mockResolvedValue([{ codigo_cargo: 'CPH-00010' }])
  })

  it('por defecto trae Vigente + En validación y devuelve puesto, especialidad y ocupante', async () => {
    const r = await listDimCargosService(q({ efector: 'HGAIP' }))
    const where = dim.dimCargos.findMany.mock.calls[0]![0].where
    expect(where.AND).toContainEqual({ estado: { in: ['Vigente', 'En validación'] } })
    expect(r.rows[0]).toMatchObject({
      codigoCargo: 'CPH-00010', carrera: 'Profesionales', puesto: 'Médico', especialidad: 'Cardiología',
      ocupante: { idSial: '99', vigente: true, cuil: '20111111112', apellidoNombre: 'PEREZ JUAN', situacionRevista: 'Activo' },
    })
    expect(dim.$queryRaw).not.toHaveBeenCalled()
  })

  it('codigoCargo exacto (preselección desde una baja) no filtra por estado', async () => {
    await listDimCargosService(q({ codigoCargo: 'CPH-00010' }))
    const and = dim.dimCargos.findMany.mock.calls[0]![0].where.AND
    expect(and).toContainEqual({ codigoCargo: 'CPH-00010' })
    expect(and.some((c: any) => c.estado)).toBe(false)
  })

  it('traduce el estado del wizard (validacion_vacante) al valor de dim_cargos', async () => {
    await listDimCargosService(q({ estado: 'validacion_vacante' }))
    expect(dim.dimCargos.findMany.mock.calls[0]![0].where.AND).toContainEqual({
      estado: { equals: 'En validación', mode: 'insensitive' },
    })
  })

  const sqlDe = (n = 0) => {
    const sql = dim.$queryRaw.mock.calls[n]![0] as { sql: string; values: unknown[] }
    return { text: sql.sql.replace(/\s+/g, ' '), values: sql.values }
  }

  it('situación de revista: solo la actividad vigente, comparada normalizada', async () => {
    await listDimCargosService(q({ situacionRevista: 'retencion de cargo' }))
    const { text, values } = sqlDe()
    expect(text).toContain('a.fecha_hasta IS NULL')
    expect(values).toContain('retencion de cargo')
    expect(dim.dimCargos.findMany.mock.calls[0]![0].where.AND).toContainEqual({ codigoCargo: { in: ['CPH-00010'] } })
  })

  it('texto libre: busca el ID SIAL ROL en cualquier período de dim_actividad_hechos (incluye el cerrado)', async () => {
    await listDimCargosService(q({ search: '12345' }))
    const { text, values } = sqlDe()
    expect(text).toContain('FROM dim_actividad_hechos a WHERE a.codigo_cargo = c.codigo_cargo AND (a.id_sial_rol ILIKE')
    expect(text).not.toContain('fecha_hasta IS NULL')
    expect(values).toContain('%12345%')
    expect(dim.dimCargos.findMany.mock.calls[0]![0].where.AND).toContainEqual({ codigoCargo: { in: ['CPH-00010'] } })
  })

  it('texto libre: busca el expediente de baja en dim_puestos y dim_concurso, además de código, puesto y especialidad', async () => {
    await listDimCargosService(q({ search: 'EX-2026-777' }))
    const { text, values } = sqlDe()
    expect(text).toContain('pu.doc_resp_baja ILIKE')
    expect(text).toContain('k.ee_baja ILIKE')
    expect(text).toContain('c.codigo_cargo')
    expect(text).toContain('t.nombre')
    expect(text).toContain('e.nombre')
    expect(values).toContain('%EX-2026-777%')
  })

  it('persona por DNI: busca dentro del CUIL del ocupante representativo (actual o último período)', async () => {
    await listDimCargosService(q({ personaSearch: '12345678' }))
    const { text, values } = sqlDe()
    expect(text).toContain('(a.fecha_hasta IS NULL) DESC')
    expect(text).toContain('r.cuil ILIKE')
    expect(values).toContain('%12345678%')
  })

  it('persona por CUIL con guiones: se normalizan para comparar contra el CUIL sin formato', async () => {
    await listDimCargosService(q({ personaSearch: '20-12345678-9' }))
    expect(sqlDe().values).toContain('%20123456789%')
  })

  it('el ocupante de un cargo dado de baja es el último período cerrado (vigente=false)', async () => {
    dim.dimActividadHechos.findMany.mockResolvedValue([
      { codigoCargo: 'CPH-00010', idSialRol: '555', idSial: '99', cuil: '20111111112', situacionRevista: 'Activo', fechaHasta: new Date('2026-11-01') },
    ])
    const r = await listDimCargosService(q())
    expect(r.rows[0]!.ocupante).toMatchObject({ idSialRol: '555', vigente: false, apellidoNombre: 'PEREZ JUAN' })
  })
})
