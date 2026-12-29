import { describe, it, expect, vi, beforeEach } from 'vitest'

// =============================================================================
// B-17 / B-23 / B-24 — crearDimConcursoDesdeBaja: al registrar una baja que genera
// concurso se crea el DimConcurso (+ hijo CPH/CEETPS) en la misma transacción.
// Y parsearNodoEstructura (observaciones "nodo:<sigla>|<codRep>|<path>").
// Se mockea Prisma: no se toca la base.
// =============================================================================

const codigoRegistro = { findUnique: vi.fn() }
const dimGestionables = { findUnique: vi.fn() }
const dimCargos = { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() }
const dimConcurso = { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), createManyAndReturn: vi.fn() }
const dimConcursoCph = { create: vi.fn(), createMany: vi.fn() }
const dimConcursoCeetps = { create: vi.fn(), createMany: vi.fn() }
const dimTiposCargos = { findFirst: vi.fn() }
const dimEspecialidades = { findFirst: vi.fn() }
const tx = { codigoRegistro, dimGestionables, dimCargos, dimConcurso, dimConcursoCph, dimConcursoCeetps, dimTiposCargos, dimEspecialidades }

vi.mock('../shared/prisma.js', () => ({ prisma: {} }))

const { crearDimConcursoDesdeBaja } = await import('../modules/dim-incidencias/dim-incidencias.service.js')
const { crearDimConcursosParaCargosTx, resolverTipoCargoEspecialidad } = await import('../dominio/dim-incidencias/crearConcursos.js')
const { parsearNodoEstructura } = await import('../dominio/autorizaciones/permisos.js')

const datosBase = {
  cargoId: 'c1',
  cargoCodigo: 'MED-001',
  codigoRegistroId: 'cr1',
  hospitalSigla: 'HZ',
  literalPuesto: 'Médico',
  especialidad: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  codigoRegistro.findUnique.mockResolvedValue({ codigo: '37' })
  dimGestionables.findUnique.mockResolvedValue({ tipoConcurso: 'CPH' })
  dimCargos.findFirst.mockResolvedValue(null)
  dimCargos.findUnique.mockResolvedValue(null)
  dimConcurso.findFirst.mockResolvedValue(null)
  dimConcurso.create.mockResolvedValue({ id: 99 })
  dimCargos.findMany.mockResolvedValue([])
  dimConcurso.findMany.mockResolvedValue([])
  dimConcurso.createManyAndReturn.mockImplementation(async ({ data }: { data: unknown[] }) => data.map((_, i) => ({ id: `n${i}` })))
  dimTiposCargos.findFirst.mockResolvedValue({ id: 5 })
  dimEspecialidades.findFirst.mockResolvedValue(null)
})

describe('crearDimConcursoDesdeBaja', () => {
  it('sin código de registro → null y no escribe', async () => {
    const r = await crearDimConcursoDesdeBaja(tx as never, { ...datosBase, codigoRegistroId: null })
    expect(r).toBeNull()
    expect(dimConcurso.create).not.toHaveBeenCalled()
  })

  it('código de registro inexistente → null', async () => {
    codigoRegistro.findUnique.mockResolvedValue(null)
    expect(await crearDimConcursoDesdeBaja(tx as never, datosBase)).toBeNull()
    expect(dimConcurso.create).not.toHaveBeenCalled()
  })

  it('carrera no gestionable → null', async () => {
    dimGestionables.findUnique.mockResolvedValue(null)
    expect(await crearDimConcursoDesdeBaja(tx as never, datosBase)).toBeNull()
    dimGestionables.findUnique.mockResolvedValue({ tipoConcurso: null })
    expect(await crearDimConcursoDesdeBaja(tx as never, datosBase)).toBeNull()
    expect(dimConcurso.create).not.toHaveBeenCalled()
  })

  it('CR 22 se trata como 37 (duplicado del 37)', async () => {
    codigoRegistro.findUnique.mockResolvedValue({ codigo: '22' })
    await crearDimConcursoDesdeBaja(tx as never, datosBase)
    expect(dimGestionables.findUnique).toHaveBeenCalledWith({ where: { codigoRegistro: '37' } })
    expect(dimConcurso.create.mock.calls[0][0].data.codigoRegistro).toBe('37')
  })

  it('ya hay un concurso abierto del cargo → null (B-23: no duplica)', async () => {
    dimConcurso.findFirst.mockResolvedValue({ id: 7 })
    expect(await crearDimConcursoDesdeBaja(tx as never, datosBase)).toBeNull()
    expect(dimConcurso.create).not.toHaveBeenCalled()
    expect(dimConcurso.findFirst.mock.calls[0][0].where.estado.in).toEqual(['no_iniciado', 'activo', 'suspendido'])
  })

  it('carrera CPH → crea padre en no_iniciado + hijo CPH con fechaBaja', async () => {
    const fechaBaja = new Date('2026-11-01')
    const r = await crearDimConcursoDesdeBaja(tx as never, { ...datosBase, fechaBaja, eeBaja: 'EX-1' })
    expect(r).toEqual({ id: 99 })
    const data = dimConcurso.create.mock.calls[0][0].data
    expect(data).toMatchObject({ tipo: 'cph', motivoOrigen: 'baja', efector: 'HZ', codigoRegistro: '37', codigoCargo: 'MED-001', eeBaja: 'EX-1', estado: 'no_iniciado', tipoCargoid: 5 })
    expect(dimConcursoCph.create).toHaveBeenCalledWith({ data: { concursoId: 99, fechaBaja } })
    expect(dimConcursoCeetps.create).not.toHaveBeenCalled()
  })

  it('carrera CEETPS → crea el hijo CEETPS y no el CPH', async () => {
    dimGestionables.findUnique.mockResolvedValue({ tipoConcurso: 'CEETPS' })
    await crearDimConcursoDesdeBaja(tx as never, datosBase)
    expect(dimConcurso.create.mock.calls[0][0].data.tipo).toBe('ceetps')
    expect(dimConcursoCeetps.create).toHaveBeenCalledWith({ data: { concursoId: 99, fechaBaja: undefined } })
    expect(dimConcursoCph.create).not.toHaveBeenCalled()
  })

  it('el cargo gemelo en dim_cargos aporta código, puesto y especialidad', async () => {
    dimCargos.findFirst.mockResolvedValue({ codigoCargo: 'GEM-9', tipoCargoid: 12, especialidadId: 34 })
    await crearDimConcursoDesdeBaja(tx as never, datosBase)
    const data = dimConcurso.create.mock.calls[0][0].data
    expect(data).toMatchObject({ codigoCargo: 'GEM-9', tipoCargoid: 12, especialidadId: 34 })
    expect(dimTiposCargos.findFirst).not.toHaveBeenCalled()
  })

  it('motivoOrigen explícito (alta aprobada) se respeta', async () => {
    await crearDimConcursoDesdeBaja(tx as never, { ...datosBase, motivoOrigen: 'nuevo_cargo' })
    expect(dimConcurso.create.mock.calls[0][0].data.motivoOrigen).toBe('nuevo_cargo')
  })

  it('sin cargo gemelo ni código → se crea igual con codigoCargo null (sin chequeo de abierto)', async () => {
    await crearDimConcursoDesdeBaja(tx as never, { ...datosBase, cargoCodigo: null })
    expect(dimConcurso.findFirst).not.toHaveBeenCalled()
    expect(dimConcurso.create.mock.calls[0][0].data.codigoCargo).toBeNull()
  })
})

describe('crearDimConcursosParaCargosTx (alta aprobada con N cargos)', () => {
  const cargos = (n: number) => Array.from({ length: n }, (_, i) => ({ cargoId: `c${i}`, cargoCodigo: `COD-${i}` }))
  const comunes = { codigoRegistroId: 'cr1', hospitalSigla: 'HZ', literalPuesto: 'Médico', especialidad: null, motivoOrigen: 'nuevo_cargo' }

  it('sin cargos o carrera no gestionable → 0 y no escribe', async () => {
    expect(await crearDimConcursosParaCargosTx(tx as never, [], comunes)).toBe(0)
    dimGestionables.findUnique.mockResolvedValue(null)
    expect(await crearDimConcursosParaCargosTx(tx as never, cargos(2), comunes)).toBe(0)
    expect(dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
  })

  it('20 cargos → cantidad CONSTANTE de consultas (sin N+1): 1 padre + 1 hijos', async () => {
    expect(await crearDimConcursosParaCargosTx(tx as never, cargos(20), comunes)).toBe(20)
    expect(dimConcurso.createManyAndReturn).toHaveBeenCalledTimes(1)
    expect(dimConcurso.createManyAndReturn.mock.calls[0][0].data).toHaveLength(20)
    expect(dimConcursoCph.createMany).toHaveBeenCalledTimes(1)
    expect(dimConcursoCph.createMany.mock.calls[0][0].data).toHaveLength(20)
    expect(codigoRegistro.findUnique).toHaveBeenCalledTimes(1)
    expect(dimGestionables.findUnique).toHaveBeenCalledTimes(1)
    expect(dimCargos.findMany).toHaveBeenCalledTimes(1)
    expect(dimConcurso.findMany).toHaveBeenCalledTimes(1)
    expect(dimTiposCargos.findFirst).toHaveBeenCalledTimes(1) // puesto por nombre, una sola vez
    expect(dimConcurso.create).not.toHaveBeenCalled()
  })

  it('datos del padre: tipo, origen nuevo_cargo, CR 22 → 37, no_iniciado', async () => {
    codigoRegistro.findUnique.mockResolvedValue({ codigo: '22' })
    await crearDimConcursosParaCargosTx(tx as never, cargos(1), comunes)
    expect(dimConcurso.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({
      tipo: 'cph', motivoOrigen: 'nuevo_cargo', efector: 'HZ', codigoRegistro: '37', codigoCargo: 'COD-0', estado: 'no_iniciado', tipoCargoid: 5,
    })
  })

  it('saltea los cargos que ya tienen un concurso abierto', async () => {
    dimConcurso.findMany.mockResolvedValue([{ codigoCargo: 'COD-1' }])
    expect(await crearDimConcursosParaCargosTx(tx as never, cargos(3), comunes)).toBe(2)
    const codigos = dimConcurso.createManyAndReturn.mock.calls[0][0].data.map((d: { codigoCargo: string }) => d.codigoCargo)
    expect(codigos).toEqual(['COD-0', 'COD-2'])
  })

  it('todos con concurso abierto → 0 y no escribe', async () => {
    dimConcurso.findMany.mockResolvedValue([{ codigoCargo: 'COD-0' }])
    expect(await crearDimConcursosParaCargosTx(tx as never, cargos(1), comunes)).toBe(0)
    expect(dimConcurso.createManyAndReturn).not.toHaveBeenCalled()
  })

  it('el cargo gemelo en dim_cargos aporta código, puesto y especialidad (sin buscar por nombre)', async () => {
    dimCargos.findMany.mockResolvedValue([{ cargoIdSistema: 'c0', codigoCargo: 'GEM-0', tipoCargoid: 12, especialidadId: 34 }])
    await crearDimConcursosParaCargosTx(tx as never, cargos(1), comunes)
    expect(dimConcurso.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({ codigoCargo: 'GEM-0', tipoCargoid: 12, especialidadId: 34 })
    expect(dimTiposCargos.findFirst).not.toHaveBeenCalled()
  })

  it('carrera CEETPS → hijos CEETPS', async () => {
    dimGestionables.findUnique.mockResolvedValue({ tipoConcurso: 'CEETPS' })
    await crearDimConcursosParaCargosTx(tx as never, cargos(2), comunes)
    expect(dimConcursoCeetps.createMany.mock.calls[0][0].data).toHaveLength(2)
    expect(dimConcursoCph.createMany).not.toHaveBeenCalled()
  })

  it('el mismo código de cargo repetido en el lote se crea una sola vez', async () => {
    const repetidos = [{ cargoId: 'a', cargoCodigo: 'X' }, { cargoId: 'b', cargoCodigo: 'X' }]
    expect(await crearDimConcursosParaCargosTx(tx as never, repetidos, comunes)).toBe(1)
  })
})

describe('resolverTipoCargoEspecialidad', () => {
  it('sin puesto → ambos null, sin consultar', async () => {
    expect(await resolverTipoCargoEspecialidad(tx as never, '37', '  ', null)).toEqual({ tipoCargoid: null, especialidadId: null })
    expect(dimTiposCargos.findFirst).not.toHaveBeenCalled()
  })
  it('puesto que no existe en la carrera → ambos null', async () => {
    dimTiposCargos.findFirst.mockResolvedValue(null)
    expect(await resolverTipoCargoEspecialidad(tx as never, '37', 'Inexistente', 'X')).toEqual({ tipoCargoid: null, especialidadId: null })
  })
  it('puesto + especialidad existentes → ambos ids', async () => {
    dimEspecialidades.findFirst.mockResolvedValue({ id: 8 })
    expect(await resolverTipoCargoEspecialidad(tx as never, '37', 'Médico', 'Pediatría')).toEqual({ tipoCargoid: 5, especialidadId: 8 })
  })
  it('puesto sin especialidad → especialidadId null', async () => {
    expect(await resolverTipoCargoEspecialidad(tx as never, '37', 'Médico', null)).toEqual({ tipoCargoid: 5, especialidadId: null })
    expect(dimEspecialidades.findFirst).not.toHaveBeenCalled()
  })
})

describe('parsearNodoEstructura', () => {
  it('null / undefined / vacío / sin prefijo → null', () => {
    expect(parsearNodoEstructura(null)).toBeNull()
    expect(parsearNodoEstructura(undefined)).toBeNull()
    expect(parsearNodoEstructura('')).toBeNull()
    expect(parsearNodoEstructura('observación libre')).toBeNull()
  })
  it('formato válido → sigla y código de repartición', () => {
    expect(parsearNodoEstructura('nodo:HZ|1234|Hospital > Servicio')).toEqual({ sigla: 'HZ', codigoReparticion: '1234' })
  })
  it('con sufijo origen: se ignora', () => {
    expect(parsearNodoEstructura('nodo:HZ|1234|Hospital > Servicio|origen:abc')).toEqual({ sigla: 'HZ', codigoReparticion: '1234' })
  })
  it('menos de 3 partes o partes vacías → null', () => {
    expect(parsearNodoEstructura('nodo:HZ|1234')).toBeNull()
    expect(parsearNodoEstructura('nodo:|1234|path')).toBeNull()
    expect(parsearNodoEstructura('nodo:HZ||path')).toBeNull()
  })
})
