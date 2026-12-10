import { describe, it, expect, vi, beforeEach } from 'vitest'
// =============================================================================
// Pestaña "Nuevos cargos" (/cargos/nuevos-cargos) sobre dim_*: concursos que nacieron de un alta de
// cargo (dim_concurso.motivo_origen = 'nuevo_cargo'), agrupados por el expediente del alta, con su avance.
// Aparte, los cargos creados por un alta aprobada que no tienen concurso. El mock expone SOLO modelos dim*.
// =============================================================================
const dimConcurso = { findMany: vi.fn() }
const dimCarreras = { findMany: vi.fn() }
const dimSolicitudAlta = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn() }
const dimGestionables = { findMany: vi.fn() }
const LEGACY = ['concursoCph', 'concursoCeetps', 'cargo', 'concurso']
const prismaMock = new Proxy({ dimConcurso, dimCarreras, dimSolicitudAlta, dimCargos, dimGestionables } as Record<string, unknown>, {
  get(target, prop: string) {
    if (LEGACY.includes(prop)) throw new Error(`acceso a modelo legacy: ${prop}`)
    return target[prop]
  },
})
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { invalidarCacheGestionables } = await import('../modules/carga-semanal/procesadores/gestionables.js')
const { listNuevosCargosService, agruparNuevosCargos } = await import('../modules/cargos/nuevos-cargos.service.js')

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- query parcial de test
const query = (o: Record<string, unknown> = {}) => o as any
function concurso(n: number, over: Record<string, unknown> = {}) {
  return {
    id: `con-${n}`, tipo: 'cph', estado: 'no_iniciado', etapa: 1, eeCreacion: 'EX-ALTA-1', eeConcurso: null,
    efector: 'HGACD', codigoRegistro: '37', codigoCargo: `CPH-P-0000${n}`, createdAt: new Date(`2026-12-0${n}T10:00:00Z`),
    efectorRel: { sigla: 'HGACD' }, tipoCargo: { nombre: 'medico de planta' }, especialidad: { nombre: 'clinica' },
    cph: { subEstado: 'vacante' }, ceetps: null, etiquetas: [],
    ...over,
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  invalidarCacheGestionables()
  dimConcurso.findMany.mockResolvedValue([])
  dimCarreras.findMany.mockResolvedValue([{ codigoRegistro: '37', litCodReg: 'Nueva Carrera Profesional Hospitalaria' }])
  dimSolicitudAlta.findMany.mockResolvedValue([])
  dimCargos.findMany.mockResolvedValue([])
  dimGestionables.findMany.mockResolvedValue([{ codigoRegistro: '37', tipoConcurso: 'CPH', regimenOverride: null }])
})

describe('listNuevosCargosService (dim)', () => {
  it('lista los concursos nuevo_cargo de todos los estados (para seguir el avance) y aplica los filtros', async () => {
    await listNuevosCargosService(query({ efector: 'HGACD', tipo: 'cph', search: 'EX-ALTA' }))
    const where = dimConcurso.findMany.mock.calls[0]![0].where
    expect(where).toMatchObject({ motivoOrigen: 'nuevo_cargo', efector: 'HGACD', tipo: 'cph' })
    expect(where.estado).toBeUndefined()
    expect(where.OR).toEqual(expect.arrayContaining([{ eeCreacion: { contains: 'EX-ALTA', mode: 'insensitive' } }]))
  })
  it('agrupa por el expediente del alta y devuelve el avance de cada concurso', async () => {
    dimConcurso.findMany.mockResolvedValue([
      concurso(1),
      concurso(2, { estado: 'activo', etapa: 3, eeConcurso: 'EX-CONC-2', cph: { subEstado: 'd-examen publicado' } }),
      concurso(3, { eeCreacion: 'EX-ALTA-2', tipo: 'ceetps', cph: null, ceetps: { subEstado: 'a-caratulado' } }),
    ])
    const r = await listNuevosCargosService(query())
    expect(r.meta).toMatchObject({ total: 3, grupos: 2 })
    const g1 = r.data.find((g) => g.expediente === 'EX-ALTA-1')!
    expect(g1.items.map((i) => [i.cargo.codigo, i.etapa, i.subEstado])).toEqual([
      ['CPH-P-00001', 1, 'vacante'],
      ['CPH-P-00002', 3, 'd-examen publicado'],
    ])
    expect(g1.items[0]).toMatchObject({ detalleId: 'con-1', carrera: 'Nueva Carrera Profesional Hospitalaria', hospital: { sigla: 'HGACD' } })
    expect(r.data.find((g) => g.expediente === 'EX-ALTA-2')!.items[0]).toMatchObject({ tipo: 'ceetps', subEstado: 'a-caratulado' })
  })
  it('cargos de un alta aprobada sin concurso: sin_tipo si la carrera no se concursa', async () => {
    dimSolicitudAlta.findMany.mockResolvedValue([{ expediente: 'EX-ALTA-9', createdAt: new Date('2026-12-01'), cargosCreadosCodigos: ['AS-00001', 'CPH-P-00009'] }])
    dimConcurso.findMany
      .mockResolvedValueOnce([])                                 // concursos nuevo_cargo
      .mockResolvedValueOnce([{ codigoCargo: 'CPH-P-00009' }])   // cargos del alta que sí tienen concurso
    dimCargos.findMany.mockResolvedValue([
      { codigoCargo: 'AS-00001', codigoRegistro: '25', efector: 'DGAYDRH', literalPuestoLegacy: 'director', especialidadLegacy: null, dimTipoCargo: null, dimEspecialidad: null },
    ])
    const r = await listNuevosCargosService(query())
    expect(dimCargos.findMany.mock.calls[0]![0].where.codigoCargo).toEqual({ in: ['AS-00001'] })
    expect(r.sinConcurso).toEqual([expect.objectContaining({ codigo: 'AS-00001', motivo: 'sin_tipo', expediente: 'EX-ALTA-9' })])
  })
  it('agruparNuevosCargos: grupo más reciente primero y sin expediente en un grupo propio', () => {
    const item = (id: string, expediente: string | null, fechaAlta: string, codigo: string) =>
      ({ concursoId: id, detalleId: id, tipo: 'cph', expediente, hospital: null, puesto: null, especialidad: null,
         carrera: null, cargo: { id, codigo, idSial: null }, fechaAlta }) as never
    const grupos = agruparNuevosCargos([
      item('a', 'EX-1', '2026-11-01T00:00:00.000Z', 'B'),
      item('b', 'EX-1', '2026-11-01T00:00:00.000Z', 'A'),
      item('c', null, '2026-11-05T00:00:00.000Z', 'C'),
    ])
    expect(grupos.map((g) => g.expediente)).toEqual([null, 'EX-1'])
    expect(grupos[1]!.items.map((i) => i.cargo.codigo)).toEqual(['A', 'B'])
  })
})
