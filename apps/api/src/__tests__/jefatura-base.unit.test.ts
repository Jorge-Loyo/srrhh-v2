import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
// Vínculo jefatura <-> base (dim_ceetps_jefatura_base) y jefaturas que no se concursan.
// (c) un cargo base vinculado no pasa a Vacante mientras su jefatura tiene ocupante abierto;
// (d) no se crean concursos para ENF-J/TEC-J/SGAII-J/EG-J ni para EG fuera del Anexo II; las jefaturas CPH sí se concursan.
const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  utils: { json_to_sheet: (r: unknown[]) => unknown; book_new: () => unknown; book_append_sheet: (wb: unknown, ws: unknown, n: string) => void }
  write: (wb: unknown, o: Record<string, unknown>) => Buffer
}
const dimIncidencia = { findMany: vi.fn(), createMany: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }
const dimCargos = { findMany: vi.fn(), updateMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimPersonas = { updateMany: vi.fn() }
const dimCargaPadronSnapshot = { createMany: vi.fn() }
const dimCeetpsJefaturaBase = { findMany: vi.fn() }
const clasificar = vi.fn()
// Cierre de actividades (UPDATE … RETURNING): todas las bajas del archivo cierran una actividad abierta.
const cerrarTodas = async (_sql: unknown, ...valores: unknown[]) =>
  valores.flatMap((v) => (v as { values?: unknown[] })?.values ?? [v])
    .filter((x): x is string => typeof x === 'string').map((id_sial_rol) => ({ id_sial_rol }))
const dimCargaDiff = { findMany: async () => [] }
vi.mock('../shared/prisma.js', () => ({
  prisma: { dimIncidencia, dimActividadHechos, dimCargos, dimPuestos, dimPersonas, dimCargaPadronSnapshot, dimCeetpsJefaturaBase, dimCargaDiff, $executeRaw: vi.fn(), $queryRaw: cerrarTodas },
}))
// Catálogo que acepta cualquier sigla y carrera: estas pruebas no cubren los valores fuera de catálogo.
vi.mock('../modules/carga-semanal/procesadores/catalogosCarga.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../modules/carga-semanal/procesadores/catalogosCarga.js')>()),
  cargarCatalogosCarga: async () => ({ siglas: { has: () => true }, carreras: { has: () => true } }),
}))
vi.mock('../modules/carga-semanal/procesadores/gestionables.js', () => ({ clasificarGestionablesBulk: clasificar }))
const { aplicarCambiosBajasSalud } = await import('../modules/carga-semanal/procesadores/bajas-salud.js')
const { basesConJefaturaOcupada, esCargoNoConcursable, egFueraDeAnexoII } = await import('../dominio/jefaturaBase.js')
const { crearDimConcursoDesdeBaja } = await import('../modules/dim-incidencias/dim-incidencias.service.js')
const { crearDimConcursosParaCargosTx } = await import('../dominio/dim-incidencias/crearConcursos.js')
const { crearConcursoDimTx } = await import('../modules/dim-incidencias/dim-concurso.helpers.js')
const VINCULO = { codigoJefatura: 'ENF-J-00001', codigoBase: 'ENF-00001' }
function xlsx(filas: Record<string, unknown>[]): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Hoja1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}
const filaBaja = { CARGO: 'R1', CUIL: '20-11111111-1', AYN: 'PEREZ JUAN', SIGLA: 'HZ', COD_REG: '87', LIT_PUESTO: 'Enfermero', CARGO_HASTA: '2026-11-01', MOT_BAJA: 'Renuncia' }
/** Códigos que el procesador marcó En validación + Vacante. */
const aVacante = () => dimCargos.updateMany.mock.calls.flatMap((c) => c[0].where.codigoCargo.in as string[])
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  dimIncidencia.findMany.mockResolvedValue([])
  // Ambos cargos existen y estaban Ocupados (solo un cargo Ocupado puede pasar a Vacante).
  dimCargos.findMany.mockImplementation(async ({ where }: { where: { codigoCargo: { in: string[] } } }) =>
    where.codigoCargo.in.filter((c) => c === 'ENF-J-00001' || c === 'ENF-00001')
      .map((codigoCargo) => ({ codigoCargo, estado: 'Vigente', subEstado: 'Ocupado' })))
  dimPuestos.findMany.mockResolvedValue([])
  dimCeetpsJefaturaBase.findMany.mockResolvedValue([VINCULO])
  clasificar.mockImplementation(async (items: { id: string }[]) => new Map(items.map((i) => [i.id, { tipo: 'ceetps' }])))
})
/** dim_actividad_hechos: el puesto R1 figura con la jefatura y con el base; `jefaturaAbierta` simula la fila abierta. */
function actividades(jefaturaAbierta: boolean) {
  dimActividadHechos.findMany.mockImplementation(async ({ where }: { where: { fechaHasta?: null; codigoCargo?: unknown; idSialRol?: unknown } }) => {
    if (where.fechaHasta === null && where.codigoCargo) return jefaturaAbierta ? [{ codigoCargo: 'ENF-J-00001' }] : []
    if (where.idSialRol) return [{ idSialRol: 'R1', codigoCargo: 'ENF-J-00001' }, { idSialRol: 'R1', codigoCargo: 'ENF-00001' }]
    return []
  })
}
describe('basesConJefaturaOcupada', () => {
  it('devuelve el base cuya jefatura tiene fila abierta, en 2 consultas', async () => {
    actividades(true)
    const r = await basesConJefaturaOcupada({ dimCeetpsJefaturaBase, dimActividadHechos } as never, ['ENF-00001', 'ENF-00002'])
    expect([...r]).toEqual(['ENF-00001'])
    expect(dimCeetpsJefaturaBase.findMany).toHaveBeenCalledTimes(1)
    expect(dimActividadHechos.findMany).toHaveBeenCalledTimes(1)
  })
  it('si la jefatura se liberó, el base sigue la regla normal (no se protege)', async () => {
    actividades(false)
    expect((await basesConJefaturaOcupada({ dimCeetpsJefaturaBase, dimActividadHechos } as never, ['ENF-00001'])).size).toBe(0)
  })
  it('sin vínculos no consulta actividades', async () => {
    dimCeetpsJefaturaBase.findMany.mockResolvedValue([])
    await basesConJefaturaOcupada({ dimCeetpsJefaturaBase, dimActividadHechos } as never, ['CPH-P-00001'])
    expect(dimActividadHechos.findMany).not.toHaveBeenCalled()
  })
})
describe('bajas-salud: recálculo a Vacante respeta el vínculo jefatura <-> base', () => {
  // Si la jefatura sigue con ocupante abierto, tampoco pasa a Vacante (regla general): no cambia ninguno.
  // La prueba siguiente muestra que, sin esa protección, el base sí pasaría.
  it('base vinculado con jefatura ocupada: NO pasa a Vacante', async () => {
    actividades(true)
    await aplicarCambiosBajasSalud('s1', xlsx([filaBaja]), {} as never)
    expect(aVacante()).toEqual([])
  })
  it('jefatura liberada: el base pasa a Vacante por la regla normal', async () => {
    actividades(false)
    await aplicarCambiosBajasSalud('s2', xlsx([filaBaja]), {} as never)
    expect(aVacante().sort()).toEqual(['ENF-00001', 'ENF-J-00001'])
  })
  it('la baja de una jefatura ENF-J no genera incidencia de concurso', async () => {
    actividades(false)
    dimCargos.findMany.mockResolvedValue([{ codigoCargo: 'ENF-J-00001' }])
    await aplicarCambiosBajasSalud('s3', xlsx([filaBaja]), {} as never)
    expect(dimIncidencia.createMany).not.toHaveBeenCalled()
  })
})
describe('esCargoNoConcursable', () => {
  it.each(['ENF-J-00001', 'TEC-J-00002', 'SGAII-J-00003', 'EG-J-00199'])('%s no se concursa', (c) => expect(esCargoNoConcursable(c)).toBe(true))
  it.each(['CPH-J-POF-00001', 'CPH-J-POU-00001', 'ENF-00001', 'TEC-00001', 'SGAII-00001', 'EGII-00001', 'R-ENF-00001', 'EG-04741', null])('%s sí se puede concursar', (c) => expect(esCargoNoConcursable(c)).toBe(false))
})
describe('creación automática de concursos', () => {
  const codigos = ['ENF-J-00001', 'TEC-J-00001', 'SGAII-J-00001', 'EG-J-00001', 'EG-00001', 'CPH-J-POF-00001', 'ENF-00001']
  const creadas: { codigoCargo: string | null }[] = []
  const tx = () => ({
    codigoRegistro: { findUnique: vi.fn(async () => ({ codigo: '87' })) },
    dimGestionables: { findUnique: vi.fn(async () => ({ tipoConcurso: 'CEETPS' })) },
    dimCargos: { findMany: vi.fn(async () => []), findUnique: vi.fn(async () => ({ codigoCargo: 'x', efector: 'HZ', codigoRegistro: '87', tipoCargoid: 1, especialidadId: null })) },
    dimTiposCargos: { findFirst: vi.fn(async () => null) },
    dimEspecialidades: { findFirst: vi.fn(async () => null) },
    dimConcurso: {
      findMany: vi.fn(async () => []),
      createManyAndReturn: vi.fn(async ({ data }: { data: { codigoCargo: string | null }[] }) => { creadas.push(...data); return data.map((_, i) => ({ id: `c${i}` })) }),
      create: vi.fn(),
    },
    dimConcursoCph: { createMany: vi.fn() },
    dimConcursoCeetps: { createMany: vi.fn() },
  })
  const datos = { codigoRegistroId: 'cr1', hospitalSigla: 'HZ', eeBaja: null, fechaBaja: null, especialidad: null, literalPuesto: 'Enfermero', observaciones: null }
  beforeEach(() => { creadas.length = 0 })
  it('el helper por lote no crea concurso para jefaturas ENF-J/TEC-J/SGAII-J/EG-J ni EG; sí para CPH-J y el base', async () => {
    const n = await crearDimConcursosParaCargosTx(tx() as never, codigos.map((c) => ({ cargoId: `id-${c}`, cargoCodigo: c })), datos as never)
    expect(creadas.map((c) => c.codigoCargo)).toEqual(['CPH-J-POF-00001', 'ENF-00001'])
    expect(n).toBe(2)
  })
  it('solo jefaturas no concursables: no escribe nada', async () => {
    const t = tx()
    const n = await crearDimConcursosParaCargosTx(t as never, ['ENF-J-00001', 'EG-00001'].map((c) => ({ cargoId: c, cargoCodigo: c })), datos as never)
    expect(n).toBe(0)
    expect(t.dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('concurso desde baja (incidencia): devuelve null para una jefatura y no escribe', async () => {
    const t = tx()
    const r = await crearDimConcursoDesdeBaja(t as never, { ...datos, cargoId: 'x', cargoCodigo: 'TEC-J-00009' } as never)
    expect(r).toBeNull()
    expect(t.dimConcurso.create).not.toHaveBeenCalled()
  })
  it('crearConcursoDimTx (camino único manual/incidencia) rechaza una jefatura', async () => {
    const t = tx()
    await expect(crearConcursoDimTx(t as never, { codigoCargo: 'SGAII-J-00001', motivoOrigen: 'baja' })).rejects.toMatchObject({ statusCode: 400 })
    expect(t.dimConcurso.create).not.toHaveBeenCalled()
  })
})

describe('EG de ejecución: se concursan solo si el puesto está en el Anexo II de la carrera 83', () => {
  it('oxigenista (Anexo II) se concursa', () => expect(egFueraDeAnexoII('EG-04741', 'oxigenista')).toBe(false))
  it('auxiliar administrativo (fuera del Anexo II) no se concursa', () => expect(egFueraDeAnexoII('EG-00001', 'auxiliar administrativo')).toBe(true))
  it('solo aplica a EG de ejecución', () => {
    expect(egFueraDeAnexoII('EG-J-00001', 'auxiliar administrativo')).toBe(false)
    expect(egFueraDeAnexoII('SGAII-00001', 'auxiliar administrativo')).toBe(false)
  })
})
