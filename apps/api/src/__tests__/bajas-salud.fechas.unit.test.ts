import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'

// B-19 (fechas d/m/aaaa) y B-15 (vocabulario de dim_cargos.estado) al aplicar un archivo de Bajas.
const require = createRequire(import.meta.url)
const XLSX = require('xlsx')

// La carga cierra las actividades con UPDATE ... RETURNING: se simula que cierra todas las del archivo
// (el caso que cubren estas pruebas) y que Cargos Salud no cerró ninguna en la sesión.
const cerrarTodas = async (_sql: unknown, ...valores: unknown[]) =>
  valores
    .flatMap((v) => (v as { values?: unknown[] })?.values ?? [v])
    .filter((x): x is string => typeof x === 'string')
    .map((id_sial_rol) => ({ id_sial_rol }))
const dimCargaDiff = { findMany: async () => [] }
const prismaMock = {
  $executeRaw: vi.fn(),
  $queryRaw: cerrarTodas,
  dimCargaDiff,
  dimActividadHechos: { findMany: vi.fn() },
  dimPersonas: { updateMany: vi.fn() },
  dimCargos: { updateMany: vi.fn(), findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn() },
  dimCeetpsJefaturaBase: { findMany: vi.fn(async () => []) },
  dimIncidencia: { findMany: vi.fn(), createMany: vi.fn() },
  dimCargaPadronSnapshot: { createMany: vi.fn() },
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
// Catálogo que acepta cualquier sigla y carrera: estas pruebas no cubren los valores fuera de catálogo.
vi.mock('../modules/carga-semanal/procesadores/catalogosCarga.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../modules/carga-semanal/procesadores/catalogosCarga.js')>()),
  cargarCatalogosCarga: async () => ({ siglas: { has: () => true }, carreras: { has: () => true } }),
}))
vi.mock('../modules/carga-semanal/procesadores/gestionables.js', () => ({
  clasificarGestionablesBulk: vi.fn(async (items: { id: string }[]) => new Map(items.map((i) => [i.id, 'baja']))),
}))

const { aplicarCambiosBajasSalud } = await import('../modules/carga-semanal/procesadores/bajas-salud.js')

function xlsx(rows: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Hoja1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}
const fila = (cargo: string, cuil: string, hasta: unknown) => ({
  CARGO: cargo, CUIL: cuil, AYN: 'PEREZ JUAN', SIGLA: 'HGAIP', COD_REG: '37',
  LIT_PUESTO: 'Médico', CARGO_HASTA: hasta, MOT_BAJA: 'Renuncia',
})

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.$executeRaw.mockResolvedValue(0)
  prismaMock.dimActividadHechos.findMany.mockResolvedValue([])
  prismaMock.dimPersonas.updateMany.mockResolvedValue({ count: 0 })
  prismaMock.dimCargos.updateMany.mockResolvedValue({ count: 0 })
  prismaMock.dimCargos.findMany.mockResolvedValue([])
  prismaMock.dimPuestos.findMany.mockResolvedValue([])
  prismaMock.dimIncidencia.findMany.mockResolvedValue([])
  prismaMock.dimIncidencia.createMany.mockResolvedValue({ count: 0 })
  prismaMock.dimCargaPadronSnapshot.createMany.mockResolvedValue({ count: 0 })
})

describe('aplicarCambiosBajasSalud: fechas d/m/aaaa (B-19)', () => {
  it('el snapshot guarda CARGO_HASTA con día y mes correctos (1/2 y 25/11)', async () => {
    const b = xlsx([
      fila('100', '20111111111', '1/2/2026 00:00:00'),
      fila('200', '20222222222', '25/11/2026 00:00:00'),
      fila('300', '20333333333', null),
    ])
    await aplicarCambiosBajasSalud('s1', b, {} as never)
    const snap = prismaMock.dimCargaPadronSnapshot.createMany.mock.calls.flatMap((c) => c[0].data)
    const hasta = Object.fromEntries(snap.map((r: any) => [r.idSialRol, r.cargoHasta?.toISOString().slice(0, 10) ?? null]))
    expect(hasta).toEqual({ '100': '2026-02-01', '200': '2026-11-25', '300': null })
  })
})

describe('aplicarCambiosBajasSalud: estado de dim_cargos (B-15)', () => {
  it("deja los cargos en estado 'En validación' / 'Vacante' (vocabulario de dim_cargos)", async () => {
    // Después de la baja el cargo queda sin ocupante: la consulta de actividades abiertas no devuelve nada.
    prismaMock.dimActividadHechos.findMany.mockImplementation(async (args: { where: { fechaHasta?: null } }) =>
      'fechaHasta' in args.where ? [] : [{ idSialRol: '100', codigoCargo: 'CPH-P-00001' }])
    // Solo pasa a Vacante un cargo que estaba Ocupado y no está No vigente.
    prismaMock.dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'CPH-P-00001', estado: 'Vigente', subEstado: 'Ocupado' }])
    await aplicarCambiosBajasSalud('s1', xlsx([fila('100', '20111111111', '2026-01-31')]), {} as never)
    expect(prismaMock.dimCargos.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: 'En validación', subEstado: 'Vacante' } }),
    )
  })
})
