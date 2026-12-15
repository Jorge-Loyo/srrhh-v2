import { describe, it, expect, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const { planificarDesignadosOcupanCargo, aplicarDesignadosOcupanCargo } = await import('../modules/carga-semanal/procesadores/designadoOcupaCargo.js')
const db = (filas: unknown[], afectadas = 1) => ({ $queryRaw: vi.fn().mockResolvedValue(filas), $executeRaw: vi.fn().mockResolvedValue(afectadas) })
describe('el designado ocupa el cargo del concurso', () => {
  it('la regla exige cargo libre, mismo efector y carrera, actividad sin código y nueva', async () => {
    const d = db([])
    await planificarDesignadosOcupanCargo(d as never)
    const sql = d.$queryRaw.mock.calls[0][0].strings.join('?')
    expect(sql).toContain("c.estado::text <> 'suspendido'")
    expect(sql).toContain('o.fecha_hasta IS NULL')
    expect(sql).toContain('a.codigo_cargo IS NULL')
    expect(sql).toContain('a.fecha_desde >= d.desde')
    expect(sql).toContain('p.efector = d.efector')
    expect(sql).toContain("ltrim(p.codigo_registro, '0') = d.cr")
  })
  it('dos concursos sobre el mismo cargo: no se asigna ninguno', async () => {
    const plan = await planificarDesignadosOcupanCargo(db([
      { concurso_id: 'c1', codigo_cargo: 'CPH-P-1', actividad_id: 1, id_sial_rol: 'R1' },
      { concurso_id: 'c2', codigo_cargo: 'CPH-P-1', actividad_id: 2, id_sial_rol: 'R2' },
      { concurso_id: 'c3', codigo_cargo: 'CPH-P-2', actividad_id: 3, id_sial_rol: 'R3' },
    ]) as never)
    expect(plan.map((p) => p.concursoId)).toEqual(['c3'])
  })
  it('aplicar: actividad, cargo Ocupado, concurso finalizado e incidencia resuelta', async () => {
    const d = db([])
    const n = await aplicarDesignadosOcupanCargo([{ concursoId: 'c3', codigoCargo: 'CPH-P-2', actividadId: 3, idSialRol: 'R3' }], d as never)
    expect(n).toBe(1)
    const sqls = d.$executeRaw.mock.calls.map((c) => c[0].strings.join('?'))
    expect(sqls[0]).toContain('UPDATE dim_actividad_hechos')
    expect(sqls[1]).toContain("sub_estado = 'Ocupado'")
    expect(sqls[2]).toContain("estado = 'finalizado'")
    expect(sqls[4]).toContain("estado = 'resuelta'")
  })
  it('CEETPS: al finalizar deja el sub-estado en i-designado, como la designación manual', async () => {
    const d = db([])
    await aplicarDesignadosOcupanCargo([{ concursoId: 'c4', codigoCargo: 'ENF-1', actividadId: 4, idSialRol: 'R4' }], d as never)
    const sqls = d.$executeRaw.mock.calls.map((c) => c[0].strings.join('?'))
    const sub = sqls.find((s) => s.includes('UPDATE dim_concurso_ceetps'))
    expect(sub).toContain("sub_estado = 'i-designado'")
    expect(sub).toContain('concurso_id =')
  })
  it('si la actividad ya no está libre, no toca nada más', async () => {
    const d = db([], 0)
    expect(await aplicarDesignadosOcupanCargo([{ concursoId: 'c', codigoCargo: 'X', actividadId: 1, idSialRol: 'R' }], d as never)).toBe(0)
    expect(d.$executeRaw).toHaveBeenCalledTimes(1)
  })
})
