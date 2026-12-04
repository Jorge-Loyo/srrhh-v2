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
const dimActualizadorItem = { createMany: vi.fn(), findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn(), updateMany: vi.fn() }
const dimConcurso = { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), delete: vi.fn() }
const dimConcursoCph = { createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn() }
const dimConcursoCeetps = { createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn() }
const dimEfectores = { findMany: vi.fn() }
const dimTiposCargos = { findMany: vi.fn() }
const dimEspecialidades = { findMany: vi.fn() }
const dimPuestos = { findMany: vi.fn() }
const dimMapeoCargo = { findMany: vi.fn() }
const dimActividadHechos = { findMany: vi.fn() }

const tx = { dimConcurso, dimConcursoCph, dimConcursoCeetps, dimActualizadorItem }
const $transaction = vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx))

vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimActualizadorSesion, dimActualizadorArchivo, dimActualizadorItem, dimConcurso, dimConcursoCph, dimConcursoCeetps,
    dimEfectores, dimTiposCargos, dimEspecialidades, dimPuestos, dimMapeoCargo, dimActividadHechos, $transaction,
    $executeRaw: vi.fn(async () => 0),
  },
}))

const filasCph: any[] = []
const filasCeetps: any[] = []
vi.mock('../modules/actualizadores/concursos/parse-cph.js', () => ({ parsearCph: () => filasCph }))
vi.mock('../modules/actualizadores/concursos/parse-ceetps.js', () => ({ parsearCeetps: () => filasCeetps }))
vi.mock('../modules/actualizadores/buffers.js', () => ({
  guardarBuffer: vi.fn(),
  leerBuffers: () => new Map([['cph', Buffer.from('a')], ['ceetps', Buffer.from('b')]]),
  limpiarBuffers: vi.fn(),
}))

const { generarPreview, confirmarSesion, datosDeCambios, esConfirmacionHuerfana } = await import('../modules/actualizadores/actualizadores.service.js')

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
  dimActividadHechos.findMany.mockResolvedValue([])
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
