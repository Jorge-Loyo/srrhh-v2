import { describe, it, expect, vi, beforeEach } from 'vitest'

// Auditoría Sprint 31 S3 (G-J5): vencimientos y situación de revista de retenciones.
const prismaMock = {
  cargo: { findMany: vi.fn() },
  persona: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
const notificar = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/notificaciones/notificarSgrasv.js', () => ({ notificarSgrasvYHijos: notificar }))

const { diasRestantesHasta } = await import('../shared/diasRestantes.js')
const { esSituacionRetencion, esSituacionComision } = await import('../shared/situacionRevista.js')
const { materializarAlertasVencimiento } = await import('../modules/notificaciones/notificaciones.service.js')
const { listRetenidosService, listVencimientosService } = await import('../modules/retenciones/retenciones.service.js')

beforeEach(() => vi.clearAllMocks())

describe('diasRestantesHasta', () => {
  const venc = new Date('2026-12-18T00:00:00Z') // DATE guardado a medianoche UTC
  it('0 el mismo día del vencimiento aunque ya pasó la medianoche', () => {
    expect(diasRestantesHasta(venc, new Date('2026-12-18T15:30:00Z'))).toBe(0)
  })
  it('1 el día anterior y -1 el día posterior', () => {
    expect(diasRestantesHasta(venc, new Date('2026-12-17T23:59:00Z'))).toBe(1)
    expect(diasRestantesHasta(venc, new Date('2026-12-19T00:01:00Z'))).toBe(-1)
  })
})

describe('situación de revista', () => {
  it('reconoce retención con mayúsculas y tildes del padrón', () => {
    expect(esSituacionRetencion('retencion de cargo')).toBe(true)
    expect(esSituacionRetencion('Retención de Cargo ')).toBe(true)
    expect(esSituacionRetencion('activo')).toBe(false)
    expect(esSituacionRetencion(null)).toBe(false)
    expect(esSituacionComision('Comisión')).toBe(true)
  })
})

describe('materializarAlertasVencimiento', () => {
  it('incluye cargos remplazantes R (los únicos que se generan hoy), no solo TTR', async () => {
    prismaMock.cargo.findMany.mockResolvedValue([])
    await materializarAlertasVencimiento()
    const where = prismaMock.cargo.findMany.mock.calls[0]![0].where
    expect(where.tipoOrigen).toEqual({ in: ['R', 'TTR'] })
  })

  it('el día del vencimiento notifica "vence hoy" (0d)', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:00:00Z'))
    prismaMock.cargo.findMany.mockResolvedValue([
      { id: 'c1', codigo: 'R-CPH-J-000001', literalPuesto: 'JEFE', periodoHasta: new Date('2026-12-18T00:00:00Z'), hospital: { sigla: 'HGA' } },
    ])
    await materializarAlertasVencimiento()
    vi.useRealTimers()
    const keys = notificar.mock.calls.map((c) => c[0].origenKey)
    expect(keys).toEqual(['vencimiento_ttr:c1:90d', 'vencimiento_ttr:c1:30d', 'vencimiento_ttr:c1:0d'])
    expect(notificar.mock.calls[2]![0].mensaje).toContain('vence hoy')
  })
})

describe('listVencimientosService', () => {
  it('el día del vencimiento da 0 días y urgencia crítica (no vencido)', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:00:00Z'))
    prismaMock.cargo.findMany.mockResolvedValue([
      { id: 'c1', codigo: 'R-1', literalPuesto: 'J', periodoHasta: new Date('2026-12-18T00:00:00Z'), periodoRenovado: false, hospital: { sigla: 'HGA' }, ocupaciones: [] },
    ])
    const [v] = await listVencimientosService()
    vi.useRealTimers()
    expect(v!.diasRestantes).toBe(0)
    expect(v!.urgencia).toBe('critico')
  })
})

describe('listRetenidosService', () => {
  it('una ocupación con "Retencion de Cargo" (casing del padrón) cuenta como retenida', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ persona_id: 'p1' }])
    const cargo = (id: string) => ({
      id, codigo: `CPH-POF-${id}`, literalPuesto: 'MEDICO', tipoOrigen: null, periodoDesde: null, periodoHasta: null,
      hospital: { sigla: 'HGA', nombre: 'HGA' }, escalafon: { nombre: 'CPH' },
    })
    prismaMock.persona.findMany.mockResolvedValue([{
      id: 'p1', apellidoNombre: 'X', cuil: '20',
      ocupaciones: [
        { id: 'o1', situacionRevista: 'Retencion de Cargo', srDocRespaldo: null, cargoHastaFecha: null, cargoDesdeFecha: null, cargo: cargo('a') },
        { id: 'o2', situacionRevista: 'Activo', srDocRespaldo: null, cargoHastaFecha: null, cargoDesdeFecha: null, cargo: cargo('b') },
      ],
    }])
    const [r] = await listRetenidosService()
    expect(r!.retenidos.map((x) => x.id)).toEqual(['a'])
    expect(r!.cargosActuales.map((x) => x.id)).toEqual(['b'])
  })
})
