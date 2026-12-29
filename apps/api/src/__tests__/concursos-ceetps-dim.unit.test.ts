import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// =============================================================================
// Módulo Concursos CEETPS sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): GET con la
// forma del Sprint 27, designación (D2), listado y autorización de la etapa 1 (D5).
// Reemplaza las pruebas del módulo que leían concursos_ceetps / concursos.
// =============================================================================
let concurso: ReturnType<typeof concursoDim>
const prismaMock = vi.hoisted(() => ({
  dimConcurso: { findUnique: vi.fn(), update: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  dimConcursoCeetps: { update: vi.fn() },
  dimPersonas: { findUnique: vi.fn() },
  persona: { findUnique: vi.fn() },
  dimActividadHechos: { findFirst: vi.fn() },
  dimEfectores: { findUnique: vi.fn() },
  dimEtiquetaConcurso: { findMany: vi.fn() },
  $transaction: vi.fn(),
}))
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const crearNotificacion = vi.hoisted(() => vi.fn())
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion }))
const detalle = vi.hoisted(() => vi.fn())
vi.mock('../dominio/concursos/etapa1.service.js', () => ({ getConcursoDimDetalle: detalle }))

const { getConcursoCeetpsByIdService, designarConcursoCeetpsService, listConcursosCeetpsService } =
  await import('../modules/concursos-ceetps/concursos-ceetps.service.js')
const { concursosCeetpsQuerySchema } = await import('../modules/concursos-ceetps/concursos-ceetps.schema.js')

const CUIL = '27111111112'

beforeEach(() => {
  vi.clearAllMocks()
  concurso = concursoDim()
  prismaMock.dimConcurso.findUnique.mockImplementation(async () => concurso)
  prismaMock.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(prismaMock))
  prismaMock.dimEfectores.findUnique.mockResolvedValue({ sigla: 'HA', nombre: 'Hospital Argerich' })
  prismaMock.dimEtiquetaConcurso.findMany.mockResolvedValue([])
  prismaMock.persona.findUnique.mockResolvedValue(null)
  prismaMock.dimActividadHechos.findFirst.mockResolvedValue(null)
  prismaMock.dimPersonas.findUnique.mockResolvedValue({ apellidoNombre: 'PEREZ, ANA' })
  detalle.mockResolvedValue({
    eeConcurso: 'EX-2026-1',
    // El nombre del efector sale del detalle (antes se pedía aparte a dim_efectores).
    efectorRel: { sigla: 'HA', nombre: 'Hospital Argerich' },
    baja: { persona: null },
    puesto: { nombre: 'ENFERMERO' },
    cargo: null,
    especialidadConcurso: null,
    carrera: { litCodReg: 'CEETPS' },
  })
})

describe('GET /concursos-ceetps/:id — forma del Sprint 27 desde dim', () => {
  it('traduce ids, motivo, estado y relaciones a lo que lee el wizard', async () => {
    concurso = concursoDim({}, { dispoLlamado: 'DI-1' })
    const r = await getConcursoCeetpsByIdService('ce1')
    expect(r).toMatchObject({
      id: 'ce1',
      cargoId: 'ENF-00001',
      hospitalId: 'HA',
      estado: 'en_proceso',
      subEstado: 'DISPO_LLAMADO',
      expedienteConcurso: 'EX-2026-1',
      juradoCantTitulares: 2,
      hospital: { sigla: 'HA', nombre: 'Hospital Argerich' },
      escalafon: { nombre: 'CEETPS' },
      concurso: { motivoConcurso: 'alta_por_baja', cargo: { codigo: 'ENF-00001', literalPuesto: 'ENFERMERO' } },
    })
  })

  it('persona de la baja: solo si viene del rol de la baja, no del último ocupante del cargo', async () => {
    concurso = concursoDim({})
    detalle.mockResolvedValue({
      eeConcurso: 'EX-2026-1', puesto: { nombre: 'ENFERMERO' }, cargo: null, especialidadConcurso: null, carrera: { litCodReg: 'CEETPS' },
      baja: { persona: { cuil: '20111111112', apellidoNombre: 'PEREZ, ANA', fuente: 'ocupante' } },
    })
    expect((await getConcursoCeetpsByIdService('ce1')).concurso.persona).toBeNull()
    detalle.mockResolvedValue({
      eeConcurso: 'EX-2026-1', puesto: { nombre: 'ENFERMERO' }, cargo: null, especialidadConcurso: null, carrera: { litCodReg: 'CEETPS' },
      baja: { persona: { cuil: '20111111112', apellidoNombre: 'PEREZ, ANA', fuente: 'baja' } },
    })
    expect((await getConcursoCeetpsByIdService('ce1')).concurso.persona).toMatchObject({ cuil: '20111111112' })
  })

  it('D5: la autorización es de la etapa 1, el módulo no la gestiona (sin pendiente ni rechazo)', async () => {
    concurso = concursoDim({ motivoOrigen: 'nuevo_cargo' })
    const r = await getConcursoCeetpsByIdService('ce1')
    expect(r.autorizacionPendiente).toBeNull()
    expect(r.ultimaAutorizacionRechazada).toBeNull()
    expect(r.concurso.autorizadoAt).not.toBeNull() // pasado no_iniciado cuenta como autorizado
  })

  it('D5: cargo nuevo que sigue no_iniciado → sin autorizar', async () => {
    concurso = concursoDim({ motivoOrigen: 'nuevo_cargo', estado: 'no_iniciado', etapa: 1 }, { dispoLlamado: null })
    const r = await getConcursoCeetpsByIdService('ce1')
    expect(r.concurso.autorizadoAt).toBeNull()
    // aunque tenga puesto solicitado, como en el Sprint 27
    expect(r).toMatchObject({ estado: 'sin_autorizar', subEstado: 'EXP_CARATULADO' })
  })

  it('documentoOrigen: nuevo_cargo → creación con el expediente del concurso', async () => {
    concurso = concursoDim({ motivoOrigen: 'nuevo_cargo', eeBaja: null })
    const r = await getConcursoCeetpsByIdService('ce1')
    expect(r.documentoOrigen).toMatchObject({ tipo: 'creacion', valor: 'EX-2026-1' })
  })

  it('documentoOrigen: baja → expediente de la baja', async () => {
    concurso = concursoDim({ eeBaja: 'EX-BAJA-9' })
    const r = await getConcursoCeetpsByIdService('ce1')
    expect(r.documentoOrigen).toMatchObject({ tipo: 'baja', valor: 'EX-BAJA-9' })
  })

  it('D1: desierto, finalizado y suspendido se muestran con el estado del módulo', async () => {
    concurso = concursoDim({}, { subEstado: 'k-desierto' })
    expect((await getConcursoCeetpsByIdService('ce1')).estado).toBe('desierto')
    concurso = concursoDim({ estado: 'suspendido' })
    expect((await getConcursoCeetpsByIdService('ce1')).estado).toBe('finalizado')
  })

  it('404 si el id no es un concurso CEETPS', async () => {
    concurso = { ...concursoDim(), tipo: 'cph' }
    await expect(getConcursoCeetpsByIdService('ce1')).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('designarConcursoCeetpsService (D2)', () => {
  it('finaliza el concurso con su designado por CUIL y guarda la fecha de inicio, sin crear ocupación', async () => {
    concurso = concursoDim({ etapa: 5 }, { subEstado: 'h-dispo designacion' })
    await designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01', idSialRol: 'R-1' })
    expect(prismaMock.dimConcurso.update).toHaveBeenCalledWith({ where: { id: 'ce1' }, data: { estado: 'finalizado' } })
    expect(prismaMock.dimConcursoCeetps.update).toHaveBeenCalledWith({
      where: { concursoId: 'ce1' },
      data: {
        designadoRefCuil: CUIL,
        designadoRefNombre: 'PEREZ, ANA',
        designadoRefIdSialRol: 'R-1',
        designadoFechaDesde: new Date('2026-12-01'),
        personaDesignadaId: null,
        subEstado: 'i-designado',
      },
    })
    expect(crearNotificacion).toHaveBeenCalledTimes(1)
  })

  it('409 si el cargo ya tiene un ocupante abierto en dim', async () => {
    prismaMock.dimActividadHechos.findFirst.mockResolvedValue({ id: 'a1' })
    await expect(
      designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01' }),
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(prismaMock.dimConcurso.update).not.toHaveBeenCalled()
  })

  it('404 si la persona no está en dim_personas', async () => {
    prismaMock.dimPersonas.findUnique.mockResolvedValue(null)
    await expect(
      designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01' }),
    ).rejects.toMatchObject({ statusCode: 404 })
  })

  it('409 si ya está finalizado o desierto', async () => {
    concurso = concursoDim({ estado: 'finalizado' })
    await expect(designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01' })).rejects.toMatchObject({ statusCode: 409 })
    concurso = concursoDim({}, { subEstado: 'k-desierto' })
    await expect(designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('D5: 409 si el concurso sigue en la etapa 1 (antes: cargo nuevo sin autorizar)', async () => {
    concurso = concursoDim({ motivoOrigen: 'nuevo_cargo', estado: 'no_iniciado', etapa: 1 }, { subEstado: 'a-caratulado' })
    await expect(
      designarConcursoCeetpsService('ce1', { personaId: CUIL, fechaDesde: '2026-12-01' }),
    ).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('etapa 1') })
    expect(prismaMock.dimPersonas.findUnique).not.toHaveBeenCalled()
  })
})

describe('listado CEETPS (/concursos-ceetps)', () => {
  beforeEach(() => {
    prismaMock.dimConcurso.count.mockResolvedValue(0)
    prismaMock.dimConcurso.findMany.mockResolvedValue([])
  })

  it('excluye el cargo nuevo sin autorizar en count y findMany, junto con la búsqueda', async () => {
    await listConcursosCeetpsService(concursosCeetpsQuerySchema.parse({ search: 'x' }))
    for (const fn of [prismaMock.dimConcurso.count, prismaMock.dimConcurso.findMany]) {
      const where = fn.mock.calls[0]![0].where
      expect(where).toMatchObject({ tipo: 'ceetps', NOT: { motivoOrigen: 'nuevo_cargo', estado: 'no_iniciado' } })
      expect(where.OR).toBeDefined()
    }
  })

  it('devuelve las filas con la forma del módulo', async () => {
    prismaMock.dimConcurso.count.mockResolvedValue(1)
    prismaMock.dimConcurso.findMany.mockResolvedValue([{ ...concursoDim(), efectorRel: { sigla: 'HA', nombre: 'Hospital Argerich' } }])
    const r = await listConcursosCeetpsService(concursosCeetpsQuerySchema.parse({}))
    expect(r.meta).toMatchObject({ total: 1 })
    expect(r.data[0]).toMatchObject({ id: 'ce1', cargoId: 'ENF-00001', estado: 'en_proceso', hospital: { nombre: 'Hospital Argerich' } })
  })
})
