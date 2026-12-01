import { describe, it, expect, vi, beforeEach } from 'vitest'

// G-J3: alta/modificación de nodos de la estructura (dim_organigrama).
const tx = { dimOrganigrama: { update: vi.fn() } }
const prismaMock = {
  dimOrganigrama: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
}
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const svc = await import('../modules/organigrama/estructura.service.js')
const { crearNodoOrganigramaSchema, modificarNodoOrganigramaSchema } = await import('../modules/organigrama/organigrama.schema.js')

const raiz = { id: 'r', lvl: 3, tipo: 'Hospital', codigoReparticion: 'H1', descRep: 'hospital uno', sigla: 'HUNO',
  padre: 'M', path: 'M\\H1', pathNombres: 'ministerio\\hospital uno', universoTotalizador: 'HOSPITALES DE AGUDOS',
  regimenEmpleo: 'Carrera de Profesionales de la Salud' }
const dep = (cod: string, padre: string) => ({ ...raiz, id: cod, lvl: 4, tipo: 'Dept', codigoReparticion: cod, descRep: cod.toLowerCase(),
  padre, path: `M\\H1\\${cod}`, pathNombres: `ministerio\\hospital uno\\${cod.toLowerCase()}` })

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
  tx.dimOrganigrama.update.mockImplementation(async ({ data }: any) => ({ ...raiz, ...data }))
})

describe('schemas de estructura', () => {
  it('crear exige código, padre, tipo y descripción', () => {
    expect(() => crearNodoOrganigramaSchema.parse({ codigoReparticion: 'X' })).toThrow()
    expect(crearNodoOrganigramaSchema.parse({ codigoReparticion: 'X', padreCodigo: 'H1', tipo: 'Dept', descRep: 'Nuevo' }).padreCodigo).toBe('H1')
  })
  it('modificar exige al menos un campo', () => {
    expect(() => modificarNodoOrganigramaSchema.parse({})).toThrow()
    expect(modificarNodoOrganigramaSchema.parse({ descRep: 'x' })).toEqual({ descRep: 'x' })
  })
})

describe('crearNodoOrganigramaService', () => {
  const body = { codigoReparticion: 'D9', padreCodigo: 'H1', tipo: 'Dept', descRep: 'Departamento Nuevo' }

  it('deriva lvl, path, sigla y universo del padre', async () => {
    prismaMock.dimOrganigrama.findUnique.mockImplementation(async ({ where }: any) =>
      where.codigoReparticion === 'D9' ? null : raiz)
    prismaMock.dimOrganigrama.create.mockImplementation(async ({ data }: any) => data)
    const r: any = await svc.crearNodoOrganigramaService(body)
    expect(r).toMatchObject({ lvl: 4, sigla: 'HUNO', padre: 'H1', path: 'M\\H1\\D9',
      pathNombres: 'ministerio\\hospital uno\\departamento nuevo', descRep: 'departamento nuevo',
      universoTotalizador: 'HOSPITALES DE AGUDOS' })
  })
  it('409 si el código existe, 404 si no hay padre, 400 si es AREA', async () => {
    prismaMock.dimOrganigrama.findUnique.mockResolvedValueOnce({ id: 'x' })
    await expect(svc.crearNodoOrganigramaService(body)).rejects.toMatchObject({ statusCode: 409 })
    prismaMock.dimOrganigrama.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(svc.crearNodoOrganigramaService(body)).rejects.toMatchObject({ statusCode: 404 })
    await expect(svc.crearNodoOrganigramaService({ ...body, tipo: 'AREA' })).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('modificarNodoOrganigramaService', () => {
  it('404 si el nodo no existe', async () => {
    prismaMock.dimOrganigrama.findUnique.mockResolvedValue(null)
    await expect(svc.modificarNodoOrganigramaService('Z', { descRep: 'x' })).rejects.toMatchObject({ statusCode: 404 })
  })
  it('renombrar actualiza pathNombres propio y de descendientes', async () => {
    prismaMock.dimOrganigrama.findUnique.mockResolvedValue(raiz)
    prismaMock.dimOrganigrama.findMany.mockResolvedValue([dep('D1', 'H1')])
    await svc.modificarNodoOrganigramaService('H1', { descRep: 'Hospital Dos' })
    const [propio, hijo] = tx.dimOrganigrama.update.mock.calls.map((c) => c[0])
    expect(propio.data).toMatchObject({ descRep: 'hospital dos', pathNombres: 'ministerio\\hospital dos', path: 'M\\H1' })
    expect(hijo.data).toMatchObject({ pathNombres: 'ministerio\\hospital dos\\d1', path: 'M\\H1\\D1', lvl: 4 })
  })
  it('mover a otro padre recalcula lvl y path del subárbol', async () => {
    const nuevoPadre = { ...raiz, id: 'p', lvl: 5, codigoReparticion: 'P', sigla: 'OTRA', path: 'M\\X\\P', pathNombres: 'm\\x\\p' }
    prismaMock.dimOrganigrama.findUnique.mockImplementation(async ({ where }: any) => where.codigoReparticion === 'H1' ? raiz : nuevoPadre)
    prismaMock.dimOrganigrama.findMany.mockResolvedValue([dep('D1', 'H1')])
    await svc.modificarNodoOrganigramaService('H1', { padreCodigo: 'P' })
    const [propio, hijo] = tx.dimOrganigrama.update.mock.calls.map((c) => c[0])
    expect(propio.data).toMatchObject({ padre: 'P', lvl: 6, path: 'M\\X\\P\\H1', pathNombres: 'm\\x\\p\\hospital uno', sigla: 'OTRA' })
    expect(hijo.data).toMatchObject({ lvl: 7, path: 'M\\X\\P\\H1\\D1', pathNombres: 'm\\x\\p\\hospital uno\\d1' })
  })
  it('rechaza ciclos: el padre no puede ser descendiente ni el mismo nodo', async () => {
    prismaMock.dimOrganigrama.findUnique.mockResolvedValue(raiz)
    prismaMock.dimOrganigrama.findMany.mockResolvedValue([dep('D1', 'H1')])
    await expect(svc.modificarNodoOrganigramaService('H1', { padreCodigo: 'D1' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(svc.modificarNodoOrganigramaService('H1', { padreCodigo: 'H1' })).rejects.toMatchObject({ statusCode: 400 })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
})
