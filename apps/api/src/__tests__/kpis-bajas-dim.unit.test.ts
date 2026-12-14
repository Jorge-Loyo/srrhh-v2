import { describe, it, expect, vi } from 'vitest'

const h = vi.hoisted(() => ({
  contar: vi.fn(async () => ({ conCargo: 7, sinCargo: 3, porCarrera: [{ codigoRegistro: '01', total: 5 }, { codigoRegistro: null, total: 2 }] })),
}))
vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimCarreras: { findMany: vi.fn(async () => [{ codigoRegistro: '01', litCodReg: 'Médicos' }]) },
    hospital: { findUnique: vi.fn(async () => ({ sigla: 'HGADS' })) },
  },
}))
vi.mock('../modules/dim-incidencias/dim-incidencias.service.js', () => ({
  contarBajasSinConcursoService: h.contar,
  getBajasSinConcursoService: vi.fn(),
}))

import { getKpisBajasService } from '../modules/kpis/kpis.service.js'

describe('getKpisBajasService', () => {
  it('cuenta con el criterio de la pestaña Bajas sin concurso y nombra la carrera', async () => {
    const r = await getKpisBajasService({})
    expect(r).toEqual({
      bajasSinConcurso: 7,
      bajasSinCargo: 3,
      porEscalafon: [{ escalafon: 'Médicos', total: 5 }, { escalafon: 'Sin carrera', total: 2 }],
    })
  })

  it('el filtro por hospital llega como sigla del efector', async () => {
    await getKpisBajasService({ hospitalId: '11111111-1111-1111-1111-111111111111' })
    expect(h.contar).toHaveBeenLastCalledWith(expect.objectContaining({ efector: 'HGADS' }))
  })
})
