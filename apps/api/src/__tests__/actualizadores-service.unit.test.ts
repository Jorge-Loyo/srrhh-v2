import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// Tests del service del actualizador de concursos con Prisma mockeado:
// el preview no escribe en dim_concurso*; confirmar hace una transacción por
// archivo, altas antes que updates, solo con los campos de item.cambios.
// =============================================================================

const log: string[] = []

const dimActualizadorSesion = {
  create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), delete: vi.fn(), count: vi.fn(), findMany: vi.fn(),
}
const dimActualizadorArchivo = { findMany: vi.fn(), update: vi.fn() }
const dimActualizadorItem = { createMany: vi.fn(), findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn(), updateMany: vi.fn(), update: vi.fn() }
const dimConcurso = { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), delete: vi.fn() }
const dimConcursoCph = { createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn() }
const dimConcursoCeetps = { createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn() }
const dimEfectores = { findMany: vi.fn() }
const dimTiposCargos = { findMany: vi.fn() }
const dimEspecialidades = { findMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimMapeoCargo = { findMany: vi.fn(), create: vi.fn() }
const dimActividadHechos = { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() }
const bajaSialRegistro = { findMany: vi.fn() }
const dimCargaSesion = { findFirst: vi.fn() }
const dimCargaPadronSnapshot = { findMany: vi.fn() }
const dimCargos = { findUnique: vi.fn(), findMany: vi.fn(async () => []), create: vi.fn(), update: vi.fn() }
const dimActualizadorPropuestaCargo = {
  createMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), groupBy: vi.fn(), update: vi.fn(), updateMany: vi.fn(),
}
const siguienteCodigoCargoDim = vi.fn()
const tx = { dimConcurso, dimConcursoCph, dimConcursoCeetps, dimActualizadorItem, dimActualizadorPropuestaCargo, dimCargos, dimActividadHechos, dimMapeoCargo }
const $transaction = vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx))

vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimActualizadorSesion, dimActualizadorArchivo, dimActualizadorItem, dimConcurso, dimConcursoCph, dimConcursoCeetps,
    dimEfectores, dimTiposCargos, dimEspecialidades, dimPuestos, dimMapeoCargo, dimActividadHechos, $transaction,
    $queryRaw: vi.fn(async () => []),
    dimCargaSesion, dimCargaPadronSnapshot, dimCargos, dimActualizadorPropuestaCargo, bajaSialRegistro,
    $executeRaw: vi.fn(async () => 0),
  },
}))

vi.mock('../shared/codigoCargoDim.js', () => ({ siguienteCodigoCargoDim }))
const filasCph: any[] = []
const filasCeetps: any[] = []
vi.mock('../modules/actualizadores/concursos/parse-cph.js', () => ({ parsearCph: () => filasCph }))
vi.mock('../modules/actualizadores/concursos/parse-ceetps.js', () => ({ parsearCeetps: () => filasCeetps }))
vi.mock('../modules/actualizadores/buffers.js', () => ({
  guardarBuffer: vi.fn(),
  leerBuffers: () => new Map([['cph', Buffer.from('a')], ['ceetps', Buffer.from('b')]]),
  limpiarBuffers: vi.fn(),
}))

const {
  generarPreview, confirmarSesion, datosDeCambios, esConfirmacionHuerfana,
  resolverPropuesta, aceptarTodasPropuestas, listarPropuestas,
} = await import('../modules/actualizadores/actualizadores.service.js')

function fila(origen: 'cph' | 'ceetps', n: number, extra: Record<string, unknown> = {}) {
  return {
    origen, hoja: 'h', filaOrigen: n, sigla: 'HGA', motivoOrigen: 'ampliacion', origenCrudo: 'Ampliacion', origenDesconocido: false,
    eeBaja: null, idSialRolBaja: null, eeConcurso: `2025-${n}`, estado: 'activo', sinEstado: false, noProspera: false,
    subEstado: null, fechaBaja: null, escalafon: 'POF', puestoSolicitado: null, puestoBaja: null, especialidadSolicitada: null,
    especialidadBaja: null, cambioEspecialidad: null, codigoSeguimiento: null, etapa: 1, tipificadorObraServicio: null, ...extra,
  }
}

function concursoBd(id: string, tipo: 'cph' | 'ceetps', ee: string, extra: Record<string, unknown> = {}) {
  const hijo = { fechaBaja: null, subEstado: null, cambioEspecialidad: false, puestoSolicitado: null, especialidadSolicitada: null }
  return {
    id, tipo, efector: 'HGA', motivoOrigen: 'ampliacion', eeBaja: null, idSialRolBaja: null, eeConcurso: ee, codigoCargo: null,
    codigoCargoMapeo: null, estado: 'no_iniciado', etapa: 1, tipoCargoid: null, especialidadId: null,
    cph: tipo === 'cph' ? hijo : null, ceetps: tipo === 'ceetps' ? hijo : null, ...extra,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  log.length = 0
  filasCph.length = 0
  filasCeetps.length = 0
  $transaction.mockImplementation(async (fn: any) => fn(tx))
  dimActualizadorArchivo.findMany.mockResolvedValue([{ id: 'a-cph', origen: 'cph' }, { id: 'a-ceetps', origen: 'ceetps' }])
  dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGA' }])
  dimTiposCargos.findMany.mockResolvedValue([])
  dimEspecialidades.findMany.mockResolvedValue([])
  dimPuestos.findMany.mockResolvedValue([])
  dimMapeoCargo.findMany.mockResolvedValue([])
  bajaSialRegistro.findMany.mockResolvedValue([])
  dimActividadHechos.findMany.mockResolvedValue([])
  dimActividadHechos.findFirst.mockResolvedValue(null)
  dimCargaSesion.findFirst.mockResolvedValue(null)
  dimCargaPadronSnapshot.findMany.mockResolvedValue([])
  dimCargos.findUnique.mockResolvedValue(null)
  dimActualizadorPropuestaCargo.findMany.mockResolvedValue([])
  dimActualizadorPropuestaCargo.groupBy.mockResolvedValue([])
  dimConcurso.findFirst.mockResolvedValue(null)
  siguienteCodigoCargoDim.mockResolvedValue('CPH-P-09999')
  dimConcurso.findMany.mockResolvedValue([])
  dimConcurso.createMany.mockImplementation(async () => { log.push('alta') })
  dimConcurso.update.mockImplementation(async () => { log.push('update') })
  dimActualizadorSesion.update.mockResolvedValue({})
})

describe('generarPreview', () => {
  it('clasifica, guarda ítems y NO escribe en dim_concurso*', async () => {
    filasCph.push(fila('cph', 100, { estado: 'activo' }), fila('cph', 200))
    filasCeetps.push(fila('ceetps', 300, { eeBaja: '2024-9' }))
    dimConcurso.findMany.mockResolvedValue([
      concursoBd('c1', 'cph', '2025-100'),
      concursoBd('c9', 'cph', '2025-999'),
    ])

    await generarPreview('s1')

    for (const m of [dimConcurso, dimConcursoCph, dimConcursoCeetps]) {
      for (const fn of Object.values(m)) {
        if (fn !== dimConcurso.findMany) expect(fn).not.toHaveBeenCalled()
      }
    }
    const items = dimActualizadorItem.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
    const porCat = (c: string) => items.filter((i: any) => i.categoria === c)
    expect(porCat('modificado')).toHaveLength(1)
    expect(porCat('modificado')[0].concursoId).toBe('c1')
    expect(porCat('nuevo')).toHaveLength(2)
    expect(porCat('solo_sistema')).toHaveLength(1)
    expect(porCat('solo_sistema')[0].aplicar).toBe(false)
    const sesionUpd = dimActualizadorSesion.update.mock.calls.at(-1)![0]
    expect(sesionUpd.data.estado).toBe('pendiente_confirmacion')
    expect(sesionUpd.data.informe.porArchivo.cph.filas).toBe(2)
    expect(sesionUpd.data.informe.totales.nuevo).toBe(2)
  })

  it('pasa la sesión a error si el parseo falla', async () => {
    dimActualizadorArchivo.findMany.mockRejectedValue(new Error('boom'))
    await generarPreview('s1')
    const upd = dimActualizadorSesion.update.mock.calls.at(-1)![0]
    expect(upd.data).toMatchObject({ estado: 'error', errorMsg: 'boom' })
    expect(dimConcurso.createMany).not.toHaveBeenCalled()
  })
})

describe('datosDeCambios', () => {
  it('separa padre e hijo y convierte fechas', () => {
    const r = datosDeCambios('cph', [
      { campo: 'estado', anterior: 'x', nuevo: 'activo' },
      { campo: 'fecha_baja', anterior: null, nuevo: '2025-03-01T00:00:00.000Z' },
    ])
    expect(r.padre).toEqual({ estado: 'activo' })
    expect(r.hijo.fechaBaja).toBeInstanceOf(Date)
  })

  it('rechaza campos fuera de la lista', () => {
    expect(() => datosDeCambios('cph', [{ campo: 'observaciones', anterior: null, nuevo: 'x' }])).toThrow()
  })
})

describe('confirmarSesion', () => {
  const sesionPendiente = {
    id: 's1', estado: 'pendiente_confirmacion', informe: { totales: {} },
    archivos: [{ id: 'a-cph', origen: 'cph' }, { id: 'a-ceetps', origen: 'ceetps' }],
  }

  const itemNuevo = (n: number) => ({
    id: `n${n}`, categoria: 'nuevo', concursoId: null, filaOrigen: n, aplicar: true, cambios: null,
    payload: { ...fila('cph', n), codigoRegistro: '37', codigoCargo: null, tipoCargoId: null, especialidadId: null, codigoCargoMapeo: null, fechaBaja: null },
  })
  const itemMod = {
    id: 'm1', categoria: 'modificado', concursoId: 'c1', filaOrigen: 5, aplicar: true, payload: {},
    cambios: [{ campo: 'estado', anterior: 'no_iniciado', nuevo: 'activo' }],
  }

  beforeEach(() => {
    dimActualizadorSesion.findUnique.mockResolvedValue(sesionPendiente)
    dimActualizadorSesion.updateMany.mockResolvedValue({ count: 1 })
    dimActualizadorItem.findMany.mockImplementation(async ({ where }: any) =>
      where.archivoId === 'a-cph' ? [itemMod, itemNuevo(1)] : [])
  })

  it('aplica altas antes que updates (una transacción para altas y otra por tanda de updates)', async () => {
    dimConcursoCph.createMany.mockImplementation(async () => { log.push('alta-hijo') })
    const r = await confirmarSesion('s1', 'u1')
    expect($transaction).toHaveBeenCalledTimes(2)
    expect(log).toEqual(['alta', 'alta-hijo', 'update'])
    expect(r.estado).toBe('completado')
    const padre = dimConcurso.createMany.mock.calls[0][0].data[0]
    expect(padre.sesionId).toBeUndefined()
    expect(dimConcursoCph.createMany.mock.calls[0][0].data[0].concursoId).toBe(padre.id)
  })

  it('el update escribe solo los campos de item.cambios (más updatedAt)', async () => {
    await confirmarSesion('s1')
    const arg = dimConcurso.update.mock.calls[0][0]
    expect(arg.where).toEqual({ id: 'c1' })
    expect(Object.keys(arg.data).sort()).toEqual(['estado', 'updatedAt'])
    expect(dimConcursoCph.updateMany).not.toHaveBeenCalled()
  })

  it('solo lee ítems nuevo/modificado con aplicar=true (no ambiguos ni no_actualizados)', async () => {
    await confirmarSesion('s1')
    // Lectura para aplicar: solo nuevo/modificado con aplicar=true. La otra lectura es la de etiquetas
    // (tipificadores), que solo agrega etiquetas a concursos existentes y no aplica cambios.
    const lecturas = dimActualizadorItem.findMany.mock.calls.map(([arg]: any[]) => arg.where)
    const paraAplicar = lecturas.filter((w: any) => w.aplicar !== undefined)
    expect(paraAplicar.length).toBeGreaterThan(0)
    for (const where of paraAplicar) {
      expect(where.aplicar).toBe(true)
      expect(where.categoria).toEqual({ in: ['nuevo', 'modificado'] })
    }
    for (const where of lecturas.filter((w: any) => w.aplicar === undefined)) {
      expect(where.categoria).toEqual({ in: ['modificado', 'sin_cambios'] })
    }
  })

  it('si falla un archivo, el otro queda aplicado y la sesión termina en error', async () => {
    dimActualizadorItem.findMany.mockImplementation(async ({ where }: any) =>
      where.archivoId === 'a-cph' ? [itemMod, itemNuevo(1)] : [{ ...itemMod, id: 'm2', concursoId: 'c2' }])
    let n = 0
    $transaction.mockImplementation(async (fn: any) => {
      n++
      if (n === 3) throw new Error('rollback ceetps')
      return fn(tx)
    })
    const r = await confirmarSesion('s1')
    expect(r.estado).toBe('error')
    expect((r.informe as any).cph.ok).toBe(true)
    expect((r.informe as any).ceetps).toMatchObject({ ok: false, error: 'rollback ceetps' })
    const estados = dimActualizadorArchivo.update.mock.calls.map((c: any[]) => [c[0].where.id, c[0].data.estado])
    expect(estados).toEqual([['a-cph', 'aplicado'], ['a-ceetps', 'error']])
  })

  it('marca aplicar=false en la misma transacción que aplica cada ítem (reanudable)', async () => {
    await confirmarSesion('s1')
    const marcados = dimActualizadorItem.updateMany.mock.calls.map((c: any[]) => c[0])
    expect(marcados).toEqual([
      { where: { id: { in: ['n1'] } }, data: { aplicar: false } },
      { where: { id: { in: ['m1'] } }, data: { aplicar: false } },
    ])
  })

  it('aplica los updates en tandas de 100 (una transacción por tanda)', async () => {
    const muchos = Array.from({ length: 250 }, (_, k) => ({ ...itemMod, id: `m${k}`, concursoId: `c${k}` }))
    dimActualizadorItem.findMany.mockImplementation(async ({ where }: any) => (where.archivoId === 'a-cph' ? muchos : []))
    await confirmarSesion('s1')
    expect($transaction).toHaveBeenCalledTimes(3)
    expect(dimConcurso.update).toHaveBeenCalledTimes(250)
  })

  it('reintenta una sesión en error salteando el archivo ya aplicado', async () => {
    dimActualizadorSesion.findUnique.mockResolvedValue({
      ...sesionPendiente, estado: 'error',
      archivos: [{ id: 'a-cph', origen: 'cph', estado: 'error' }, { id: 'a-ceetps', origen: 'ceetps', estado: 'aplicado' }],
    })
    const r = await confirmarSesion('s1')
    expect(r.estado).toBe('completado')
    // Solo se lee el archivo pendiente (para aplicar y para sus etiquetas); el ya aplicado no se toca.
    const leidos = [...new Set(dimActualizadorItem.findMany.mock.calls.map((c: any[]) => c[0].where.archivoId))]
    expect(leidos).toEqual(['a-cph'])
  })

  it('retoma una confirmación huérfana (más de 15 min en confirmando)', async () => {
    const hace20 = new Date(Date.now() - 20 * 60 * 1000).toISOString()
    dimActualizadorSesion.findUnique.mockResolvedValue({ ...sesionPendiente, estado: 'confirmando', informe: { confirmandoDesde: hace20 } })
    const r = await confirmarSesion('s1')
    expect(r.estado).toBe('completado')
  })

  it('no retoma una confirmación en curso (menos de 15 min)', async () => {
    const hace2 = new Date(Date.now() - 2 * 60 * 1000).toISOString()
    dimActualizadorSesion.findUnique.mockResolvedValue({ ...sesionPendiente, estado: 'confirmando', informe: { confirmandoDesde: hace2 } })
    await expect(confirmarSesion('s1')).rejects.toMatchObject({ statusCode: 400 })
    expect($transaction).not.toHaveBeenCalled()
  })

  it('esConfirmacionHuerfana: sin marca de inicio cuenta como huérfana', () => {
    expect(esConfirmacionHuerfana({ estado: 'confirmando', informe: {} })).toBe(true)
    expect(esConfirmacionHuerfana({ estado: 'pendiente_confirmacion', informe: {} })).toBe(false)
  })

  it('confirmar una sesión ya completada devuelve 400', async () => {
    dimActualizadorSesion.findUnique.mockResolvedValue({ ...sesionPendiente, estado: 'completado' })
    await expect(confirmarSesion('s1')).rejects.toMatchObject({ statusCode: 400 })
    expect($transaction).not.toHaveBeenCalled()
  })

  it('si otra confirmación ganó la reserva devuelve 400', async () => {
    dimActualizadorSesion.updateMany.mockResolvedValue({ count: 0 })
    await expect(confirmarSesion('s1')).rejects.toMatchObject({ statusCode: 400 })
    expect($transaction).not.toHaveBeenCalled()
  })
})

// ─── Concursos que nacen de una baja: cargo de la persona de la baja ────────────
describe('generarPreview: cargo de la baja', () => {
  const ROL = '001704821-2'
  const baja = (n: number, extra: Record<string, unknown> = {}) =>
    fila('cph', n, { motivoOrigen: 'baja', idSialRolBaja: ROL, eeBaja: '2026-10', eeConcurso: `2026-${n}`, fechaBaja: new Date('2025-03-01'), puestoSolicitado: 'Médico', ...extra })
  const itemsGuardados = () => dimActualizadorItem.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
  beforeEach(() => {
    dimPuestos.findMany.mockResolvedValue([{
      idSialRol: ROL, puestoHasta: new Date('2025-03-01'), literalPuesto: 'medico/a de planta', especialidad: 'clinica medica', codigoRegistro: '37', hospitalSigla: 'HGA',
    }])
  })

  it('vincula el concurso al cargo de la persona de la baja (sin crear cargos ni propuestas)', async () => {
    filasCph.push(baja(1))
    dimActividadHechos.findMany.mockImplementation(async ({ where }: any) =>
      where.idSialRol ? [{ idSialRol: ROL, codigoCargo: 'CPH-P-00001' }] : [{ idSialRol: ROL, cuil: '20111111112', codigoCargo: 'CPH-P-00001' }])
    await generarPreview('s1')
    const [item] = itemsGuardados()
    expect(item).toMatchObject({ categoria: 'nuevo', aplicar: true })
    expect(item.payload.codigoCargo).toBe('CPH-P-00001')
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimActualizadorPropuestaCargo.createMany).not.toHaveBeenCalled()
    const informe = dimActualizadorSesion.update.mock.calls.at(-1)![0].data.informe
    expect(informe.cargos).toMatchObject({ vinculados: 1, retenciones: 0, propuestas: 0 })
  })

  it('si la persona retiene el cargo y tiene otro abierto, el concurso va al R- (se informa)', async () => {
    filasCph.push(baja(1))
    dimActividadHechos.findMany.mockImplementation(async ({ where }: any) => {
      if (where.idSialRol) return [{ idSialRol: ROL, codigoCargo: 'CPH-P-00001' }]
      if (where.cuil) return [{ cuil: '20111111112', codigoCargo: 'CPH-P-00001' }, { cuil: '20111111112', codigoCargo: 'CPH-P-00002' }]
      return [{ idSialRol: ROL, cuil: '20111111112', codigoCargo: 'CPH-P-00001' }]
    })
    dimCargaSesion.findFirst.mockResolvedValue({ id: 'carga1' })
    dimCargaPadronSnapshot.findMany.mockResolvedValue([{ idSialRol: ROL, cuil: '20111111112', situacionRevista: 'Retención de cargo' }])
    await generarPreview('s1')
    const [item] = itemsGuardados()
    expect(item.payload.codigoCargo).toBe('R-CPH-P-00001')
    expect(item.payload.resolucionCargo).toMatchObject({ tipo: 'retencion', cargoRetenido: 'CPH-P-00001' })
    expect(item.aplicar).toBe(true)
    expect(dimCargos.create).not.toHaveBeenCalled() // el R- se crea al confirmar
    const informe = dimActualizadorSesion.update.mock.calls.at(-1)![0].data.informe
    expect(informe.cargos).toMatchObject({ retenciones: 1, rACrear: ['R-CPH-P-00001'] })
  })

  it('sin cargo resuelto PROPONE un cargo nuevo: ítem sin aplicar y ningún cargo creado', async () => {
    filasCph.push(baja(1), fila('cph', 2)) // la segunda es una ampliación
    await generarPreview('s1')
    const items = itemsGuardados().filter((i: any) => i.categoria === 'nuevo')
    expect(items).toHaveLength(2)
    for (const i of items) {
      expect(i.aplicar).toBe(false)
      expect(i.payload.codigoCargo).toBeNull()
    }
    const propuestas = dimActualizadorPropuestaCargo.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
    expect(propuestas).toHaveLength(2)
    expect(propuestas.map((p: any) => p.itemId).sort()).toEqual(items.map((i: any) => i.id).sort())
    expect(propuestas.map((p: any) => p.motivo).sort()).toEqual(['sin_baja', 'sin_cargo'])
    expect(propuestas.every((p: any) => p.prefijo === 'CPH-P')).toBe(true)
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimConcurso.createMany).not.toHaveBeenCalled()
  })

  it('baja confirmada en Bajas SIAL sin cargo previo: cargo automático (propuesta ya aceptada, ítem para aplicar)', async () => {
    filasCph.push(baja(1))
    bajaSialRegistro.findMany.mockResolvedValue([{ cargo: ROL }])
    await generarPreview('s1')
    const [item] = itemsGuardados()
    expect(item.aplicar).toBe(true)
    expect(item.motivo).toMatch(/automático/)
    const [prop] = dimActualizadorPropuestaCargo.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
    expect(prop).toMatchObject({ motivo: 'sin_cargo', estado: 'aceptada', itemId: item.id, prefijo: 'CPH-P' })
    expect(dimCargos.create).not.toHaveBeenCalled() // se crea al confirmar
  })
  it('baja en las bajas semanales (bajas_exist) también confirma la baja', async () => {
    filasCph.push(baja(1))
    dimPuestos.findMany.mockResolvedValue([{
      idSialRol: ROL, puestoHasta: new Date('2025-03-01'), bajasExist: new Date('2026-12-09'), literalPuesto: 'medico/a de planta', especialidad: null, codigoRegistro: '37', hospitalSigla: 'HGA',
    }])
    await generarPreview('s1')
    const [prop] = dimActualizadorPropuestaCargo.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
    expect(prop).toMatchObject({ estado: 'aceptada' })
  })
  it('si el cargo de la baja lo ocupa otra persona, propone en vez de vincular', async () => {
    filasCph.push(baja(1))
    dimActividadHechos.findMany.mockImplementation(async ({ where }: any) =>
      where.idSialRol ? [{ idSialRol: ROL, codigoCargo: 'CPH-P-00001' }] : [{ idSialRol: '009999999-9', cuil: '20222222223', codigoCargo: 'CPH-P-00001' }])
    await generarPreview('s1')
    const [item] = itemsGuardados()
    expect(item.aplicar).toBe(false)
    const [prop] = dimActualizadorPropuestaCargo.createMany.mock.calls.flatMap((c: any[]) => c[0].data)
    expect(prop).toMatchObject({ motivo: 'cargo_ocupado', itemId: item.id })
    expect(prop.datos.codigoCargoBaja).toBe('CPH-P-00001')
  })
})

describe('confirmarSesion: cargos propuestos y R-', () => {
  const sesion = { id: 's1', estado: 'pendiente_confirmacion', informe: {}, archivos: [{ id: 'a-cph', origen: 'cph' }, { id: 'a-ceetps', origen: 'ceetps' }] }
  const nuevo = (id: string, n: number, resolucionCargo: any, codigoCargo: string | null = null) => ({
    id, categoria: 'nuevo', concursoId: null, filaOrigen: n, aplicar: true, cambios: null,
    payload: { ...fila('cph', n), codigoRegistro: '37', codigoCargo, resolucionCargo, tipoCargoId: null, especialidadId: null, codigoCargoMapeo: null, fechaBaja: null },
  })
  const propuestaRes = { tipo: 'propuesta', motivo: 'sin_cargo', detalle: 'x', prefijo: 'CPH-P', datos: {} }
  const datosProp = { efector: 'HGA', codigoRegistro: '37', tipoCargoId: 5, especialidadId: 7, literalPuesto: 'medico/a de planta', especialidad: 'clinica medica' }
  const cargarItems = (items: any[]) => dimActualizadorItem.findMany.mockImplementation(async ({ where }: any) => (where.archivoId === 'a-cph' ? items : []))
  beforeEach(() => {
    dimActualizadorSesion.findUnique.mockResolvedValue(sesion)
    dimActualizadorSesion.updateMany.mockResolvedValue({ count: 1 })
  })

  it('una propuesta aceptada crea el cargo (Vigente, Vacante) y el concurso lo usa', async () => {
    cargarItems([nuevo('n1', 1, propuestaRes)])
    dimActualizadorPropuestaCargo.findMany.mockResolvedValue([{ id: 'p1', itemId: 'n1', estado: 'aceptada', prefijo: 'CPH-P', datos: datosProp }])
    const r = await confirmarSesion('s1')
    expect(siguienteCodigoCargoDim).toHaveBeenCalledWith('CPH-P', tx)
    expect(dimCargos.create.mock.calls[0][0].data).toMatchObject({
      codigoCargo: 'CPH-P-09999', estado: 'Vigente', subEstado: 'Vacante', efector: 'HGA', codigoRegistro: '37', tipoCargoid: 5, especialidadId: 7,
    })
    expect(dimConcurso.createMany.mock.calls[0][0].data[0].codigoCargo).toBe('CPH-P-09999')
    expect(dimActualizadorPropuestaCargo.update.mock.calls[0][0]).toMatchObject({ where: { id: 'p1' }, data: { estado: 'creada', codigoCargoCreado: 'CPH-P-09999' } })
    expect((r.informe as any).cph.cargosCreados).toEqual([{ filaOrigen: 1, codigoCargo: 'CPH-P-09999' }])
  })

  it('cargo creado para una baja sin cargo previo: queda en el mapeo y en la actividad cerrada de esa persona', async () => {
    const it1 = nuevo('n1', 1, propuestaRes)
    const payload = it1.payload as Record<string, unknown>
    payload.idSialRolBaja = '001781698-1'
    payload.eeBaja = 'EX-2026-55017904'
    cargarItems([it1])
    dimActualizadorPropuestaCargo.findMany.mockResolvedValue([{ id: 'p1', itemId: 'n1', estado: 'aceptada', motivo: 'sin_cargo', prefijo: 'CPH-P', datos: datosProp }])
    await confirmarSesion('s1')
    expect(dimMapeoCargo.create.mock.calls[0][0].data).toMatchObject({ codigoCargo: 'CPH-P-09999', idSialRol: '001781698-1', fuente: 'actualizador_baja' })
    expect(dimActividadHechos.updateMany).toHaveBeenCalledWith({
      where: { idSialRol: '001781698-1', codigoCargo: null, fechaHasta: { not: null } }, data: { codigoCargo: 'CPH-P-09999' },
    })
  })
  it('una propuesta no aceptada no crea cargo ni concurso y queda informada', async () => {
    cargarItems([nuevo('n1', 1, propuestaRes)])
    dimActualizadorPropuestaCargo.findMany.mockResolvedValue([{ id: 'p1', itemId: 'n1', estado: 'rechazada', prefijo: 'CPH-P', datos: datosProp }])
    dimActualizadorPropuestaCargo.groupBy.mockResolvedValue([{ estado: 'rechazada', _count: { _all: 1 } }])
    const r = await confirmarSesion('s1')
    expect(dimCargos.create).not.toHaveBeenCalled()
    expect(dimConcurso.createMany).not.toHaveBeenCalled()
    expect((r.informe as any).cph.omitidos).toHaveLength(1)
    expect(dimActualizadorSesion.update.mock.calls.at(-1)![0].data.informe.propuestas).toMatchObject({ rechazada: 1, pendiente: 0 })
  })

  it('crea el R- una sola vez, lo informa y no abre dos concursos sobre él', async () => {
    const res = { tipo: 'retencion', codigoCargo: 'R-CPH-P-00001', cargoRetenido: 'CPH-P-00001', fuente: 'actividad' }
    cargarItems([nuevo('n1', 1, res, 'R-CPH-P-00001'), nuevo('n2', 2, res, 'R-CPH-P-00001')])
    dimCargos.findUnique.mockImplementation(async ({ where }: any) =>
      where.codigoCargo === 'CPH-P-00001' ? { codigoCargo: 'CPH-P-00001', codigoRegistro: '37', efector: 'HGA', tipoCargoid: 5, especialidadId: 7, cargoBaseCodigo: null } : null)
    const r = await confirmarSesion('s1')
    expect(dimCargos.create).toHaveBeenCalledTimes(1)
    expect(dimCargos.create.mock.calls[0][0].data).toMatchObject({
      codigoCargo: 'R-CPH-P-00001', tipoOrigen: 'R', cargoRetenidoCodigo: 'CPH-P-00001', cargoBaseCodigo: 'CPH-P-00001', estado: 'Vigente', subEstado: 'Vacante',
    })
    expect((r.informe as any).cph.rCreados).toEqual(['R-CPH-P-00001'])
    expect(dimConcurso.createMany.mock.calls[0][0].data).toHaveLength(1)
    expect((r.informe as any).cph.omitidos).toHaveLength(1)
  })

  it('un cargo vinculado que ya tiene concurso abierto no se carga (no rompe la transacción)', async () => {
    cargarItems([nuevo('n1', 1, { tipo: 'vinculado', codigoCargo: 'CPH-P-00001', fuente: 'actividad' }, 'CPH-P-00001')])
    dimConcurso.findFirst.mockResolvedValue({ id: 'otro' })
    const r = await confirmarSesion('s1')
    expect(dimConcurso.createMany).not.toHaveBeenCalled()
    expect((r.informe as any).cph.omitidos[0].motivo).toMatch(/concurso abierto/)
    expect(r.estado).toBe('completado')
  })
})

describe('propuestas: aceptar / rechazar', () => {
  beforeEach(() => {
    dimActualizadorSesion.findUnique.mockResolvedValue({ estado: 'pendiente_confirmacion' })
    dimActualizadorPropuestaCargo.findFirst.mockResolvedValue({ id: 'p1', itemId: 'n1', estado: 'pendiente', prefijo: 'CPH-P' })
  })
  it('aceptar marca la propuesta y deja el ítem para aplicar', async () => {
    await resolverPropuesta('s1', 'p1', 'aceptar')
    expect(dimActualizadorPropuestaCargo.update.mock.calls[0][0]).toMatchObject({ where: { id: 'p1' }, data: { estado: 'aceptada' } })
    expect(dimActualizadorItem.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: { aplicar: true } })
  })
  it('rechazar marca la propuesta y saca el ítem de lo que se aplica', async () => {
    await resolverPropuesta('s1', 'p1', 'rechazar')
    expect(dimActualizadorPropuestaCargo.update.mock.calls[0][0]).toMatchObject({ data: { estado: 'rechazada' } })
    expect(dimActualizadorItem.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: { aplicar: false } })
  })
  it('no se puede aceptar una propuesta sin regla de código', async () => {
    dimActualizadorPropuestaCargo.findFirst.mockResolvedValue({ id: 'p1', itemId: 'n1', estado: 'pendiente', prefijo: null })
    await expect(resolverPropuesta('s1', 'p1', 'aceptar')).rejects.toMatchObject({ statusCode: 400 })
  })
  it('aceptar todas acepta solo las pendientes con regla', async () => {
    dimActualizadorPropuestaCargo.findMany.mockResolvedValue([{ id: 'p1', itemId: 'n1' }, { id: 'p2', itemId: 'n2' }])
    const r = await aceptarTodasPropuestas('s1')
    expect(r).toEqual({ aceptadas: 2 })
    expect(dimActualizadorPropuestaCargo.findMany.mock.calls[0][0].where).toEqual({ sesionId: 's1', estado: 'pendiente', prefijo: { not: null } })
    expect(dimActualizadorItem.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['n1', 'n2'] } }, data: { aplicar: true } })
  })
  it('solo se resuelven con la sesión pendiente de confirmación', async () => {
    dimActualizadorSesion.findUnique.mockResolvedValue({ estado: 'completado' })
    await expect(resolverPropuesta('s1', 'p1', 'aceptar')).rejects.toMatchObject({ statusCode: 400 })
    await expect(aceptarTodasPropuestas('s1')).rejects.toMatchObject({ statusCode: 400 })
    expect(dimActualizadorPropuestaCargo.update).not.toHaveBeenCalled()
  })
  it('listarPropuestas filtra por sesión y estado', async () => {
    dimActualizadorPropuestaCargo.count.mockResolvedValue(0)
    dimActualizadorPropuestaCargo.findMany.mockResolvedValue([])
    await listarPropuestas('s1', { estado: 'pendiente', limit: 10, offset: 0 })
    expect(dimActualizadorPropuestaCargo.findMany.mock.calls[0][0].where).toEqual({ sesionId: 's1', estado: 'pendiente' })
  })
})
