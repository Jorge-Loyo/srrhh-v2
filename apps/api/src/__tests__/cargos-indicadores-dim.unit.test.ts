import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../shared/prisma.js', () => ({
  prisma: {
    $queryRaw: h.query,
    dimCarreras: { findMany: vi.fn(async () => [{ codigoRegistro: '01', litCodReg: 'Médicos' }]) },
    hospital: { findUnique: vi.fn(async () => ({ sigla: 'HGADS' })) },
    codigoRegistro: { findUnique: vi.fn(async () => ({ codigo: '1' })) },
  },
}))

import { getCargosIndicadoresDimService } from '../modules/kpis/cargos-indicadores.dim.service.js'

const fila = (estado: string, sits: string[] | null, concurso: boolean, n: number) => ({ codigo_registro: '01', estado, sits, concurso, n })
const AHORA = new Date('2026-12-14T15:00:00Z')
const log = { error: vi.fn(), warn: vi.fn() }

beforeEach(() => {
  h.query.mockResolvedValue([
    fila('Vigente', ['activo'], false, 10),
    fila('Vigente', null, true, 3),
    fila('Vigente', null, false, 2),
    fila('En validación', null, false, 4),
    fila('No vigente', null, false, 50),
  ])
})

describe('getCargosIndicadoresDimService', () => {
  it('clasifica con los estados de dim_cargos; los no vigentes no suman', async () => {
    const r = await getCargosIndicadoresDimService({}, log, AHORA)
    const v = (id: 'total' | 'validacion' | 'vigente' | 'ocupado' | 'vacante' | 'concurso') => r.total.celdas[id].actual
    expect([v('total'), v('validacion'), v('vigente'), v('ocupado'), v('vacante'), v('concurso')]).toEqual([19, 4, 15, 10, 2, 3])
    expect(r.filas[0].etiqueta).toBe('01 — Médicos')
    expect(r.conciliacion.ok).toBe(true)
  })

  it('no inventa un mes anterior ni datos que las tablas nuevas no tienen', async () => {
    const r = await getCargosIndicadoresDimService({}, log, AHORA)
    expect(r.anterior).toMatchObject({ mes: '2026-11', disponible: false, motivoNoDisponible: 'las tablas nuevas no guardan el historial de estados' })
    expect(r.total.celdas.total.anterior).toBeNull()
    expect(r.noVigenteSinFecha).toBeNull()
    expect(r.tablas.flatMap((t) => t.columnas.map((c) => c.id))).not.toContain('personas_ref')
  })

  it('un mes pasado tampoco está disponible y no consulta', async () => {
    h.query.mockClear()
    const r = await getCargosIndicadoresDimService({ mes: '2026-10' }, log, AHORA)
    expect(r.actual.disponible).toBe(false)
    expect(h.query).not.toHaveBeenCalled()
  })

  it('traduce los filtros de pantalla a efector y código de registro', async () => {
    h.query.mockClear()
    await getCargosIndicadoresDimService({ hospitalId: 'a', codigoRegistroId: 'b' }, log, AHORA)
    expect(h.query.mock.calls[0][0].values).toEqual(expect.arrayContaining(['HGADS', '1']))
  })
})
