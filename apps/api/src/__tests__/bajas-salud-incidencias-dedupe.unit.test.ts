import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'

// =============================================================================
// B-12 — aplicarCambiosBajasSalud no duplica incidencias `baja_gestionable`.
// dim_incidencias no tiene restricción única por puesto/tipo (skipDuplicates no
// evita nada), así que re-aprobar el mismo archivo no debe crear copias.
// También: B-15 (código de cargo solo si existe en dim_cargos; especialidad desde
// dim_puestos). Se mockea Prisma y el clasificador; el archivo es un xlsx real.
// =============================================================================

const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  utils: { json_to_sheet: (r: unknown[]) => unknown; book_new: () => unknown; book_append_sheet: (wb: unknown, ws: unknown, n: string) => void }
  write: (wb: unknown, o: Record<string, unknown>) => Buffer
}

const dimIncidencia = { findMany: vi.fn(), createMany: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn(), updateMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimCeetpsJefaturaBase = { findMany: vi.fn(async () => []) }
const dimPersonas = { updateMany: vi.fn() }
const dimCargaPadronSnapshot = { createMany: vi.fn() }
const executeRaw = vi.fn()
// La carga cierra las actividades con UPDATE ... RETURNING: se simula que cierra todas las del archivo
// (el caso que cubren estas pruebas) y que Cargos Salud no cerró ninguna en la sesión.
const cerrarTodas = async (_sql: unknown, ...valores: unknown[]) =>
  valores
    .flatMap((v) => (v as { values?: unknown[] })?.values ?? [v])
    .filter((x): x is string => typeof x === 'string')
    .map((id_sial_rol) => ({ id_sial_rol }))
const dimCargaDiff = { findMany: async () => [] }
const clasificar = vi.fn()

vi.mock('../shared/prisma.js', () => ({
  prisma: { dimIncidencia, dimActividadHechos, dimCargos, dimPuestos, dimCeetpsJefaturaBase, dimPersonas, dimCargaPadronSnapshot, dimCargaDiff, $executeRaw: executeRaw, $queryRaw: cerrarTodas },
}))
// Catálogo que acepta cualquier sigla y carrera: estas pruebas no cubren los valores fuera de catálogo.
vi.mock('../modules/carga-semanal/procesadores/catalogosCarga.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../modules/carga-semanal/procesadores/catalogosCarga.js')>()),
  cargarCatalogosCarga: async () => ({ siglas: { has: () => true }, carreras: { has: () => true } }),
}))
vi.mock('../modules/carga-semanal/procesadores/gestionables.js', () => ({ clasificarGestionablesBulk: clasificar }))

const { aplicarCambiosBajasSalud } = await import('../modules/carga-semanal/procesadores/bajas-salud.js')

function xlsx(filas: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Hoja1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

const fila = (cargo: string, extra: Record<string, unknown> = {}) => ({
  CARGO: cargo, CUIL: '20-11111111-1', AYN: 'PEREZ JUAN', SIGLA: 'HZ', COD_REG: '37',
  LIT_PUESTO: 'Médico', CARGO_HASTA: '2026-11-01', MOT_BAJA: 'Renuncia', ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  dimIncidencia.findMany.mockResolvedValue([])
  dimActividadHechos.findMany.mockResolvedValue([])
  dimCargos.findMany.mockResolvedValue([])
  dimPuestos.findMany.mockResolvedValue([])
  clasificar.mockImplementation(async (items: { id: string }[]) => new Map(items.map((i) => [i.id, { tipo: 'cph' }])))
})

const creadas = () => dimIncidencia.createMany.mock.calls.flatMap((c) => c[0].data as { idSialRol: string }[])

describe('aplicarCambiosBajasSalud — incidencias de baja', () => {
  it('crea una incidencia por puesto gestionable con baja', async () => {
    await aplicarCambiosBajasSalud('s1', xlsx([fila('R1'), fila('R2')]), {} as never)
    expect(creadas().map((i) => i.idSialRol).sort()).toEqual(['R1', 'R2'])
    expect(creadas()[0]).toMatchObject({ tipo: 'baja_gestionable', sesionId: 's1', efector: 'HZ', codigoRegistro: '37' })
  })

  it('B-12: un puesto que ya tiene incidencia de baja (cualquier estado) no se duplica', async () => {
    dimIncidencia.findMany.mockResolvedValue([{ idSialRol: 'R1' }])
    await aplicarCambiosBajasSalud('s2', xlsx([fila('R1'), fila('R2')]), {} as never)
    expect(creadas().map((i) => i.idSialRol)).toEqual(['R2'])
    expect(dimIncidencia.findMany.mock.calls[0][0].where.tipo).toBe('baja_gestionable')
  })

  it('B-12: re-aprobar el mismo archivo (todas ya existen) → no crea nada', async () => {
    dimIncidencia.findMany.mockResolvedValue([{ idSialRol: 'R1' }, { idSialRol: 'R2' }])
    await aplicarCambiosBajasSalud('s3', xlsx([fila('R1'), fila('R2')]), {} as never)
    expect(dimIncidencia.createMany).not.toHaveBeenCalled()
  })

  it('filas repetidas del mismo puesto en el archivo no generan filas repetidas de dim_puestos', async () => {
    await aplicarCambiosBajasSalud('s4', xlsx([fila('R1'), fila('R1')]), {} as never)
    // un solo INSERT a dim_puestos con una única fila: 5 parámetros (id, hasta, motivo, doc, fecha)
    const sql = executeRaw.mock.calls[0]![1] as { values: unknown[] }
    expect(sql.values).toHaveLength(5)
  })

  it('sin baja (CARGO_HASTA vacío) o sin sigla → no genera incidencia', async () => {
    await aplicarCambiosBajasSalud('s5', xlsx([fila('R1', { CARGO_HASTA: null }), fila('R2', { SIGLA: null })]), {} as never)
    expect(dimIncidencia.createMany).not.toHaveBeenCalled()
  })

  it('puesto no gestionable (el clasificador devuelve null) → sin incidencia', async () => {
    clasificar.mockResolvedValue(new Map([['R1', null], ['R2', { tipo: 'cph' }]]))
    await aplicarCambiosBajasSalud('s6', xlsx([fila('R1'), fila('R2')]), {} as never)
    expect(creadas().map((i) => i.idSialRol)).toEqual(['R2'])
  })

  it('B-15: código de cargo solo si existe en dim_cargos; si es código de carrera ("37") queda null', async () => {
    // Después de la baja el cargo queda sin ocupante: la consulta de actividades abiertas no devuelve nada.
    dimActividadHechos.findMany.mockImplementation(async (args: { where: { fechaHasta?: null } }) =>
      'fechaHasta' in args.where ? [] : [
        { idSialRol: 'R1', codigoCargo: 'MED-001' },
        { idSialRol: 'R2', codigoCargo: '37' },
      ])
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'MED-001' }])
    await aplicarCambiosBajasSalud('s7', xlsx([fila('R1'), fila('R2')]), {} as never)
    const porRol = Object.fromEntries((dimIncidencia.createMany.mock.calls.flatMap((c) => c[0].data) as { idSialRol: string; codigoCargo: string | null }[]).map((i) => [i.idSialRol, i.codigoCargo]))
    expect(porRol).toEqual({ R1: 'MED-001', R2: null })
  })

  it('B-15: la especialidad se toma de dim_puestos', async () => {
    dimPuestos.findMany.mockResolvedValue([{ idSialRol: 'R1', especialidad: 'Pediatría' }])
    await aplicarCambiosBajasSalud('s8', xlsx([fila('R1')]), {} as never)
    expect(creadas()[0]).toMatchObject({ idSialRol: 'R1', especialidad: 'Pediatría' })
  })

  it('archivo sin filas de datos → error', async () => {
    await expect(aplicarCambiosBajasSalud('s9', xlsx([]), {} as never)).rejects.toThrow()
  })
})
