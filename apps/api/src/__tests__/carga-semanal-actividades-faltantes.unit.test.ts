import { describe, it, expect, vi } from 'vitest'
vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const mapeo = new Map<string, string>()
vi.mock('../modules/carga-semanal/procesadores/mapeo-msgc.js', () => ({ codigosMapeoPorRol: vi.fn(async () => mapeo) }))
vi.mock('../modules/carga-semanal/procesadores/gestionables.js', () => ({
  clasificarGestionablesBulk: vi.fn(async (items: { id: string; codigoRegistro: string | null }[]) =>
    new Map(items.map((i) => [i.id, i.codigoRegistro === '37' ? 'CPH' : null]))),
}))
const { planificarActividadesFaltantes, abrirActividadesFaltantes } =
  await import('../modules/carga-semanal/procesadores/actividades-faltantes.js')

type Act = { idSialRol: string; codigoCargo: string | null; fechaDesde: Date; fechaHasta: Date | null; id: number }
const justificados = new Set<string>()
function fakeDb(acts: Act[]) {
  const $queryRaw = vi.fn(async (q: { sql: string; values: unknown[] }) => {
    if (q.sql.includes('doc_respald_alta')) {
      return (q.values[0] as string[]).map((id) => ({ id, doc: justificados.has(id) ? 'RES/1/MSGC/2026' : null, doc_col: justificados.has(id) ? 'doc_respald_alta' : null, concurso: null }))
    }
    const por = new Map<string, { id_sial_rol: string; total: number; mismo_dia: number }>()
    for (const a of acts) {
      const e = por.get(a.idSialRol) ?? { id_sial_rol: a.idSialRol, total: 0, mismo_dia: 0 }
      e.total++
      if (a.fechaHasta && a.fechaHasta.getTime() === a.fechaDesde.getTime()) e.mismo_dia++
      por.set(a.idSialRol, e)
    }
    return [...por.values()]
  })
  const creadas: Record<string, unknown>[] = []
  const db = {
    $queryRaw,
    dimActividadHechos: {
      findMany: vi.fn(async ({ where }: { where: { idSialRol?: { in: string[] }; fechaHasta?: null; codigoCargo?: unknown } }) => {
        const enCod = (where.codigoCargo as { in?: string[] } | undefined)?.in
        if (enCod) return acts.filter((a) => a.fechaHasta === null && a.codigoCargo !== null && enCod.includes(a.codigoCargo))
        const r = acts.filter((a) => where.idSialRol!.in.includes(a.idSialRol))
        if (where.fechaHasta === null) return r.filter((a) => a.fechaHasta === null)
        return r.filter((a) => a.codigoCargo !== null).sort((x, y) => y.fechaDesde.getTime() - x.fechaDesde.getTime() || y.id - x.id)
      }),
      createMany: vi.fn(async ({ data }: { data: Record<string, unknown>[] }) => { creadas.push(...data); return { count: data.length } }),
    },
  }
  return { db: db as never, creadas }
}
const puesto = (id: string, codReg = '1') => ({ idSialRol: id, cuil: '20111111112', situacionRevista: 'activo', codigoRegistro: codReg, literalPuesto: 'x', especialidad: null, efector: 'HOS' })
const d = (s: string) => new Date(s)
const conDoc = (...ids: string[]) => { justificados.clear(); ids.forEach((i) => justificados.add(i)) }

describe('actividades faltantes de puestos presentes en el padrón', () => {
  it('un puesto que reaparece con su actividad cerrada queda con una abierta y el código de su última actividad', async () => {
    mapeo.clear(); conDoc('R1')
    const { db, creadas } = fakeDb([
      { id: 1, idSialRol: 'R1', codigoCargo: 'CPH-X-00001', fechaDesde: d('2026-11-08'), fechaHasta: d('2026-11-08') },
    ])
    const plan = await planificarActividadesFaltantes([puesto('R1')], db)
    expect(plan).toHaveLength(1)
    expect(plan[0]).toMatchObject({ codigoCargo: 'CPH-X-00001', origenCodigo: 'ultima_actividad' })
    await abrirActividadesFaltantes(plan, d('2026-12-01'), db)
    expect(creadas).toEqual([expect.objectContaining({ idSialRol: 'R1', codigoCargo: 'CPH-X-00001', fechaHasta: null })])
  })
  it('no reabre un puesto con historial cerrado con fecha real', async () => {
    mapeo.clear()
    const { db } = fakeDb([{ id: 1, idSialRol: 'R6', codigoCargo: 'A-1', fechaDesde: d('2025-01-01'), fechaHasta: d('2026-03-01') }])
    expect(await planificarActividadesFaltantes([puesto('R6')], db)).toEqual([])
  })
  it('padrón es ley: un puesto vigente en el padrón con historial cerrado se reabre aunque no tenga documento', async () => {
    mapeo.clear(); conDoc()
    const { db } = fakeDb([{ id: 1, idSialRol: 'R7', codigoCargo: 'CPH-G-00001', fechaDesde: d('2025-01-01'), fechaHasta: d('2026-11-01') }])
    const plan = await planificarActividadesFaltantes([{ ...puesto('R7'), vigente: true }], db)
    expect(plan).toEqual([expect.objectContaining({ idSialRol: 'R7', codigoCargo: 'CPH-G-00001', origenCodigo: 'ultima_actividad' })])
  })
  it('no reusa el código anterior si hoy lo ocupa otra persona', async () => {
    mapeo.clear(); conDoc()
    const { db } = fakeDb([
      { id: 1, idSialRol: 'R8', codigoCargo: 'CPH-P-00009', fechaDesde: d('2025-01-01'), fechaHasta: d('2026-11-01') },
      { id: 2, idSialRol: 'OTRO', codigoCargo: 'CPH-P-00009', fechaDesde: d('2026-11-02'), fechaHasta: null },
    ])
    const plan = await planificarActividadesFaltantes([{ ...puesto('R8'), vigente: true }], db)
    expect(plan[0]).toMatchObject({ idSialRol: 'R8', codigoCargo: null })
  })
  it('sin documento ni concurso abierto no se abre y queda informado', async () => {
    mapeo.clear(); conDoc()
    const { db } = fakeDb([])
    const sin: { idSialRol: string }[] = []
    expect(await planificarActividadesFaltantes([puesto('R7')], db, sin as never)).toEqual([])
    expect(sin).toEqual([expect.objectContaining({ idSialRol: 'R7' })])
  })
  it('no duplica el puesto que ya tiene actividad abierta', async () => {
    mapeo.clear()
    const { db, creadas } = fakeDb([{ id: 1, idSialRol: 'R2', codigoCargo: 'A-1', fechaDesde: d('2026-01-01'), fechaHasta: null }])
    expect(await planificarActividadesFaltantes([puesto('R2')], db)).toEqual([])
    await abrirActividadesFaltantes([{ idSialRol: 'R2', cuil: null, situacionRevista: null, codigoCargo: 'A-1', origenCodigo: 'ultima_actividad', conIncidencia: false, justificacion: { documento: 'x', documentoColumna: 'doc_respald_alta', concurso: null } }], d('2026-12-01'), db)
    expect(creadas).toEqual([])
  })
  it('sin actividad previa usa el mapeo; un número de carrera no vale como código', async () => {
    mapeo.clear(); mapeo.set('R3', 'CPH-M-00005'); conDoc('R3', 'R4', 'R5')
    const { db } = fakeDb([{ id: 1, idSialRol: 'R4', codigoCargo: '37', fechaDesde: d('2026-02-01'), fechaHasta: d('2026-02-01') }])
    const plan = await planificarActividadesFaltantes([puesto('R3'), puesto('R4', '37'), puesto('R5', '1')], db)
    const por = Object.fromEntries(plan.map((p) => [p.idSialRol, p]))
    expect(por.R3).toMatchObject({ codigoCargo: 'CPH-M-00005', origenCodigo: 'mapeo' })
    expect(por.R4).toMatchObject({ codigoCargo: null, conIncidencia: true })
    expect(por.R5).toMatchObject({ codigoCargo: null, conIncidencia: false })
  })
})
