import { describe, it, expect, vi, beforeEach } from 'vitest'

// B-16: retenciones sobre dim_cargos / dim_actividad_hechos / dim_puestos / dim_personas.
// El mock expone SOLO modelos dim* (+ notificacion y $queryRaw/$executeRaw): cualquier acceso a
// cargo/ocupacion/persona (legacy) lanza.
const dim = {
  dimCargos: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  dimActividadHechos: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
  dimPersonas: { findMany: vi.fn() },
  notificacion: { updateMany: vi.fn() },
  dimGestionables: { findUnique: vi.fn() },
  dimConcurso: { findFirst: vi.fn(), create: vi.fn() },
  dimGestionConcurso: { create: vi.fn() },
  dimConcursoCph: { create: vi.fn() },
  dimConcursoCeetps: { create: vi.fn() },
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
}
const LEGACY = ['cargo', 'ocupacion', 'persona', 'hospital', 'baja', 'concurso']
const prismaMock: Record<string, unknown> = new Proxy(dim as Record<string, unknown>, {
  get(target, prop: string) {
    if (LEGACY.includes(prop)) throw new Error(`acceso a modelo legacy: ${prop}`)
    if (prop === '$transaction') return async (cb: (tx: unknown) => unknown) => cb(prismaMock)
    return target[prop]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const svc = await import('../modules/retenciones/retenciones.service.js')
const { altaPorBajaService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

const carrera = { codigoRegistro: '07', litCodReg: 'x', escalafon: 'Profesional' }
const cargoBase = {
  codigoCargo: 'CPH-POF-00010',
  codigoRegistro: '37',
  tipoCargoid: 5,
  especialidadId: 9,
  efector: 'HGAIP',
  modalidad: null,
  estado: 'Vigente',
  subEstado: 'Ocupado',
  jornadaEnfermeria: null,
  literalPuestoLegacy: 'MEDICO',
  especialidadLegacy: null,
  tipoOrigen: null,
  cargoRetenidoCodigo: null,
  cargoBaseCodigo: null,
  periodoDesde: null,
  periodoHasta: null,
  periodoRenovado: false,
  dimCarrera: { ...carrera, codigoRegistro: '37', escalafon: 'Profesional' },
  dimTipoCargo: { nombre: 'MEDICO DE PLANTA', tipoCargo: 'ejecucion' },
  dimEspecialidad: null,
}
const actividad = {
  id: 1,
  cuil: '20111111112',
  codigoCargo: 'CPH-POF-00010',
  situacionRevista: 'activo',
  fechaHasta: null,
  idSialRol: 'R1',
}
const body = { codigoCargo: 'CPH-POF-00010', srDocRespaldo: 'EX-1' }

beforeEach(() => {
  vi.resetAllMocks()
  // Solo existe el cargo base: el R- (remplazante) todavía no.
  dim.dimCargos.findUnique.mockImplementation(async ({ where }: { where: { codigoCargo: string } }) =>
    where.codigoCargo.startsWith('R-') ? null : cargoBase)
  dim.dimCargos.findFirst.mockResolvedValue(null)
  dim.dimCargos.findMany.mockResolvedValue([])
  dim.dimCargos.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    ...data,
    dimCarrera: null,
  }))
  dim.dimActividadHechos.findFirst.mockResolvedValue(actividad)
  dim.dimActividadHechos.findMany.mockResolvedValue([])
  dim.dimActividadHechos.update.mockResolvedValue({})
  dim.dimPuestos.findMany.mockResolvedValue([])
  dim.dimPersonas.findMany.mockResolvedValue([])
  dim.$executeRaw.mockResolvedValue(1)
  dim.$queryRaw.mockResolvedValue([{ max_seq: 4 }])
})

describe('registrarRetencionService (dim)', () => {
  it('404 si el cargo no existe en dim_cargos', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(null)
    await expect(svc.registrarRetencionService(body)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('409 si el cargo no tiene actividad abierta', async () => {
    dim.dimActividadHechos.findFirst.mockResolvedValue(null)
    await expect(svc.registrarRetencionService(body)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('R-01: ejecución con otra ejecución abierta de la misma persona -> 409', async () => {
    dim.dimActividadHechos.findMany.mockResolvedValue([{ codigoCargo: 'ENF-00001' }])
    dim.dimCargos.findMany.mockResolvedValue([
      { codigoCargo: 'ENF-00001', literalPuestoLegacy: 'ENFERMERO', dimTipoCargo: null },
    ])
    await expect(svc.registrarRetencionService(body)).rejects.toMatchObject({ statusCode: 409 })
    expect(dim.dimCargos.create).not.toHaveBeenCalled()
  })

  it('conducción exige periodoDesde y periodoHasta', async () => {
    dim.dimCargos.findUnique.mockResolvedValue({ ...cargoBase, codigoCargo: 'CPH-J-POF-00002' })
    await expect(
      svc.registrarRetencionService({ ...body, codigoCargo: 'CPH-J-POF-00002' }),
    ).rejects.toMatchObject({ statusCode: 400 })
  })

  it('segunda retención sobre el mismo cargo -> 409', async () => {
    dim.dimCargos.findFirst.mockResolvedValue({ codigoCargo: 'R-CPH-POF-00001' })
    await expect(svc.registrarRetencionService(body)).rejects.toMatchObject({ statusCode: 409 })
    expect(dim.dimCargos.create).not.toHaveBeenCalled()
  })

  it('crea el remplazante R-<código retenido> con la cadena y marca la actividad como retención', async () => {
    dim.dimCargos.findMany.mockResolvedValue([
      { codigoCargo: 'CPH-POF-00010', cargoBaseCodigo: null, tipoOrigen: null, estado: 'Vigente' },
    ])
    const r = await svc.registrarRetencionService({ ...body, srComentario: 'c' })
    const upd = dim.dimActividadHechos.update.mock.calls[0]![0]
    expect(upd.where).toEqual({ id: 1 })
    expect(upd.data).toMatchObject({
      situacionRevista: 'retencion de cargo',
      srDocRespaldo: 'EX-1',
      srComentario: 'c',
    })
    const data = dim.dimCargos.create.mock.calls[0]![0].data
    expect(data.codigoCargo).toBe('R-CPH-POF-00010')
    expect(data).toMatchObject({
      codigoRegistro: '37',
      tipoCargoid: 5,
      especialidadId: 9,
      efector: 'HGAIP',
      estado: 'Vigente',
      subEstado: 'Vacante',
      tipoOrigen: 'R',
      cargoRetenidoCodigo: 'CPH-POF-00010',
      cargoBaseCodigo: 'CPH-POF-00010',
    })
    expect(data.periodoDesde).toBeUndefined()
    expect(r.remplazante.codigoCargo).toBe(data.codigoCargo)
  })

  it('conducción con período guarda periodoDesde/periodoHasta y hereda el cargoBase', async () => {
    const retenido = { ...cargoBase, codigoCargo: 'R-CPH-J-POF-00002', cargoBaseCodigo: 'CPH-J-POF-00001' }
    dim.dimCargos.findUnique.mockImplementation(async ({ where }: { where: { codigoCargo: string } }) =>
      where.codigoCargo === retenido.codigoCargo ? retenido : null)
    dim.dimActividadHechos.findFirst.mockImplementation(async ({ where }: { where: { codigoCargo: string } }) =>
      where.codigoCargo === retenido.codigoCargo ? { ...actividad, codigoCargo: retenido.codigoCargo } : null)
    await svc.registrarRetencionService({
      ...body,
      codigoCargo: 'R-CPH-J-POF-00002',
      periodoDesde: '2026-01-01',
      periodoHasta: '2030-01-01',
    })
    const data = dim.dimCargos.create.mock.calls[0]![0].data
    expect(data.codigoCargo).toBe('R-CPH-J-POF-00002-TTR')
    expect(data.cargoBaseCodigo).toBe('CPH-J-POF-00001')
    expect(data.periodoHasta).toEqual(new Date('2030-01-01'))
  })
})

describe('getCadenaRetencionService (dim)', () => {
  it('recorre base -> remplazante con ocupantes de dim_actividad_hechos/dim_personas', async () => {
    dim.dimCargos.findUnique.mockResolvedValue({
      ...cargoBase,
      codigoCargo: 'R-X-00002',
      cargoBaseCodigo: 'X-00001',
    })
    dim.dimCargos.findMany.mockResolvedValue([
      {
        codigoCargo: 'X-00001',
        literalPuestoLegacy: 'A',
        dimTipoCargo: null,
        estado: 'Vigente',
        tipoOrigen: null,
        cargoRetenidoCodigo: null,
        cargoBaseCodigo: null,
        periodoDesde: null,
        periodoHasta: null,
      },
      {
        codigoCargo: 'R-X-00002',
        literalPuestoLegacy: 'A',
        dimTipoCargo: null,
        estado: 'Vigente',
        tipoOrigen: 'R',
        cargoRetenidoCodigo: 'X-00001',
        cargoBaseCodigo: 'X-00001',
        periodoDesde: null,
        periodoHasta: new Date('2030-01-01'),
      },
    ])
    dim.dimActividadHechos.findMany.mockResolvedValue([
      { codigoCargo: 'X-00001', cuil: '20111111112' },
    ])
    dim.dimPersonas.findMany.mockResolvedValue([
      { cuil: '20111111112', apellidoNombre: 'PEREZ JUAN' },
    ])
    const r = await svc.getCadenaRetencionService('R-X-00002')
    expect(r.cargoBaseCodigo).toBe('X-00001')
    expect(r.nodos.map((n) => n.codigoCargo)).toEqual(['X-00001', 'R-X-00002'])
    expect(r.nodos[0]).toMatchObject({
      estaOcupado: true,
      ocupanteNombre: 'PEREZ JUAN',
      ocupanteCuil: '20111111112',
    })
    expect(r.nodos[1]).toMatchObject({
      tipoOrigen: 'R',
      periodoHasta: '2030-01-01',
      cargoRetenidoCodigo: 'X-00001',
      estaOcupado: false,
    })
  })
})

describe('listValidacionRetencionesService (dim)', () => {
  const mkCargo = (codigoCargo: string, esc: string) => ({
    codigoCargo,
    efector: 'HGAIP',
    literalPuestoLegacy: 'P',
    estado: 'Vigente',
    tipoOrigen: null,
    dimCarrera: { escalafon: esc },
    dimTipoCargo: { nombre: 'P' },
    dimEfector: { sigla: 'HGAIP', nombre: 'Hospital' },
  })
  const act = (id: number, cuil: string, cod: string, sr = 'activo', rol = `R${id}`) => ({
    id,
    cuil,
    codigoCargo: cod,
    situacionRevista: sr,
    idSialRol: rol,
  })

  it('devuelve personas con 2+ cargos retenibles y excluye docentes, suplentes y ya formalizados', async () => {
    dim.$queryRaw.mockResolvedValue([{ cuil: 'A' }, { cuil: 'B' }, { cuil: 'C' }, { cuil: 'D' }])
    dim.dimActividadHechos.findMany.mockResolvedValue([
      act(1, 'A', 'C1'),
      act(2, 'A', 'C2'),
      act(3, 'B', 'C3'),
      act(4, 'B', 'C4', 'docente-no'), // B: C4 es docente -> queda 1
      act(5, 'C', 'C5'),
      act(6, 'C', 'C6', 'Retención de Cargo'), // C: ya formalizado
      act(7, 'D', 'C7'),
      act(8, 'D', 'C8', 'activo', 'RSUP'), // D: C8 suplente guardia
    ])
    dim.dimCargos.findMany.mockResolvedValue([
      mkCargo('C1', 'Profesional'),
      mkCargo('C2', 'Profesional'),
      mkCargo('C3', 'Profesional'),
      mkCargo('C4', 'Docentes'),
      mkCargo('C5', 'Profesional'),
      mkCargo('C6', 'Profesional'),
      mkCargo('C7', 'Profesional'),
      mkCargo('C8', 'Profesional'),
    ])
    dim.dimPuestos.findMany.mockResolvedValue([
      { idSialRol: 'RSUP', descRep: 'HOSPITAL SUP. DE GUARDIA', jcat: null, codRep: '1' },
    ])
    dim.dimPersonas.findMany.mockResolvedValue([{ cuil: 'A', apellidoNombre: 'A A' }])
    const r = await svc.listValidacionRetencionesService()
    expect(r).toHaveLength(1)
    expect(r[0]!.persona).toMatchObject({ cuil: 'A', apellidoNombre: 'A A' })
    expect(r[0]!.cargos.map((c) => c.codigoCargo)).toEqual(['C1', 'C2'])
    expect(r[0]!.cargos[0]).toMatchObject({
      hospital: { sigla: 'HGAIP', nombre: 'Hospital' },
      escalafon: { nombre: 'Profesional' },
    })
    const sql = String(
      dim.$queryRaw.mock.calls[0]![0].join?.(' ') ?? dim.$queryRaw.mock.calls[0]![0],
    )
    expect(sql).toContain('dim_actividad_hechos')
  })

  it('de-duplica el cargo sin jefatura cuando hay otro igual con jcat en el mismo puesto', async () => {
    dim.$queryRaw.mockResolvedValue([{ cuil: 'A' }])
    dim.dimActividadHechos.findMany.mockResolvedValue([
      act(1, 'A', 'C1', 'activo', 'R1'),
      act(2, 'A', 'C2', 'activo', 'R2'),
    ])
    dim.dimCargos.findMany.mockResolvedValue([
      mkCargo('C1', 'Profesional'),
      mkCargo('C2', 'Profesional'),
    ])
    dim.dimPuestos.findMany.mockResolvedValue([
      { idSialRol: 'R1', descRep: 'REPA', codRep: '9', jcat: 'J1' },
      { idSialRol: 'R2', descRep: 'REPA', codRep: '9', jcat: null },
    ])
    expect(await svc.listValidacionRetencionesService()).toEqual([])
  })
})

// D5: Validación informa de antemano lo que R-01 va a rechazar al confirmar.
describe('listValidacionRetencionesService — motivo de bloqueo R-01', () => {
  const mk = (codigoCargo: string, literal: string, esc = 'Profesional') => ({
    codigoCargo,
    efector: 'HGAIP',
    literalPuestoLegacy: literal,
    estado: 'Vigente',
    tipoOrigen: null,
    dimCarrera: { escalafon: esc },
    dimTipoCargo: null,
    dimEfector: null,
  })
  const preparar = (cargos: ReturnType<typeof mk>[]) => {
    dim.$queryRaw.mockResolvedValue([{ cuil: 'A' }])
    dim.dimActividadHechos.findMany.mockResolvedValue(
      cargos.map((c, i) => ({
        id: i + 1,
        cuil: 'A',
        codigoCargo: c.codigoCargo,
        situacionRevista: 'activo',
        idSialRol: `R${i}`,
      })),
    )
    dim.dimCargos.findMany.mockResolvedValue(cargos)
    dim.dimPuestos.findMany.mockResolvedValue(
      cargos.map((_, i) => ({
        idSialRol: `R${i}`,
        descRep: 'REPA',
        codRep: String(i),
        jcat: null,
      })),
    )
  }
  const motivos = async () =>
    (await svc.listValidacionRetencionesService())[0]!.cargos.map((c) => c.motivoBloqueo)

  it('dos cargos de ejecución: bloquea ambos y nombra el otro', async () => {
    preparar([mk('C1', 'MEDICO'), mk('C2', 'ENFERMERO')])
    const [m1, m2] = await motivos()
    expect(m1).toContain('C2')
    expect(m2).toContain('C1')
  })

  it('ejecución + conducción: no bloquea ninguno', async () => {
    preparar([mk('C1', 'MEDICO'), mk('C2', 'JEFE DE SECCION')])
    const [ejecucion, conduccion] = await motivos()
    expect(ejecucion).toBeNull()
    expect(conduccion).toBeNull()
  })

  it('cuenta también los cargos que el listado oculta (docente), igual que R-01', async () => {
    preparar([mk('C1', 'MEDICO'), mk('C2', 'JEFE DE SECCION'), mk('D1', 'PROFESOR', 'Docentes')])
    const [ejecucion, conduccion] = await motivos()
    expect(ejecucion).toContain('D1')
    expect(conduccion).toBeNull()
  })
})

describe('listRetenidosService (dim)', () => {
  it('agrupa por persona: retenidos y cargos actuales con vencimiento', async () => {
    dim.$queryRaw.mockResolvedValue([{ cuil: 'A' }])
    dim.dimActividadHechos.findMany.mockResolvedValue([
      {
        id: 1,
        cuil: 'A',
        codigoCargo: 'C1',
        situacionRevista: 'retencion de cargo',
        srDocRespaldo: 'EX-9',
        idSialRol: 'R1',
        fechaDesde: new Date('2020-01-01'),
      },
      {
        id: 2,
        cuil: 'A',
        codigoCargo: 'CPH-J-POF-00002',
        situacionRevista: 'activo',
        srDocRespaldo: null,
        idSialRol: 'R2',
        fechaDesde: new Date('2022-03-01'),
      },
    ])
    dim.dimCargos.findMany.mockResolvedValue([
      {
        codigoCargo: 'C1',
        efector: 'HGAIP',
        literalPuestoLegacy: 'P',
        tipoOrigen: null,
        periodoHasta: null,
        dimCarrera: { escalafon: 'Profesional' },
        dimTipoCargo: { nombre: 'MEDICO' },
      },
      {
        codigoCargo: 'CPH-J-POF-00002',
        efector: 'HGAIP',
        literalPuestoLegacy: 'JEFE',
        tipoOrigen: null,
        periodoHasta: null,
        dimCarrera: { escalafon: 'Profesional' },
        dimTipoCargo: { nombre: 'JEFE DE SECCION' },
      },
    ])
    dim.dimPuestos.findMany.mockResolvedValue([{ idSialRol: 'R2', puestoHasta: null }])
    dim.dimPersonas.findMany.mockResolvedValue([{ cuil: 'A', apellidoNombre: 'A A' }])
    const r = await svc.listRetenidosService()
    expect(r).toHaveLength(1)
    expect(r[0]!.retenidos[0]).toMatchObject({
      codigoCargo: 'C1',
      hospitalSigla: 'HGAIP',
      escalafon: 'Profesional',
      srDocRespaldo: 'EX-9',
    })
    expect(r[0]!.cargosActuales[0]).toMatchObject({
      codigoCargo: 'CPH-J-POF-00002',
      esConduccion: true,
      venceEl: '2026-03-01',
    })
  })
})

describe('titularCesaService (dim)', () => {
  it('cierra ambas actividades, abre la del cargo titular y da de baja el R', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(cargoBase)
    dim.dimActividadHechos.findFirst
      .mockResolvedValueOnce({ id: 1, cuil: 'T', idSialRol: 'R1' }) // titular
      .mockResolvedValueOnce({ id: 2, cuil: 'OCUP-R', idSialRol: 'R2' }) // ocupante R
    dim.dimCargos.findFirst.mockResolvedValue({ codigoCargo: 'R-CPH-POF-00001' })
    dim.dimCargos.update.mockResolvedValue({})
    await svc.titularCesaService({
      codigoCargo: 'CPH-POF-00010',
      ocupanteCuil: 'OCUP-R',
      docRespaldo: 'D',
    })
    expect(dim.dimActividadHechos.update).toHaveBeenCalledTimes(2)
    expect(dim.dimActividadHechos.create.mock.calls[0]![0].data).toMatchObject({
      cuil: 'OCUP-R',
      codigoCargo: 'CPH-POF-00010',
      situacionRevista: 'activo',
    })
    const estados = dim.dimCargos.update.mock.calls.map((c) => c[0].data)
    expect(estados.some((d: Record<string, unknown>) => d.estado === 'No vigente')).toBe(true)
    expect(estados.some((d: Record<string, unknown>) => d.subEstado === 'Ocupado')).toBe(true)
  })

  it('409 si el ocupante indicado no es el del cargo R', async () => {
    dim.dimActividadHechos.findFirst
      .mockResolvedValueOnce({ id: 1, cuil: 'T' })
      .mockResolvedValueOnce({ id: 2, cuil: 'OTRO' })
    dim.dimCargos.findFirst.mockResolvedValue({ codigoCargo: 'R-CPH-POF-00001' })
    await expect(
      svc.titularCesaService({
        codigoCargo: 'CPH-POF-00010',
        ocupanteCuil: 'OCUP-R',
        docRespaldo: 'D',
      }),
    ).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('renovarPeriodoService (dim)', () => {
  const r = {
    ...cargoBase,
    codigoCargo: 'R-CPH-J-POF-00002',
    tipoOrigen: 'R',
    periodoHasta: new Date('2028-01-01'),
  }
  it('extiende el período, marca renovado e invalida notificaciones por origen_key', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(r)
    dim.dimCargos.update.mockResolvedValue({ ...r })
    await svc.renovarPeriodoService('R-CPH-J-POF-00002', {
      periodoHasta: '2030-01-01',
      docRespaldo: 'D',
    })
    const data = dim.dimCargos.update.mock.calls[0]![0].data
    expect(data).toMatchObject({
      periodoHasta: new Date('2030-01-01'),
      periodoRenovado: true,
      docRenovacion: 'D',
    })
    expect(dim.notificacion.updateMany).toHaveBeenCalled()
  })
  it('400 si la nueva fecha no es posterior', async () => {
    dim.dimCargos.findUnique.mockResolvedValue(r)
    await expect(
      svc.renovarPeriodoService('R-CPH-J-POF-00002', {
        periodoHasta: '2027-01-01',
        docRespaldo: 'D',
      }),
    ).rejects.toMatchObject({ statusCode: 400 })
  })
  it('400 si no es un remplazante R', async () => {
    dim.dimCargos.findUnique.mockResolvedValue({ ...r, tipoOrigen: null })
    await expect(
      svc.renovarPeriodoService('R-CPH-J-POF-00002', {
        periodoHasta: '2031-01-01',
        docRespaldo: 'D',
      }),
    ).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('listVencimientosService (dim)', () => {
  it('lista R vigentes con período y su ocupante', async () => {
    dim.dimCargos.findMany.mockResolvedValue([
      {
        codigoCargo: 'R-CPH-J-POF-00002',
        efector: 'HGAIP',
        literalPuestoLegacy: 'JEFE',
        dimTipoCargo: null,
        periodoHasta: new Date('2099-01-01'),
        periodoRenovado: false,
      },
    ])
    dim.dimActividadHechos.findMany.mockResolvedValue([
      { codigoCargo: 'R-CPH-J-POF-00002', cuil: 'A' },
    ])
    dim.dimPersonas.findMany.mockResolvedValue([{ cuil: 'A', apellidoNombre: 'A A' }])
    const r = await svc.listVencimientosService()
    expect(dim.dimCargos.findMany.mock.calls[0]![0].where).toMatchObject({
      estado: 'Vigente',
      tipoOrigen: { in: ['R', 'TTR'] },
      periodoHasta: { not: null },
    })
    expect(r[0]).toMatchObject({
      codigoCargo: 'R-CPH-J-POF-00002',
      hospitalSigla: 'HGAIP',
      ocupanteNombre: 'A A',
      periodoHasta: '2099-01-01',
      urgencia: 'ok',
      periodoRenovado: false,
    })
  })
})

describe('altaPorBajaService con retencion_de_cargo (dim)', () => {
  const altaBody = {
    codigoCargo: 'CPH-POF-00010',
    motivoConcurso: 'retencion_de_cargo' as const,
    fechaBaja: '2026-12-01',
    docRespaldatoria: 'EX-1',
  }
  it('crea el remplazante R- y el concurso va sobre ese cargo (el retenido no se recodifica)', async () => {
    dim.dimGestionables.findUnique.mockResolvedValue({ codigoRegistro: '37', tipoConcurso: 'CPH' })
    dim.dimConcurso.create.mockResolvedValue({ id: 'c1' })
    // el remplazante recién creado existe en dim_cargos para crearConcursoDimTx
    dim.dimCargos.findUnique
      .mockResolvedValueOnce(cargoBase)
      .mockResolvedValueOnce(null) // el R- todavía no existe
      .mockResolvedValueOnce({
        codigoCargo: 'R-CPH-POF-00010',
        efector: 'HGAIP',
        codigoRegistro: '37',
        tipoCargoid: 5,
        especialidadId: 9,
      })
    dim.dimCargos.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ ...data }),
    )
    await altaPorBajaService(altaBody)
    const nuevo = dim.dimCargos.create.mock.calls[0]![0].data.codigoCargo as string
    expect(nuevo).toBe('R-CPH-POF-00010')
    const concurso = dim.dimConcurso.create.mock.calls[0]![0].data
    expect(concurso).toMatchObject({
      motivoOrigen: 'retencion_de_cargo',
      codigoCargo: 'R-CPH-POF-00010',
    })
    expect(dim.dimConcurso.findFirst).not.toHaveBeenCalled()
  })
  it('400 sin documento de respaldo', async () => {
    await expect(
      altaPorBajaService({ ...altaBody, docRespaldatoria: undefined }),
    ).rejects.toMatchObject({ statusCode: 400 })
  })
})
