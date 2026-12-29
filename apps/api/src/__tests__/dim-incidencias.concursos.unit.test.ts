import { describe, it, expect, vi, beforeEach } from 'vitest'
// B-18: el listado de concursos resuelve puesto y especialidad desde tipoCargo / especialidad.
const prismaMock = {
  dimConcurso: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
  dimCarreras: { findMany: vi.fn() },
  dimPersonas: { findMany: vi.fn() },
  dimActividadHechos: { findMany: vi.fn() },
  // Relaciones de la página del listado: se piden en paralelo, no con include (cada include era un viaje en serie).
  dimEfectores: { findMany: vi.fn() },
  dimTiposCargos: { findMany: vi.fn() },
  dimEspecialidades: { findMany: vi.fn() },
  dimConcursoCph: { findMany: vi.fn() },
  dimConcursoCeetps: { findMany: vi.fn() },
  dimIncidencia: { findMany: vi.fn() },
  dimEtiquetaConcurso: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { listDimConcursosService, getDimConcursoService, claveExpediente } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

const fila = {
  id: 'c1', codigoRegistro: '37', efector: 'HGAIP', tipoCargoid: 5, especialidadId: 8,
}
const q = (extra: Record<string, unknown> = {}) => ({ page: 1, limit: 20, ...extra }) as never

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.dimConcurso.findMany.mockResolvedValue([fila])
  prismaMock.dimConcurso.count.mockResolvedValue(1)
  prismaMock.dimConcurso.findUnique.mockResolvedValue(fila)
  prismaMock.dimCarreras.findMany.mockResolvedValue([{ codigoRegistro: '37', litCodReg: 'Carrera 37' }])
  prismaMock.dimPersonas.findMany.mockResolvedValue([])
  prismaMock.dimActividadHechos.findMany.mockResolvedValue([])
  prismaMock.$queryRaw.mockResolvedValue([])
  prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP', nombre: 'Hospital Pirovano' }])
  prismaMock.dimTiposCargos.findMany.mockResolvedValue([{ id: 5, nombre: 'Médico' }])
  prismaMock.dimEspecialidades.findMany.mockResolvedValue([{ id: 8, nombre: 'Cardiología' }])
  prismaMock.dimConcursoCph.findMany.mockResolvedValue([{ id: 'h1', concursoId: 'c1', subEstado: 'a' }])
  prismaMock.dimConcursoCeetps.findMany.mockResolvedValue([])
  prismaMock.dimIncidencia.findMany.mockResolvedValue([{ id: 'i1', tipo: 'baja', concursoId: 'c1' }])
  prismaMock.dimEtiquetaConcurso.findMany.mockResolvedValue([{ etiquetaId: 'e1', concursoId: 'c1', etiqueta: { id: 'e1', nombre: 'Urgente' } }])
})

describe('listDimConcursosService (B-18)', () => {
  it('devuelve literalPuesto y especialidad como strings', async () => {
    const r = await listDimConcursosService(q())
    expect(r.rows[0]).toMatchObject({ literalPuesto: 'Médico', especialidad: 'Cardiología' })
    expect(prismaMock.dimTiposCargos.findMany.mock.calls[0]![0].where).toEqual({ id: { in: [5] } })
  })

  it('arma las relaciones con la misma forma que el include', async () => {
    const r = await listDimConcursosService(q())
    expect(r.rows[0]).toMatchObject({
      efectorRel: { nombre: 'Hospital Pirovano' },
      cph: { id: 'h1', concursoId: 'c1', subEstado: 'a' },
      ceetps: null,
      incidencia: { id: 'i1', tipo: 'baja' },
      etiquetas: [{ etiquetaId: 'e1', concursoId: 'c1', etiqueta: { id: 'e1', nombre: 'Urgente' } }],
      carreraRel: { litCodReg: 'Carrera 37' },
    })
    expect(r.rows[0]).not.toHaveProperty('tipoCargo')
  })

  it('devuelve null cuando el concurso no tiene tipoCargo ni especialidad', async () => {
    prismaMock.dimConcurso.findMany.mockResolvedValue([{ ...fila, tipoCargoid: null, especialidadId: null }])
    const r = await listDimConcursosService(q())
    expect(r.rows[0]).toMatchObject({ literalPuesto: null, especialidad: null })
  })

  it('filtra puesto y especialidad por relación', async () => {
    await listDimConcursosService(q({ puesto: 'Méd', especialidad: 'Cardio' }))
    expect(prismaMock.dimConcurso.findMany.mock.calls[0]![0].where).toMatchObject({
      tipoCargo: { is: { nombre: { contains: 'Méd', mode: 'insensitive' } } },
      especialidad: { is: { nombre: { contains: 'Cardio', mode: 'insensitive' } } },
    })
  })

  it('search incluye tipoCargo.nombre y especialidad.nombre', async () => {
    await listDimConcursosService(q({ search: 'abc' }))
    const or = prismaMock.dimConcurso.findMany.mock.calls[0]![0].where.AND[0].OR
    expect(or).toContainEqual({ tipoCargo: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
    expect(or).toContainEqual({ especialidad: { is: { nombre: { contains: 'abc', mode: 'insensitive' } } } })
  })
})


const whereDe = () => prismaMock.dimConcurso.findMany.mock.calls[0]![0].where
const ordenDe = () => prismaMock.dimConcurso.findMany.mock.calls[0]![0].orderBy

describe('claveExpediente', () => {
  it('formato completo y corto dan la misma clave AAAA-número', () => {
    expect(claveExpediente('EX-2026-50480598- -GCABA-DGAYDRH')).toBe('2026-50480598')
    expect(claveExpediente('2026-50480598')).toBe('2026-50480598')
  })
  it('ignora ceros a la izquierda del número', () => {
    expect(claveExpediente('EX-2026-01558745- -GCABA-DGAYDRH')).toBe('2026-1558745')
    expect(claveExpediente('2026-1558745')).toBe('2026-1558745')
  })
  it('devuelve null si no hay expediente', () => {
    expect(claveExpediente('garcia')).toBeNull()
  })
})

describe('listDimConcursosService: buscador', () => {
  it('expediente en formato completo: busca por clave normalizada y por texto en ee_concurso y ee_baja', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ id: 'c9' }])
    await listDimConcursosService(q({ search: 'EX-2026-50480598- -GCABA-DGAYDRH' }))
    const or = whereDe().AND[0].OR
    expect((prismaMock.$queryRaw.mock.calls[0]![0] as { values: unknown[] }).values).toContain('2026-50480598')
    expect(or).toContainEqual({ id: { in: ['c9'] } })
    expect(or).toContainEqual({ eeConcurso: { contains: 'EX-2026-50480598- -GCABA-DGAYDRH', mode: 'insensitive' } })
    expect(or).toContainEqual({ eeBaja: { contains: 'EX-2026-50480598- -GCABA-DGAYDRH', mode: 'insensitive' } })
  })
  it('expediente en formato corto: usa la misma clave', async () => {
    await listDimConcursosService(q({ search: '2026-50480598' }))
    expect((prismaMock.$queryRaw.mock.calls[0]![0] as { values: unknown[] }).values).toContain('2026-50480598')
  })
  it('sin forma de expediente no consulta por clave', async () => {
    await listDimConcursosService(q({ search: 'garcia' }))
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })
  it('persona que ocupaba el cargo: persona → actividad → id_sial_rol_baja', async () => {
    prismaMock.dimPersonas.findMany.mockResolvedValue([{ cuil: '20111111111' }])
    prismaMock.dimActividadHechos.findMany.mockResolvedValue([{ idSialRol: 'R1' }, { idSialRol: 'R2' }])
    await listDimConcursosService(q({ search: 'Garcia' }))
    expect(prismaMock.dimPersonas.findMany.mock.calls[0]![0].where.OR).toContainEqual({ apellidoNombre: { contains: 'Garcia', mode: 'insensitive' } })
    expect(prismaMock.dimActividadHechos.findMany.mock.calls[0]![0].where).toEqual({ cuil: { in: ['20111111111'] } })
    expect(whereDe().AND[0].OR).toContainEqual({ idSialRolBaja: { in: ['R1', 'R2'] } })
  })
  it('persona designada: CPH (referencia y persona) y CEETPS (persona)', async () => {
    await listDimConcursosService(q({ search: 'Lopez' }))
    const or = whereDe().AND[0].OR
    const cph = or.find((c: any) => c.cph)
    expect(JSON.stringify(cph)).toContain('designadoRefNombre')
    expect(JSON.stringify(cph)).toContain('designadoRefCuil')
    const ceetps = or.find((c: any) => c.ceetps)
    expect(JSON.stringify(ceetps)).toContain('personaDesignada')
  })
  it('search + fecha de baja: dos OR dentro de un AND, ninguno pisa al otro', async () => {
    await listDimConcursosService(q({ search: 'abc', fechaBajaDesde: '2026-01-01' }))
    const w = whereDe()
    expect(w.OR).toBeUndefined()
    expect(w.AND).toHaveLength(2)
    expect(w.AND[0].OR.length).toBeGreaterThan(2)
    expect(w.AND[1].OR).toEqual([
      { cph: { fechaBaja: { gte: new Date('2026-01-01') } } },
      { ceetps: { fechaBaja: { gte: new Date('2026-01-01') } } },
    ])
  })
})

describe('listDimConcursosService: orden y filtros', () => {
  // Se ordenan solo los que cumplen el filtro (antes se ordenaba toda dim_concurso en SQL: ~700 ms).
  const conExpediente = [
    { id: 'c1', eeConcurso: 'EX-2025-900-GCABA-HGAP' },
    { id: 'c2', eeConcurso: null },
    { id: 'c3', eeConcurso: 'EX-2026-0000123- -GCABA-HGAP' },
    { id: 'c4', eeConcurso: 'EX-2026-99-GCABA-HGAP' },
    { id: 'c0', eeConcurso: 'EX-2026-123-GCABA-HBR' },
  ]
  it('fecha de expediente: año y número como enteros, sin expediente al final, empate por id, y pagina', async () => {
    prismaMock.dimConcurso.findMany
      .mockResolvedValueOnce(conExpediente)
      .mockImplementationOnce(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ ...fila, id })))
    const r = await listDimConcursosService(q({ ordenarPor: 'fecha_ee_concurso', orden: 'desc' }))
    expect(r.rows.map((x) => x.id)).toEqual(['c0', 'c3', 'c4', 'c1', 'c2'])
    expect(r.total).toBe(5)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })
  it('fecha de expediente ascendente: sin expediente también al final', async () => {
    prismaMock.dimConcurso.findMany
      .mockResolvedValueOnce(conExpediente)
      .mockImplementationOnce(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ ...fila, id })))
    const r = await listDimConcursosService(q({ ordenarPor: 'fecha_ee_concurso', orden: 'asc' }))
    expect(r.rows.map((x) => x.id)).toEqual(['c1', 'c4', 'c0', 'c3', 'c2'])
  })
  it('fecha de baja: ordena por la baja del hijo CPH/CEETPS con nulos al final', async () => {
    await listDimConcursosService(q({ ordenarPor: 'fecha_baja', orden: 'asc' }))
    expect(ordenDe().slice(0, 2)).toEqual([
      { cph: { fechaBaja: { sort: 'asc', nulls: 'last' } } },
      { ceetps: { fechaBaja: { sort: 'asc', nulls: 'last' } } },
    ])
  })
  it('filtra por tipo, carrera, puesto y especialidad', async () => {
    await listDimConcursosService(q({ tipo: 'ceetps', codigoRegistro: '37', tipoCargoId: 5, especialidadId: 9 }))
    expect(whereDe()).toMatchObject({ tipo: 'ceetps', codigoRegistro: '37', tipoCargoid: 5, especialidadId: 9 })
  })
})

describe('getDimConcursoService (B-18)', () => {
  it('incluye las relaciones y aplana a strings', async () => {
    prismaMock.dimConcurso.findUnique.mockResolvedValue({ ...fila, tipoCargo: { nombre: 'Médico' }, especialidad: { nombre: 'Cardiología' } })
    const r: any = await getDimConcursoService('c1')
    expect(prismaMock.dimConcurso.findUnique.mock.calls[0]![0].include).toMatchObject({
      tipoCargo: { select: { nombre: true } },
      especialidad: { select: { nombre: true } },
    })
    expect(r).toMatchObject({ literalPuesto: 'Médico', especialidad: 'Cardiología' })
  })
})

describe('filtros Etapa y Etiquetas', () => {
  const candidatos = [
    { id: 'paso2', tipo: 'cph', etapa: 2, cph: { subEstado: 'b-sorteo jur' }, ceetps: null },
    { id: 'paso3', tipo: 'cph', etapa: 2, cph: { subEstado: 'd-examen publicado' }, ceetps: null },
    { id: 'ceetps4', tipo: 'ceetps', etapa: 4, cph: null, ceetps: { subEstado: 'a-caratulado' } },
    { id: 'sin-paso', tipo: 'cph', etapa: 2, cph: { subEstado: 'p-suspendido' }, ceetps: null },
  ]
  const conCandidatos = () =>
    prismaMock.dimConcurso.findMany.mockImplementation(async (a: { select?: { etapa?: boolean } }) => (a.select?.etapa ? candidatos : [fila]))
  const idsFiltrados = () => prismaMock.dimConcurso.count.mock.calls[0]![0].where.AND.at(-1)

  it.each([[2, ['paso2']], [3, ['paso3']], [4, ['ceetps4']]])('etapa %i usa el mismo paso que muestra la fila', async (etapa, ids) => {
    conCandidatos()
    await listDimConcursosService(q({ etapa }))
    expect(idsFiltrados()).toEqual({ id: { in: ids } })
  })

  it('etiquetas: trae los concursos con cualquiera de las elegidas', async () => {
    await listDimConcursosService(q({ etiquetaIds: ['e1', 'e2'] }))
    expect(whereDe().etiquetas).toEqual({ some: { etiquetaId: { in: ['e1', 'e2'] } } })
  })

  it('el esquema acepta etapa y etiquetaIds separados por coma', async () => {
    const { dimConcursosQuerySchema } = await import('../modules/dim-incidencias/dim-incidencias.schema.js')
    const a = '11111111-1111-4111-8111-111111111111'
    const b = '22222222-2222-4222-8222-222222222222'
    expect(dimConcursosQuerySchema.parse({ etapa: '3', etiquetaIds: `${a},${b}` })).toMatchObject({ etapa: 3, etiquetaIds: [a, b] })
    expect(dimConcursosQuerySchema.safeParse({ etiquetaIds: 'no-es-uuid' }).success).toBe(false)
  })
})

describe('filtros Sub-estado y Tipo de cargo', () => {
  const cand = (id: string, codigoCargo: string, puesto: string | null, solicitado: string | null = null) => ({
    id, tipo: 'cph', etapa: 2, codigoCargo, tipoCargo: puesto ? { nombre: puesto } : null,
    cph: { subEstado: 'b-sorteo jur', puestoSolicitado: solicitado }, ceetps: null,
  })
  const candidatos = [
    cand('jefe-codigo', 'CPH-J-POF-000001', 'medico'),
    cand('jefe-literal', 'CPH-P-000002', 'jefe seccion (06)'),
    cand('planta', 'CPH-P-000003', 'medico de planta'),
    cand('pide-planta', 'CPH-P-000004', 'jefe unidad (05)', 'medico de planta'),
  ]
  const idsFiltrados = () => prismaMock.dimConcurso.count.mock.calls[0]![0].where.AND.at(-1).id.in

  it.each([
    [true, ['jefe-codigo', 'jefe-literal']],
    [false, ['planta', 'pide-planta']],
  ])('conducción=%s: por prefijo del código o por el puesto (el solicitado manda)', async (conduccion, ids) => {
    prismaMock.dimConcurso.findMany.mockImplementation(async (a: { select?: { etapa?: boolean } }) => (a.select?.etapa ? candidatos : [fila]))
    await listDimConcursosService(q({ conduccion }))
    expect(idsFiltrados()).toEqual(ids)
  })

  it('subEstado busca en CPH y en CEETPS', async () => {
    await listDimConcursosService(q({ subEstado: 'b-sorteo jur' }))
    expect(whereDe().AND).toContainEqual({ OR: [{ cph: { subEstado: 'b-sorteo jur' } }, { ceetps: { subEstado: 'b-sorteo jur' } }] })
  })

  it('el esquema acepta subEstado y conduccion, y sin conduccion no filtra', async () => {
    const { dimConcursosQuerySchema } = await import('../modules/dim-incidencias/dim-incidencias.schema.js')
    expect(dimConcursosQuerySchema.parse({ subEstado: 'f-ifacs', conduccion: 'false' })).toMatchObject({ subEstado: 'f-ifacs', conduccion: false })
    expect(dimConcursosQuerySchema.parse({}).conduccion).toBeUndefined()
  })
})

describe('filtros Persona del orden de mérito y Validado', () => {
  const CAMPOS = ['inscriptoReservadoId', 'personaDesignadaId', 'designadoRefCuil', 'designadoRefNombre']

  it('con persona: vale la reservada, la designada o la cargada por referencia', async () => {
    await listDimConcursosService(q({ personaOm: true }))
    expect(whereDe().AND).toContainEqual({ cph: { is: { OR: CAMPOS.map((c) => ({ [c]: { not: null } })) } } })
  })

  it('sin persona: ninguno de esos datos', async () => {
    await listDimConcursosService(q({ personaOm: false }))
    expect(whereDe().AND).toContainEqual({ cph: { is: Object.fromEntries(CAMPOS.map((c) => [c, null])) } })
  })

  it('validado filtra por el campo del concurso CPH', async () => {
    await listDimConcursosService(q({ validado: false }))
    expect(whereDe().AND).toContainEqual({ cph: { is: { validado: false } } })
  })

  it('el esquema convierte ambos a booleano y sin valor no filtra', async () => {
    const { dimConcursosQuerySchema } = await import('../modules/dim-incidencias/dim-incidencias.schema.js')
    expect(dimConcursosQuerySchema.parse({ personaOm: 'false', validado: 'true' })).toMatchObject({ personaOm: false, validado: true })
    expect(dimConcursosQuerySchema.parse({})).not.toHaveProperty('personaOm', false)
  })
})

describe('filtro Fecha de carga', () => {
  it('toma los días completos en horario de Argentina', async () => {
    await listDimConcursosService(q({ fechaConcursoDesde: '2026-12-15', fechaConcursoHasta: '2026-12-15' }))
    expect(whereDe().createdAt).toEqual({ gte: new Date('2026-12-15T03:00:00.000Z'), lt: new Date('2026-12-16T03:00:00.000Z') })
  })

  it('el esquema rechaza una fecha mal formada', async () => {
    const { dimConcursosQuerySchema } = await import('../modules/dim-incidencias/dim-incidencias.schema.js')
    expect(dimConcursosQuerySchema.safeParse({ fechaConcursoHasta: '15/12/2026' }).success).toBe(false)
  })
})

describe('filtro Con documentación faltante', () => {
  const condicion = () => whereDe().AND.find((c: { cph?: { is?: { OR?: unknown[] } } }) => c.cph?.is?.OR)
  const reglaDe = (campo: string) =>
    condicion().cph.is.OR.find((r: Record<string, unknown>) => campo in r || (r.OR as object[] | undefined)?.some((x) => campo in x))

  it('solo concursos en curso y no suspendidos', async () => {
    await listDimConcursosService(q({ conFaltantes: true }))
    expect(condicion()).toMatchObject({ estado: { in: ['no_iniciado', 'autorizado', 'activo'] }, cph: { is: { suspendido: false } } })
  })

  it('cada dato se exige desde su paso en adelante, incluido C2', async () => {
    await listDimConcursosService(q({ conFaltantes: true }))
    expect(reglaDe('fechaAutorizacion').subEstado.in[0]).toBe('a-autzn')
    expect(reglaDe('disposicion').subEstado.in).toContain('c2-inscripcion ex')
    expect(reglaDe('disposicion').subEstado.in).not.toContain('b-sorteo jur')
    expect(reglaDe('resolucionDesignacion').subEstado.in).toEqual(['n-designado', 'o-alta sial'])
    expect(condicion().cph.is.OR).toHaveLength(8)
  })

  it('el esquema lo acepta y sin valor no filtra', async () => {
    const { dimConcursosQuerySchema } = await import('../modules/dim-incidencias/dim-incidencias.schema.js')
    expect(dimConcursosQuerySchema.parse({ conFaltantes: 'true' }).conFaltantes).toBe(true)
    await listDimConcursosService(q())
    expect(whereDe().AND).toBeUndefined()
  })
})
