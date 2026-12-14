import { describe, it, expect, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const j = await import('../modules/carga-semanal/procesadores/jefaturas.js')
const db = (filas: unknown[] = [], afectadas = 1) => ({ $queryRaw: vi.fn().mockResolvedValue(filas), $executeRaw: vi.fn().mockResolvedValue(afectadas) })
const sqlDe = (m: ReturnType<typeof vi.fn>, i: number) => (m.mock.calls[i][0].strings as string[]).join('?')
describe('jefaturas ENF-J / TEC-J / SGAII-J', () => {
  it('toma: puesto con JCAT en su cargo base y la jefatura libre de la misma repartición y familia', async () => {
    const d = db()
    await j.planificarTomasDeJefatura(d as never)
    const sql = sqlDe(d.$queryRaw, 0)
    expect(sql).toContain("NULLIF(NULLIF(trim(p.jcat), ''), '0') IS NOT NULL")
    expect(sql).toContain('l.cod_rep = p.cod_rep')
    expect(sql).toContain("split_part(l.codigo_cargo, '-', 1) = split_part(a.codigo_cargo, '-', 1)")
    expect(sql).toContain('n_act = 1 AND n_jef = 1')
  })
  it('aplicar toma: la actividad pasa a la jefatura, se vincula el base y los dos quedan Ocupados', async () => {
    const d = db()
    expect(await j.aplicarTomasDeJefatura([{ actividadId: 1, idSialRol: 'R-1', codigoBase: 'ENF-00001', codigoJefatura: 'ENF-J-00001' }], d as never)).toBe(1)
    const sqls = d.$executeRaw.mock.calls.map((c) => (c[0].strings as string[]).join('?'))
    expect(sqls[0]).toContain('UPDATE dim_actividad_hechos SET codigo_cargo')
    expect(sqls[1]).toContain('DELETE FROM dim_ceetps_jefatura_base')
    expect(sqls[2]).toContain('INSERT INTO dim_ceetps_jefatura_base')
    expect(sqls[3]).toContain("sub_estado = 'Ocupado'")
  })
  it('si la actividad ya no está en el base, no toca nada más', async () => {
    const d = db([], 0)
    expect(await j.aplicarTomasDeJefatura([{ actividadId: 1, idSialRol: 'R', codigoBase: 'ENF-1', codigoJefatura: 'ENF-J-1' }], d as never)).toBe(0)
    expect(d.$executeRaw).toHaveBeenCalledTimes(1)
  })
  it('liberar: base Vacante, jefatura Vacante, sin vínculo e incidencia de baja con el código del base', async () => {
    const d = { $queryRaw: vi.fn().mockResolvedValue([{ n: 0 }]), $executeRaw: vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValue(1) }
    await j.aplicarBasesLiberadas([{
      codigoJefatura: 'ENF-J-1', codigoBase: 'ENF-1', idSialRol: 'R-1', cuil: '27000000001', efector: 'HBU',
      codigoRegistro: '87', literalPuesto: 'licenciado en enfermeria', especialidad: 'enfermeria', conBaja: true, baseOcupada: false,
    }], '00000000-0000-0000-0000-000000000000', d as never)
    const sqls = d.$executeRaw.mock.calls.map((c) => (c[0].strings as string[]).join('?'))
    expect(sqls[0]).toContain('codigo_cargo_base')
    expect(sqls[1]).toContain("sub_estado = 'Vacante'")
    expect(sqls[1]).toContain("'En validación'")
    expect(sqls[2]).toContain("sub_estado = 'Vacante'")
    expect(sqls[3]).toContain('DELETE FROM dim_ceetps_jefatura_base')
    expect(sqls[5]).toContain('INSERT INTO dim_incidencias')
  })
  it('liberar sin baja (salió del padrón): no crea incidencia', async () => {
    const d = db()
    await j.aplicarBasesLiberadas([{
      codigoJefatura: 'ENF-J-1', codigoBase: 'ENF-1', idSialRol: 'R-1', cuil: null, efector: 'HBU',
      codigoRegistro: '87', literalPuesto: 'x', especialidad: null, conBaja: false, baseOcupada: false,
    }], 's', d as never)
    expect(d.$executeRaw).toHaveBeenCalledTimes(4)
    expect(d.$queryRaw).not.toHaveBeenCalled()
  })
})
describe('jefaturas: crear lo que falta y desvincular', () => {
  it('el jefe sin jefatura en su repartición: se crea la jefatura de su familia y toma la actividad', async () => {
    const d = { $queryRaw: vi.fn().mockResolvedValue([{ max: 41 }]), $executeRaw: vi.fn().mockResolvedValue(1) }
    const creadas = await j.aplicarJefaturasACrear([{ actividadId: 7, idSialRol: 'R-7', codigoOrigen: 'TEC-00764', familia: 'TEC' }], d as never)
    expect(creadas).toEqual(['TEC-J-00042'])
    expect((d.$executeRaw.mock.calls[0][0].strings as string[]).join('?')).toContain('INSERT INTO dim_cargos')
  })
  it('la jefatura ocupada sin base: se crea el base y se vincula', async () => {
    const d = { $queryRaw: vi.fn().mockResolvedValue([{ max: 9 }]), $executeRaw: vi.fn().mockResolvedValue(1) }
    expect(await j.aplicarBasesACrear([{ actividadId: 1, idSialRol: 'R-1', codigoOrigen: 'ENF-J-00842', familia: 'ENF' }], d as never)).toEqual(['ENF-00010'])
    const sqls = d.$executeRaw.mock.calls.map((c) => (c[0].strings as string[]).join('?'))
    expect(sqls[2]).toContain('INSERT INTO dim_ceetps_jefatura_base')
  })
  it('liberar con el base ocupado por su propia actividad: solo desvincula y la jefatura queda Vacante', async () => {
    const d = db()
    await j.aplicarBasesLiberadas([{
      codigoJefatura: 'ENF-J-1', codigoBase: 'ENF-1', idSialRol: 'R', cuil: null, efector: 'HBU', codigoRegistro: '87',
      literalPuesto: 'x', especialidad: null, conBaja: true, baseOcupada: true,
    }], 's', d as never)
    expect(d.$executeRaw).toHaveBeenCalledTimes(3)
  })
})
