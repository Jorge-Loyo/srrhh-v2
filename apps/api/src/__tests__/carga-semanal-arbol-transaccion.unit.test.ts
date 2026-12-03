import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'

// =============================================================================
// La carga del Árbol reemplaza dim_organigrama entero. El borrado y la
// reinserción tienen que ir en UNA transacción: si un lote falla, la tabla debe
// quedar como estaba (antes quedaba vacía o a medias).
// =============================================================================

const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  utils: { json_to_sheet: (r: unknown[]) => unknown; book_new: () => unknown; book_append_sheet: (wb: unknown, ws: unknown, n: string) => void }
  write: (wb: unknown, o: Record<string, unknown>) => Buffer
}

// `fueraDeTx` registra cualquier escritura hecha sin pasar por la transacción.
const fueraDeTx = { truncate: vi.fn(), createMany: vi.fn() }
const tx = {
  $executeRaw: vi.fn(),
  dimOrganigrama: { createMany: vi.fn(), findMany: vi.fn(async (): Promise<{ codigoReparticion: string }[]> => []), deleteMany: vi.fn() },
}
const marcar = vi.fn()
const invalidarCache = vi.fn()

vi.mock('../shared/prisma.js', () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    $executeRaw: fueraDeTx.truncate,
    dimOrganigrama: { findMany: vi.fn(async () => []), createMany: fueraDeTx.createMany },
    dimEfectores: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })) },
    dimCargaDiff: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../modules/carga-semanal/carga-semanal.service.js', () => ({ marcarSesionCompletada: marcar }))
vi.mock('../modules/organigrama/organigrama.service.js', () => ({
  esFilaArea: () => false,
  inferirUniversoTotalizador: () => 'Efectores',
  inferirRegimenEmpleoPorTipo: () => 'Regimen',
  canonizarRegimenEmpleo: (_d: unknown, r: string | null) => r,
  canonUniverso: (u: string) => u,
  invalidarCacheVacantes: invalidarCache,
}))

const { aplicarCambiosArbol } = await import('../modules/carga-semanal/procesadores/arbol.js')

function xlsx(filas: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Hoja1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

const fila = (cod: string) => ({
  LVL: 1, TIPO: 'DHOS', COD_REP: cod, DESC_REP: 'Hospital', SIGLA: 'HZ', PADRE: 'ROOT', PATH: cod, PATH_NOMBRES: 'Hospital',
})

beforeEach(() => {
  vi.clearAllMocks()
  tx.dimOrganigrama.findMany.mockResolvedValue([])
})

describe('aplicarCambiosArbol — reemplazo atómico de dim_organigrama', () => {
  it('borra e inserta dentro de la misma transacción', async () => {
    await aplicarCambiosArbol('s1', xlsx([fila('1'), fila('2')]))

    expect(tx.dimOrganigrama.deleteMany).toHaveBeenCalledTimes(1)
    expect(tx.$executeRaw).not.toHaveBeenCalled()
    expect(tx.dimOrganigrama.createMany).toHaveBeenCalledTimes(1)
    expect(fueraDeTx.truncate).not.toHaveBeenCalled()
    expect(fueraDeTx.createMany).not.toHaveBeenCalled()
    expect(marcar).toHaveBeenCalledTimes(1)
  })

  it('invalida el caché de vacantes: el árbol cambió', async () => {
    await aplicarCambiosArbol('s1', xlsx([fila('1')]))
    expect(invalidarCache).toHaveBeenCalledTimes(1)
  })

  it('si falla la inserción, propaga el error y no marca la sesión como completada', async () => {
    tx.dimOrganigrama.createMany.mockRejectedValueOnce(new Error('lote fallido'))

    await expect(aplicarCambiosArbol('s1', xlsx([fila('1')]))).rejects.toThrow('lote fallido')

    expect(fueraDeTx.truncate).not.toHaveBeenCalled()
    expect(marcar).not.toHaveBeenCalled()
  })
})

// X-6: los nodos creados/editados a mano (origen = manual) se conservan hasta que el Árbol oficial los traiga.
describe('aplicarCambiosArbol — nodos manuales (X-6)', () => {
  it('conserva los manuales que no están en el archivo y no los borra', async () => {
    tx.dimOrganigrama.findMany.mockResolvedValue([{ codigoReparticion: 'MAN1' }, { codigoReparticion: 'MAN2' }])
    await aplicarCambiosArbol('s1', xlsx([fila('1'), fila('MAN2')]))
    expect(tx.dimOrganigrama.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { origen: 'manual' } }))
    // MAN1 sigue sin aparecer en el Árbol: se conserva. MAN2 ya vino en el archivo: se reemplaza por el oficial.
    expect(tx.dimOrganigrama.deleteMany).toHaveBeenCalledWith({ where: { codigoReparticion: { notIn: ['MAN1'] } } })
    const insertados = tx.dimOrganigrama.createMany.mock.calls.flatMap((c: any) => c[0].data.map((d: any) => d.codigoReparticion))
    expect(insertados.sort()).toEqual(['1', 'MAN2'])
    expect(insertados).not.toContain('MAN1')
  })
})
