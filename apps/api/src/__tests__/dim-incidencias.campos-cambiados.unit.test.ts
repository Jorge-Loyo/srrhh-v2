import { describe, it, expect, vi, beforeEach } from 'vitest'

// Cambios de campos: un rol puede tener más de una fila por carga (p. ej. dos especialidades). Se compara
// el conjunto de valores de cada carga, en la base, y solo se traen los roles que cambiaron.
const prismaMock = {
  dimCargaSesion: { findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
const { getCamposCambiadosService } = await import('../modules/dim-incidencias/dim-incidencias.service.js')

const sesion = (id: string, dia: string) => ({
  id, tipo: 'cargos_salud', fechaArchivo: null, finalizadoAt: new Date(dia), archivos: [{ filename: 'Cargos_salud.xlsx' }],
})
const valores = (especialidad: string | null) => ({
  situacionRevista: 'activo', codigoRegistro: '37', litCodReg: 'CPH', codRep: '40210010', literalPuesto: 'medico', especialidad,
})
const fila = (i: number) => ({ idSialRol: `R${i}`, anterior: valores(null), nuevo: valores('cardiologia') })

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.dimCargaSesion.findMany.mockResolvedValue([sesion('nueva', '2026-03-02'), sesion('vieja', '2026-03-01')])
  prismaMock.$queryRaw.mockResolvedValue(Array.from({ length: 120 }, (_, i) => fila(i)))
  prismaMock.dimPuestos.findMany.mockResolvedValue([{ idSialRol: 'R50', literalPuesto: 'medico' }])
})

const consulta = () => {
  const q = prismaMock.$queryRaw.mock.calls[0][0]
  return { sql: q.strings.join('?') as string, values: q.values as unknown[] }
}

describe('getCamposCambiadosService', () => {
  it('agrupa por rol las dos cargas y compara en la base', async () => {
    await getCamposCambiadosService({ page: 1, limit: 50 } as never)
    const { sql, values } = consulta()
    expect(values).toEqual(expect.arrayContaining(['nueva', 'vieja']))
    expect(sql).toContain('GROUP BY id_sial_rol')
    expect(sql).toContain('string_agg(DISTINCT especialidad')
    expect(sql).toContain('IS DISTINCT FROM')
    expect(sql).toContain("origen = 'cargos_salud'")
  })

  it('informa solo los campos distintos, pagina y enriquece con dim_puestos', async () => {
    const r: any = await getCamposCambiadosService({ page: 2, limit: 50 } as never)
    expect(r.total).toBe(120)
    expect(r.pages).toBe(3)
    expect(r.rows).toHaveLength(50)
    expect(r.rows[0]).toEqual({
      idSialRol: 'R50',
      cambios: [{ campo: 'especialidad', anterior: null, nuevo: 'cardiologia' }],
      puesto: { idSialRol: 'R50', literalPuesto: 'medico' },
    })
  })

  it('pasa los filtros de carrera y efector a la consulta', async () => {
    await getCamposCambiadosService({ page: 1, limit: 50, codigoRegistro: '37', efector: 'HGAT' } as never)
    const { sql, values } = consulta()
    expect(values).toEqual(expect.arrayContaining(['37', 'HGAT']))
    expect(sql).toContain('bool_or(codigo_registro')
    expect(sql).toContain('hospital_sigla')
  })
})
