import { describe, it, expect, vi, beforeEach } from 'vitest'

// G-J2: el cargo debe existir en el POU vigente (dim_pou_ocupacion) antes del alta.
const prismaMock = { dimPouOcupacion: { findFirst: vi.fn() } }
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))

const { validarCargoEnPouService, asegurarCargoEnPou } = await import('../modules/pou/pou.service.js')
const { perfilEspecialidadPou } = await import('../dominio/pou/perfil.js')
const { pouValidarCargoQuerySchema } = await import('../modules/pou/pou.schema.js')

beforeEach(() => vi.clearAllMocks())

describe('perfilEspecialidadPou', () => {
  it('mapea guardia médica con especialidad', () => {
    expect(perfilEspecialidadPou('ESPECIALISTA EN LA GUARDIA MEDICO', 'Clínica Médica'))
      .toEqual({ perfil: 'especialista en la guardia medico', especialidad: 'clinica medica' })
  })
  it('mapea profesionales de la salud y jefaturas', () => {
    expect(perfilEspecialidadPou('Kinesiólogo de Guardia', null))
      .toEqual({ perfil: 'profesional de la salud', especialidad: 'kinesiologo/a' })
    expect(perfilEspecialidadPou('JEFE DE UNIDAD', null)).toEqual({ perfil: 'jefe de unidad', especialidad: 'jefe de unidad' })
    expect(perfilEspecialidadPou('Jefe de Sección', null)).toEqual({ perfil: 'jefe de seccion', especialidad: 'jefe de seccion' })
  })
  it('devuelve null si el cargo no es de guardia/jefatura', () => {
    expect(perfilEspecialidadPou('ADMINISTRATIVO', null)).toBeNull()
    expect(perfilEspecialidadPou(null, null)).toBeNull()
  })
})

describe('validarCargoEnPouService / asegurarCargoEnPou', () => {
  const guardia = { sigla: 'HGATA', literalPuesto: 'PROFESIONAL GUARDIA MEDICO' }

  it('no aplica a cargos fuera del POU y no consulta la BD', async () => {
    const v = await asegurarCargoEnPou({ sigla: 'HGATA', literalPuesto: 'ADMINISTRATIVO' })
    expect(v.aplica).toBe(false)
    expect(prismaMock.dimPouOcupacion.findFirst).not.toHaveBeenCalled()
  })
  it('acepta un cargo presente en el POU', async () => {
    prismaMock.dimPouOcupacion.findFirst.mockResolvedValue({ id: 'p1' })
    const v = await asegurarCargoEnPou(guardia)
    expect(v).toMatchObject({ aplica: true, existe: true, pouId: 'p1' })
    expect(prismaMock.dimPouOcupacion.findFirst.mock.calls[0]![0].where)
      .toEqual({ sigla: 'HGATA', perfil: 'profesional de la guardia medico', especialidad: 'sin especialidad' })
  })
  it('rechaza con 422 un cargo de guardia ausente del POU', async () => {
    prismaMock.dimPouOcupacion.findFirst.mockResolvedValue(null)
    await expect(asegurarCargoEnPou(guardia)).rejects.toMatchObject({ statusCode: 422 })
    expect(await validarCargoEnPouService(guardia)).toMatchObject({ aplica: true, existe: false })
  })
})

describe('GET /pou/validar-cargo (schema)', () => {
  it('normaliza la sigla y exige literalPuesto', () => {
    expect(pouValidarCargoQuerySchema.parse({ sigla: 'hgata', literalPuesto: 'X' }).sigla).toBe('HGATA')
    expect(() => pouValidarCargoQuerySchema.parse({ sigla: 'HGATA' })).toThrow()
  })
})
