import { describe, it, expect, vi, beforeEach } from 'vitest'

// Gestiones de concurso: el mock expone SOLO modelos dim*; cualquier acceso a un modelo legacy lanza.
const dim = {
  dimGestionConcurso: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  dimConcurso: { findUnique: vi.fn(), findMany: vi.fn(async () => []) },
  dimPuestos: { findUnique: vi.fn(async () => null) },
  dimCargos: { findUnique: vi.fn<(...args: any[]) => any>(async () => null) },
  dimActividadHechos: { findFirst: vi.fn() },
  dimPersonas: { findUnique: vi.fn() },
  dimConcursoDocumento: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
const LEGACY = ['baja', 'cargo', 'concurso', 'concursoCph', 'ocupacion', 'persona', 'hospital', 'codigoRegistro']
const prismaMock: Record<string, unknown> = new Proxy(dim as Record<string, unknown>, {
  get(target, prop: string) {
    if (LEGACY.includes(prop)) throw new Error(`acceso a modelo legacy: ${prop}`)
    return target[prop]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const generarPdf = vi.hoisted(() => vi.fn())
vi.mock('../dominio/solicitudes/pdf.js', () => ({
  generarPdfGrupoSolicitudesAltaService: generarPdf,
}))

const {
  listGestionesConcursoService,
  getGestionDocumentosService,
  getGestionDocumentoSolicitudService,
} = await import('../modules/dim-gestiones-concurso/dim-gestiones-concurso.service.js')
const { dimGestionesConcursoRoutes } = await import('../modules/dim-gestiones-concurso/dim-gestiones-concurso.routes.js')

const ID = '11111111-1111-4111-8111-111111111111'

function gestion(over: Record<string, unknown> = {}) {
  return {
    id: ID, createdAt: new Date('2026-12-01'), tipo: 'alta_por_baja', documentoOrigen: 'EX-1',
    codigoCargo: 'CPH-00010', puesto: 'Médico de planta', especialidad: 'Cardiología',
    efector: 'HGAIP', codigoRegistro: '37', cantidad: 1, concursoId: 'c1', solicitudAltaId: null,
    efectorRel: { sigla: 'HGAIP', nombre: 'Hospital' }, carrera: { litCodReg: 'CPH' },
    concurso: { id: 'c1', estado: 'autorizado', cph: { fechaAutorizacion: new Date('2026-12-03') }, ceetps: null },
    solicitudAlta: null,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  dim.$queryRaw.mockResolvedValue([])
  dim.dimConcursoDocumento.findMany.mockResolvedValue([])
  dim.dimGestionConcurso.count.mockResolvedValue(0)
  dim.dimGestionConcurso.findMany.mockResolvedValue([])
})

describe('listGestionesConcursoService', () => {
  it('con la tabla vacía devuelve rows []', async () => {
    const r = await listGestionesConcursoService({ page: 1, limit: 50 })
    expect(r).toEqual({ rows: [], total: 0, page: 1, limit: 50, pages: 1 })
    expect(dim.dimGestionConcurso.findMany.mock.calls[0]![0].orderBy).toEqual({ createdAt: 'desc' })
  })

  it('arma el where con efector, carrera y tipo', async () => {
    await listGestionesConcursoService({ page: 2, limit: 10, efector: 'HGAIP', codigoRegistro: '37', tipo: 'ampliacion' })
    const args = dim.dimGestionConcurso.findMany.mock.calls[0]![0]
    expect(args.where).toEqual({ efector: 'HGAIP', codigoRegistro: '37', tipo: 'ampliacion' })
    expect(args.skip).toBe(10)
    expect(args.take).toBe(10)
  })

  it('traduce el estado de concurso y el de solicitud a where', async () => {
    await listGestionesConcursoService({ page: 1, limit: 50, estado: 'activo' })
    expect(dim.dimGestionConcurso.findMany.mock.calls[0]![0].where).toEqual({ concurso: { is: { estado: 'activo' } } })
    await listGestionesConcursoService({ page: 1, limit: 50, estado: 'autorizada_director' })
    expect(dim.dimGestionConcurso.findMany.mock.calls[1]![0].where).toEqual({
      concursoId: null, solicitudAlta: { is: { estado: 'pendiente' } },
    })
    await listGestionesConcursoService({ page: 1, limit: 50, estado: 'rechazada' })
    expect(dim.dimGestionConcurso.findMany.mock.calls[2]![0].where).toEqual({
      concursoId: null, solicitudAlta: { is: { estado: 'rechazada' } },
    })
  })

  it('el estado de una ampliación sin concurso sale de la solicitud', async () => {
    dim.dimGestionConcurso.count.mockResolvedValue(1)
    dim.dimGestionConcurso.findMany.mockResolvedValue([
      gestion({ tipo: 'ampliacion', concursoId: null, concurso: null, solicitudAlta: { estado: 'pendiente', expediente: 'EX-9' } }),
    ])
    const { rows } = await listGestionesConcursoService({ page: 1, limit: 50 })
    expect(rows[0]).toMatchObject({ estado: 'autorizada_director', expediente: 'EX-9', concurso: null, tieneAutorizacion: true })
  })

  it('con concurso el estado es el del concurso y la autorización sale de la fecha', async () => {
    dim.dimGestionConcurso.count.mockResolvedValue(1)
    dim.dimGestionConcurso.findMany.mockResolvedValue([gestion()])
    const { rows } = await listGestionesConcursoService({ page: 1, limit: 50 })
    expect(rows[0]).toMatchObject({
      estado: 'autorizado', tieneAutorizacion: true, concurso: { id: 'c1', estado: 'autorizado' },
      efector: { sigla: 'HGAIP', nombre: 'Hospital' }, carrera: { litCodReg: 'CPH' },
    })
  })
  it('tilde de Baja SIAL: sale del puesto de la última actividad del cargo', async () => {
    dim.dimGestionConcurso.count.mockResolvedValue(2)
    dim.dimGestionConcurso.findMany.mockResolvedValue([gestion(), gestion({ id: 'g2', tipo: 'cobertura_dotacion', codigoCargo: 'CPH-00011' })])
    dim.$queryRaw.mockResolvedValue([{ codigo_cargo: 'CPH-00010', bajas_exist: new Date('2026-12-06') }])
    const { rows } = await listGestionesConcursoService({ page: 1, limit: 50 })
    expect(rows[0]!.enBajaSial).toBe(true)
    expect(rows[1]!.enBajaSial).toBeNull()
  })
})

describe('getGestionDocumentosService', () => {
  const concurso = {
    id: 'c1', tipo: 'cph', motivoOrigen: 'alta_por_baja', codigoRegistro: '37', codigoCargo: 'CPH-00010',
    eeBaja: 'EX-BAJA', eeConcurso: 'EX-CONC', tipoBaja: 'Renuncia', partidaPresupuestaria: '1234',
    efectorRel: { sigla: 'HGAIP', nombre: 'Hospital' }, tipoCargo: { nombre: 'Médico' }, especialidad: { nombre: 'Cardio' },
    cph: {
      fechaBaja: new Date('2026-12-01'), fechaAutorizacion: new Date('2026-12-03'),
      puestoSolicitado: 'Médico solic.', especialidadSolicitada: 'Clínica',
    },
    ceetps: null,
  }

  it('arma el DTO desde dim_* con el último ocupante', async () => {
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion())
    dim.dimConcurso.findUnique.mockResolvedValue(concurso)
    dim.dimActividadHechos.findFirst.mockResolvedValue({ cuil: '20111111112' })
    dim.dimPersonas.findUnique.mockResolvedValue({ cuil: '20111111112', apellidoNombre: 'PEREZ JUAN' })
    const dto = await getGestionDocumentosService(ID)
    expect(dto).toMatchObject({
      concursoTipo: 'cph', motivoOrigen: 'alta_por_baja', codigoRegistro: '37',
      puesto: 'Médico de planta', especialidad: 'Cardiología',
      puestoSolicitado: 'Médico solic.', especialidadSolicitada: 'Clínica',
      persona: { cuil: '20111111112', apellidoNombre: 'PEREZ JUAN' },
      eeBaja: 'EX-BAJA', tipoBaja: 'Renuncia', partidaPresupuestaria: '1234', eeConcurso: 'EX-CONC',
      cantidadCargos: 1, esSuplente: false, esJefatura: false, tieneAutorizacion: true,
    })
  })

  it('persona null sin actividad y tieneAutorizacion false sin fecha; detecta suplente y jefatura', async () => {
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ puesto: 'Suplente de Guardia' }))
    dim.dimConcurso.findUnique.mockResolvedValue({ ...concurso, cph: { ...concurso.cph, fechaAutorizacion: null } })
    dim.dimActividadHechos.findFirst.mockResolvedValue(null)
    const dto = await getGestionDocumentosService(ID)
    expect(dto).toMatchObject({ persona: null, tieneAutorizacion: false, esSuplente: true, esJefatura: false })
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ puesto: 'Jefe de Departamento' }))
    expect(await getGestionDocumentosService(ID)).toMatchObject({ esSuplente: false, esJefatura: true })
  })

  it('retención: la persona es el ocupante del cargo retenido que apunta el reemplazante R-', async () => {
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion())
    dim.dimConcurso.findUnique.mockResolvedValue({ ...concurso, codigoCargo: 'R-CPH-P-02721', idSialRolBaja: null })
    dim.dimCargos.findUnique.mockResolvedValue({ cargoRetenidoCodigo: 'CPH-P-02721' })
    dim.dimActividadHechos.findFirst.mockImplementation(async (q: { where: { codigoCargo?: string } }) => (q.where.codigoCargo === 'CPH-P-02721' ? { cuil: '23331035564' } : null))
    dim.dimPersonas.findUnique.mockResolvedValue({ cuil: '23331035564', apellidoNombre: 'Pérez Ana' })
    const dto = await getGestionDocumentosService(ID)
    expect(dto.persona).toEqual({ cuil: '23331035564', apellidoNombre: 'Pérez Ana' })
  })

  it('404 si no existe y 409 si es ampliación', async () => {
    dim.dimGestionConcurso.findUnique.mockResolvedValue(null)
    await expect(getGestionDocumentosService(ID)).rejects.toMatchObject({ statusCode: 404 })
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ tipo: 'ampliacion' }))
    await expect(getGestionDocumentosService(ID)).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('documento-solicitud', () => {
  it('servicio: 409 sin expediente, PDF con expediente', async () => {
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ tipo: 'ampliacion', solicitudAlta: { expediente: null } }))
    await expect(getGestionDocumentoSolicitudService(ID)).rejects.toMatchObject({ statusCode: 409 })
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ tipo: 'ampliacion', solicitudAlta: { expediente: 'EX-9' } }))
    generarPdf.mockResolvedValue({ buffer: Buffer.from('%PDF-1'), filename: 'cargos_EX-9.pdf' })
    await getGestionDocumentoSolicitudService(ID)
    expect(generarPdf).toHaveBeenCalledWith('EX-9')
  })

  it('ruta: responde application/pdf', async () => {
    const handlers: Record<string, (req: unknown, reply: unknown) => Promise<unknown>> = {}
    const app = {
      addHook: vi.fn(),
      get: (path: string, _opts: unknown, h: (req: unknown, reply: unknown) => Promise<unknown>) => { handlers[path] = h },
      put: vi.fn(),
      delete: vi.fn(),
    }
    await dimGestionesConcursoRoutes(app as never)
    dim.dimGestionConcurso.findUnique.mockResolvedValue(gestion({ tipo: 'ampliacion', solicitudAlta: { expediente: 'EX-9' } }))
    generarPdf.mockResolvedValue({ buffer: Buffer.from('%PDF-1'), filename: 'cargos_EX-9.pdf' })
    const headers: Record<string, string> = {}
    const reply = { header: (k: string, v: string) => { headers[k] = v }, send: vi.fn((x: unknown) => x) }
    await handlers['/:id/documento-solicitud']!({ params: { id: ID } }, reply)
    expect(headers['Content-Type']).toBe('application/pdf')
    expect(headers['Content-Disposition']).toContain('cargos_EX-9.pdf')
    expect(Buffer.isBuffer(reply.send.mock.calls[0]![0])).toBe(true)
  })
})
