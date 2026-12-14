import { describe, it, expect, vi, beforeEach } from 'vitest'

// G-J1: transferencias declaradas (dim_transferencias_declaradas).
const tx = {
  dimCargos: { findUnique: vi.fn(), create: vi.fn() },
  dimTransferenciaDeclarada: { update: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
  dimActividadHechos: { findFirst: vi.fn(), updateMany: vi.fn() },
  dimIncidencia: { updateMany: vi.fn() },
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
}
const prismaMock = {
  dimEfectores: { findMany: vi.fn() },
  dimCarreras: { findUnique: vi.fn() },
  dimTransferenciaDeclarada: {
    findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn(),
    create: vi.fn(), update: vi.fn(), delete: vi.fn(),
  },
  dimCargaSesion: { findFirst: vi.fn(), findMany: vi.fn() },
  dimCargaPadronSnapshot: { findMany: vi.fn() },
  dimPuestos: { findMany: vi.fn(), findUnique: vi.fn() },
  $transaction: vi.fn(),
}
const asegurarCargoEnPou = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/pou/pou.service.js', () => ({ asegurarCargoEnPou }))

const svc = await import('../modules/transferencias/transferencias.service.js')
const { declararTransferenciaSchema } = await import('../modules/transferencias/transferencias.schema.js')

const base = { id: 't1', apellido: 'garcia', nombre: 'juan', cuil: '20123456789', siglaOrigen: 'HGAIP',
  siglaDestino: 'HGATA', estado: 'declarada', createdAt: new Date(), aparecioEnPadronAt: null,
  aparecioSesionId: null, idSialRolPadron: null, codigoCargo: null, confirmadaAt: null, codigoRegistro: null }

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
  tx.dimTransferenciaDeclarada.update.mockImplementation(async ({ data }: any) => ({ ...base, estado: 'en_padron', idSialRolPadron: '123', ...data }))
  tx.dimTransferenciaDeclarada.updateMany.mockResolvedValue({ count: 1 })
  tx.$executeRaw.mockResolvedValue(1)
  tx.$queryRaw.mockResolvedValue([{ max_seq: 10 }])
  tx.dimActividadHechos.findFirst.mockResolvedValue(null)
  tx.dimCargos.findUnique.mockResolvedValue(null)
  prismaMock.dimCarreras.findUnique.mockResolvedValue({ codigoRegistro: '37' })
  tx.dimTransferenciaDeclarada.findUniqueOrThrow.mockImplementation(async () => ({ ...base, estado: 'confirmada', codigoCargo: 'R1' }))
})

describe('declararTransferenciaSchema', () => {
  it('acepta el body del formulario y limpia CUIL y siglas', () => {
    const r = declararTransferenciaSchema.parse({ apellido: 'GARCIA', nombre: 'JUAN', cuil: '20-12345678-9', siglaOrigen: 'hgaip', siglaDestino: 'hgata' })
    expect(r).toMatchObject({ cuil: '20123456789', siglaOrigen: 'HGAIP', siglaDestino: 'HGATA' })
  })
  it('rechaza CUIL corto y siglas iguales', () => {
    const ok = { apellido: 'A', nombre: 'B', cuil: '20-12345678-9', siglaOrigen: 'HGAIP', siglaDestino: 'HGATA' }
    expect(() => declararTransferenciaSchema.parse({ ...ok, cuil: '123' })).toThrow()
    expect(() => declararTransferenciaSchema.parse({ ...ok, siglaDestino: 'HGAIP' })).toThrow()
  })
})

describe('declararTransferenciaService', () => {
  const body = { apellido: 'GARCIA', nombre: 'JUAN', cuil: '20123456789', siglaOrigen: 'HGAIP', siglaDestino: 'HGATA' }

  it('rechaza siglas fuera de dim_efectores', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }])
    await expect(svc.declararTransferenciaService(body, 'u1')).rejects.toMatchObject({ statusCode: 400 })
  })
  it('rechaza duplicadas pendientes (409)', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }, { sigla: 'HGATA' }])
    prismaMock.dimTransferenciaDeclarada.findFirst.mockResolvedValue({ id: 'x' })
    await expect(svc.declararTransferenciaService(body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('crea en estado declarada y devuelve el DTO', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }, { sigla: 'HGATA' }])
    prismaMock.dimTransferenciaDeclarada.findFirst.mockResolvedValue(null)
    prismaMock.dimTransferenciaDeclarada.create.mockResolvedValue({ id: 't1' })
    prismaMock.dimCargaSesion.findMany.mockResolvedValue([])
    prismaMock.dimTransferenciaDeclarada.findUniqueOrThrow.mockResolvedValue(base)
    const r = await svc.declararTransferenciaService(body, 'u1')
    expect(prismaMock.dimTransferenciaDeclarada.create.mock.calls[0]![0].data)
      .toMatchObject({ cuil: '20123456789', apellido: 'garcia', declaradaPorId: 'u1' })
    expect(r).toMatchObject({ id: 't1', estado: 'declarada', enPadron: false })
  })
  it('guarda la carrera declarada (X-5)', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }, { sigla: 'HGATA' }])
    prismaMock.dimTransferenciaDeclarada.findFirst.mockResolvedValue(null)
    prismaMock.dimTransferenciaDeclarada.create.mockResolvedValue({ id: 't1' })
    prismaMock.dimCargaSesion.findMany.mockResolvedValue([])
    prismaMock.dimTransferenciaDeclarada.findUniqueOrThrow.mockResolvedValue({ ...base, codigoRegistro: '37' })
    const r = await svc.declararTransferenciaService({ ...body, codigoRegistro: '37' }, 'u1')
    expect(prismaMock.dimTransferenciaDeclarada.create.mock.calls[0]![0].data).toMatchObject({ codigoRegistro: '37' })
    expect(r).toMatchObject({ codigoRegistro: '37' })
  })
  it('rechaza una carrera que no existe en dim_carreras (400)', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }, { sigla: 'HGATA' }])
    prismaMock.dimCarreras.findUnique.mockResolvedValue(null)
    await expect(svc.declararTransferenciaService({ ...body, codigoRegistro: 'ZZ' }, 'u1')).rejects.toMatchObject({ statusCode: 400 })
    expect(prismaMock.dimTransferenciaDeclarada.create).not.toHaveBeenCalled()
  })
  it('detecta contra la última carga con archivo Cargos_salud aunque la sesión tenga otro tipo (B-5)', async () => {
    prismaMock.dimEfectores.findMany.mockResolvedValue([{ sigla: 'HGAIP' }, { sigla: 'HGATA' }])
    prismaMock.dimTransferenciaDeclarada.findFirst.mockResolvedValue(null)
    prismaMock.dimTransferenciaDeclarada.create.mockResolvedValue({ id: 't1' })
    prismaMock.dimCargaSesion.findMany.mockResolvedValue([
      { id: 's-pou', tipo: 'ocupacion_pou', archivos: [{ filename: 'Ocupacion_POU_16-11.xlsx' }] },
      { id: 's-multi', tipo: 'bajas_salud', archivos: [{ filename: 'Bajas_salud_20261122.xlsx' }, { filename: 'Cargos_salud_20261122.xlsx' }] },
    ])
    prismaMock.dimTransferenciaDeclarada.findMany.mockResolvedValue([base])
    prismaMock.dimCargaPadronSnapshot.findMany.mockResolvedValue([{ cuil: '20123456789', idSialRol: 'R1', cargoHasta: null }])
    prismaMock.dimPuestos.findMany.mockResolvedValue([{ idSialRol: 'R1', hospitalSigla: 'HGATA' }])
    prismaMock.dimTransferenciaDeclarada.findUniqueOrThrow.mockResolvedValue({ ...base, estado: 'en_padron' })
    await svc.declararTransferenciaService(body, 'u1')
    expect(prismaMock.dimCargaPadronSnapshot.findMany.mock.calls[0]![0].where).toMatchObject({ sesionId: 's-multi' })
    expect(prismaMock.dimTransferenciaDeclarada.update.mock.calls[0]![0]).toMatchObject({ data: { estado: 'en_padron' } })
  })
})

describe('listTransferenciasService', () => {
  it('filtra por estado y marca enPadron', async () => {
    prismaMock.dimTransferenciaDeclarada.findMany.mockResolvedValue([{ ...base, estado: 'en_padron' }])
    const r = await svc.listTransferenciasService({ estado: 'en_padron' })
    expect(prismaMock.dimTransferenciaDeclarada.findMany.mock.calls[0]![0].where).toEqual({ estado: 'en_padron' })
    expect(r[0]).toMatchObject({ enPadron: true })
  })
})

describe('detectarTransferenciasEnPadron', () => {
  it('marca en_padron solo si el CUIL figura en la sigla destino', async () => {
    prismaMock.dimTransferenciaDeclarada.findMany.mockResolvedValue([
      base, { ...base, id: 't2', cuil: '27999999999' },
    ])
    prismaMock.dimCargaPadronSnapshot.findMany.mockResolvedValue([
      { cuil: '20123456789', idSialRol: 'R1', cargoHasta: null },
      { cuil: '27999999999', idSialRol: 'R2', cargoHasta: null },
    ])
    prismaMock.dimPuestos.findMany.mockResolvedValue([
      { idSialRol: 'R1', hospitalSigla: 'HGATA' },
      { idSialRol: 'R2', hospitalSigla: 'HGAIP' }, // sigla distinta al destino
    ])
    const n = await svc.detectarTransferenciasEnPadron('s1')
    expect(n).toBe(1)
    expect(prismaMock.dimTransferenciaDeclarada.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.dimTransferenciaDeclarada.update.mock.calls[0]![0]).toMatchObject({
      where: { id: 't1' },
      data: { estado: 'en_padron', aparecioSesionId: 's1', idSialRolPadron: 'R1' },
    })
  })
  it('sin pendientes no consulta el snapshot', async () => {
    prismaMock.dimTransferenciaDeclarada.findMany.mockResolvedValue([])
    expect(await svc.detectarTransferenciasEnPadron('s1')).toBe(0)
    expect(prismaMock.dimCargaPadronSnapshot.findMany).not.toHaveBeenCalled()
  })
})

describe('confirmarTransferenciaService', () => {
  const enPadron = { ...base, estado: 'en_padron', idSialRolPadron: 'R1' }
  const puesto = { idSialRol: 'R1', codigoRegistro: '24', literalPuesto: 'sin regla', especialidad: null, hospitalSigla: 'HGATA' }
  const puestoMedico = { ...puesto, codigoRegistro: '37', literalPuesto: 'Médico' }

  it('404 si no existe, 409 si no apareció o ya está confirmada', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(null)
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 404 })
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(base)
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, estado: 'confirmada' })
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('sin regla de acrónimo crea el cargo con el id_sial_rol y vincula la transferencia', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puesto)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    const r = await svc.confirmarTransferenciaService('t1', 'u1')
    expect(asegurarCargoEnPou).not.toHaveBeenCalled()
    expect(tx.dimCargos.create.mock.calls[0]![0].data)
      .toMatchObject({ codigoCargo: 'R1', efector: 'HGATA', codigoRegistro: '24', estado: 'Vigente', subEstado: 'Ocupado' })
    expect(tx.dimTransferenciaDeclarada.updateMany.mock.calls[0]![0].data)
      .toMatchObject({ estado: 'confirmada', codigoCargo: 'R1', confirmadaPorId: 'u1' })
    expect(r.codigoCargo).toBe('R1')
  })
  it('carrera declarada 37 y literal Médico crea CPH-P con el siguiente número (X-5)', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '37' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    tx.$queryRaw.mockResolvedValue([{ max_seq: 10975 }])
    const r = await svc.confirmarTransferenciaService('t1', 'u1')
    expect(tx.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'CPH-P-10976', codigoRegistro: '37', efector: 'HGATA' })
    expect(tx.dimTransferenciaDeclarada.updateMany.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'CPH-P-10976' })
  })
  it('carrera declarada 87 da prefijo ENF (X-5)', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '87' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    tx.$queryRaw.mockResolvedValue([{ max_seq: null }])
    await svc.confirmarTransferenciaService('t1')
    expect(tx.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'ENF-00001', codigoRegistro: '87' })
  })
  it('carrera 24 con literal sin regla cae al id_sial_rol (X-5)', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '24' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    await svc.confirmarTransferenciaService('t1')
    expect(tx.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'R1', codigoRegistro: '24' })
    expect(tx.$queryRaw).not.toHaveBeenCalled()
  })
  it('puesto con cargo existente en el destino no crea un segundo cargo aunque haya prefijo (X-5)', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '37' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGATA' })
    await svc.confirmarTransferenciaService('t1', 'u1')
    expect(tx.dimCargos.create).not.toHaveBeenCalled()
    expect(tx.$queryRaw).not.toHaveBeenCalled()
    expect(tx.dimTransferenciaDeclarada.updateMany.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'R1' })
  })
  it('sin carrera declarada usa la carrera del puesto (X-5)', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    tx.$queryRaw.mockResolvedValue([{ max_seq: 4 }])
    await svc.confirmarTransferenciaService('t1')
    expect(tx.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'CPH-P-00005', codigoRegistro: '37' })
  })
  it('si el cargo ya existe en el destino solo lo vincula', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puesto)
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGATA' })
    await svc.confirmarTransferenciaService('t1')
    expect(tx.dimCargos.create).not.toHaveBeenCalled()
  })
  it('el puesto ya tiene cargo en su actividad abierta: usa ese y no crea otro', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '87' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimActividadHechos.findFirst.mockResolvedValue({ codigoCargo: 'ENF-10131' })
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGATA' })
    await svc.confirmarTransferenciaService('t1', 'u1')
    expect(tx.dimActividadHechos.findFirst.mock.calls[0]![0].where).toEqual({ idSialRol: 'R1', fechaHasta: null })
    expect(tx.dimCargos.findUnique.mock.calls[0]![0].where).toEqual({ codigoCargo: 'ENF-10131' })
    expect(tx.dimCargos.create).not.toHaveBeenCalled()
    expect(tx.$queryRaw).not.toHaveBeenCalled()
    expect(tx.dimActividadHechos.updateMany).not.toHaveBeenCalled()
    expect(tx.dimTransferenciaDeclarada.updateMany.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'ENF-10131' })
  })
  it('409 si el cargo de la actividad está en otro efector', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimActividadHechos.findFirst.mockResolvedValue({ codigoCargo: 'CPH-P-00001' })
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGAIP' })
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.dimCargos.findUnique.mock.calls[0]![0].where).toEqual({ codigoCargo: 'CPH-P-00001' })
    expect(tx.dimCargos.create).not.toHaveBeenCalled()
  })
  it('actividad abierta sin cargo: lo crea, lo vincula y resuelve el puesto sin cargo', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ ...enPadron, codigoRegistro: '37' })
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puestoMedico)
    tx.dimActividadHechos.findFirst.mockResolvedValue({ codigoCargo: null })
    tx.$queryRaw.mockResolvedValue([{ max_seq: 4 }])
    await svc.confirmarTransferenciaService('t1')
    expect(tx.dimCargos.create.mock.calls[0]![0].data).toMatchObject({ codigoCargo: 'CPH-P-00005' })
    expect(tx.dimActividadHechos.updateMany.mock.calls[0]![0]).toEqual({
      where: { idSialRol: 'R1', fechaHasta: null, codigoCargo: null }, data: { codigoCargo: 'CPH-P-00005' },
    })
    expect(tx.dimIncidencia.updateMany.mock.calls[0]![0]).toMatchObject({
      where: { idSialRol: 'R1', tipo: 'puesto_nuevo_gestionable', estado: 'pendiente' },
      data: { estado: 'resuelta', codigoCargo: 'CPH-P-00005' },
    })
  })
  it('409 si el cargo existe en otro efector', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puesto)
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGAIP' })
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('409 si otra confirmación concurrente ganó la carrera', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puesto)
    tx.dimCargos.findUnique.mockResolvedValue({ efector: 'HGATA' })
    tx.dimTransferenciaDeclarada.updateMany.mockResolvedValue({ count: 0 })
    await expect(svc.confirmarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
  })
  it('X-7: no valida contra el POU aunque el POU rechazaría el cargo', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue(enPadron)
    prismaMock.dimPuestos.findUnique.mockResolvedValue(puesto)
    tx.dimCargos.findUnique.mockResolvedValue(null)
    asegurarCargoEnPou.mockRejectedValue(Object.assign(new Error('POU'), { statusCode: 422 }))
    await expect(svc.confirmarTransferenciaService('t1')).resolves.toBeTruthy()
    expect(asegurarCargoEnPou).not.toHaveBeenCalled()
    expect(tx.dimCargos.create).toHaveBeenCalledTimes(1)
  })
})

describe('eliminarTransferenciaService', () => {
  it('elimina pendientes y rechaza confirmadas', async () => {
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ estado: 'declarada' })
    await svc.eliminarTransferenciaService('t1')
    expect(prismaMock.dimTransferenciaDeclarada.delete).toHaveBeenCalledWith({ where: { id: 't1' } })
    prismaMock.dimTransferenciaDeclarada.findUnique.mockResolvedValue({ estado: 'confirmada' })
    await expect(svc.eliminarTransferenciaService('t1')).rejects.toMatchObject({ statusCode: 409 })
  })
})
