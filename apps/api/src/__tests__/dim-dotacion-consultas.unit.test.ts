import { describe, it, expect, vi, beforeEach } from 'vitest'

// Dotación MSGC: la base de las consultas ya une dim_carreras y dim_efectores; repetir el alias hace
// fallar la consulta en Postgres. El catálogo de puestos usa las columnas reales de dim_puestos.
const queryRaw = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: { $queryRaw: queryRaw } }))

const { getDimDotacionKpisService, listDimPuestosService } = await import('../modules/dim-dotacion/dim-dotacion.service.js')

// Prisma.sql anidado: se arma el texto completo de cada consulta.
const texto = (llamada: number) => (queryRaw.mock.calls[llamada][0].strings as string[]).join('?')

beforeEach(() => {
  vi.clearAllMocks()
  queryRaw.mockResolvedValue([])
})

describe('getDimDotacionKpisService', () => {
  it('ninguna consulta une dos veces la misma tabla', async () => {
    await getDimDotacionKpisService({} as never)
    expect(queryRaw).toHaveBeenCalledTimes(4)
    for (let i = 0; i < 4; i++) {
      expect(texto(i).match(/JOIN dim_carreras car\b/g)).toHaveLength(1)
      expect(texto(i).match(/JOIN dim_efectores efe\b/g)).toHaveLength(1)
    }
  })
})

describe('listDimPuestosService', () => {
  it('filtra los puestos vigentes por puesto_hasta', async () => {
    await listDimPuestosService({ efector: 'HGAT', codigoRegistro: '37' })
    const q = queryRaw.mock.calls[0][0]
    expect(texto(0)).toContain('puesto_hasta IS NULL OR puesto_hasta > CURRENT_DATE')
    expect(texto(0)).not.toContain('pue_hasta ')
    expect(q.values).toEqual(['HGAT', '37'])
  })
})
