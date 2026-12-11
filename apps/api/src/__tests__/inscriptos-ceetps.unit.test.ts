import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// =============================================================================
// Inscriptos de concursos CEETPS (Etapa 3): alta, edición, baja, "todos
// entregaron documentación", importación por Excel y orden de mérito automático.
// Los flags "pasa*" y la posición se calculan al listar. Prisma simulado.
// Sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): dim_inscripto_ceetps guarda la nota del
// examen en `nota` (el módulo la sigue llamando notaExamen); en la división 1 → 2 los
// inscriptos son los del principal (D6).
// =============================================================================
const dimConcurso = { findUnique: vi.fn() }
const inscriptoCeetps = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  delete: vi.fn(),
}
const tx = { dimConcurso, dimInscriptoCeetps: inscriptoCeetps }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))

const {
  listInscriptosCeetpsService,
  createInscriptoCeetpsService,
  updateInscriptoCeetpsService,
  deleteInscriptoCeetpsService,
  marcarDocumentacionCeetpsService,
  importarInscriptosCeetpsService,
} = await import('../modules/concursos-ceetps/inscriptos.service.js')
const { inscriptoCeetpsSchema, inscriptoCeetpsPatchSchema, importarInscriptosSchema } =
  await import('../modules/concursos-ceetps/inscriptos.schema.js')

function dadoConcurso(hija: Record<string, unknown> = {}, padre: Record<string, unknown> = {}) {
  const porId: Record<string, unknown> = {
    ce1: concursoDim(padre, { puntajeMinimoExamen: 60, ...hija }),
  }
  dimConcurso.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => porId[where.id] ?? null)
  return porId
}

const inscriptoBase = {
  id: 'i1',
  concursoId: 'ce1',
  apellido: 'GOMEZ',
  nombre: 'LUIS',
  dni: '30111222',
  cuil: null,
  admitido: true,
  presentoExamen: true,
  nota: 70,
  reclamoExamen: false,
  puntajeCv: 8,
  puntajeEntrevista: 9,
  ordenMerito: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  inscriptoCeetps.findMany.mockResolvedValue([])
  inscriptoCeetps.create.mockImplementation(async ({ data }) => ({ id: 'nuevo', ...data }))
  inscriptoCeetps.update.mockImplementation(async ({ data }) => ({ ...inscriptoBase, ...data }))
})

describe('inscriptoCeetpsSchema', () => {
  it('exige apellido y nombre', () => {
    expect(() => inscriptoCeetpsSchema.parse({ apellido: 'A' })).toThrow()
    expect(() => inscriptoCeetpsSchema.parse({ apellido: 'A', nombre: 'B' })).not.toThrow()
  })

  it('rechaza puntajes negativos, el orden de mérito (ya es automático) y campos desconocidos', () => {
    expect(() => inscriptoCeetpsPatchSchema.parse({ notaExamen: -1 })).toThrow()
    expect(() => inscriptoCeetpsPatchSchema.parse({ ordenMerito: 1 })).toThrow()
    expect(() => inscriptoCeetpsPatchSchema.parse({ pasaExamen: true })).toThrow()
  })
})

describe('listInscriptosCeetpsService', () => {
  it('devuelve los inscriptos con los flags calculados contra los mínimos del concurso', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([
      inscriptoBase,
      { ...inscriptoBase, id: 'i2', nota: 50 },
    ])
    const lista = await listInscriptosCeetpsService('ce1')
    expect(lista[0]).toMatchObject({ id: 'i1', pasaExamen: true, finalista: true })
    expect(lista[1]).toMatchObject({ id: 'i2', pasaExamen: false, finalista: false })
  })

  it('la posición se calcula sola: entrevista, después examen, después CV (más alto primero)', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([
      { ...inscriptoBase, id: 'a', apellido: 'A', puntajeEntrevista: 8, nota: 90, puntajeCv: 9 },
      { ...inscriptoBase, id: 'b', apellido: 'B', puntajeEntrevista: 9, nota: 60, puntajeCv: 1 },
      { ...inscriptoBase, id: 'c', apellido: 'C', puntajeEntrevista: 9, nota: 80, puntajeCv: 1 },
      { ...inscriptoBase, id: 'd', apellido: 'D', puntajeEntrevista: 9, nota: 80, puntajeCv: 5 },
      // no finalista (no alcanzó el mínimo del examen): sin posición
      { ...inscriptoBase, id: 'e', apellido: 'E', nota: 10 },
    ])
    const lista = await listInscriptosCeetpsService('ce1')
    const pos = Object.fromEntries(lista.map((i) => [i.id, i.ordenMerito]))
    expect(pos).toEqual({ d: 1, c: 2, b: 3, a: 4, e: null })
  })

  it('un empate en las tres notas se desempata por apellido y se marca', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([
      { ...inscriptoBase, id: 'z', apellido: 'ZETA' },
      { ...inscriptoBase, id: 'a', apellido: 'ALFA' },
    ])
    const lista = await listInscriptosCeetpsService('ce1')
    expect(lista.find((i) => i.id === 'a')).toMatchObject({ ordenMerito: 1, empate: true })
    expect(lista.find((i) => i.id === 'z')).toMatchObject({ ordenMerito: 2, empate: true })
  })

  it('ignora la posición que hubiera quedado guardada en la base', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([{ ...inscriptoBase, ordenMerito: 7 }])
    const [i] = await listInscriptosCeetpsService('ce1')
    expect(i.ordenMerito).toBe(1)
  })

  it('404 si el concurso no existe', async () => {
    dadoConcurso()
    await expect(listInscriptosCeetpsService('nada')).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('createInscriptoCeetpsService', () => {
  it('da de alta y devuelve el inscripto con sus flags', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([
      { id: 'nuevo', apellido: 'PAZ', nombre: 'ANA', presentoExamen: false },
    ])
    const r = await createInscriptoCeetpsService('ce1', {
      apellido: 'PAZ',
      nombre: 'ANA',
      telefono: '1155551234',
    })
    expect(inscriptoCeetps.create).toHaveBeenCalledWith({
      data: { concursoId: 'ce1', apellido: 'PAZ', nombre: 'ANA', telefono: '1155551234' },
    })
    expect(r).toMatchObject({ apellido: 'PAZ', pasaAdmision: null, finalista: false })
  })

  it('409 en concurso desierto', async () => {
    dadoConcurso({ subEstado: 'k-desierto' })
    await expect(
      createInscriptoCeetpsService('ce1', { apellido: 'PAZ', nombre: 'ANA' }),
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(inscriptoCeetps.create).not.toHaveBeenCalled()
  })

  it('D5: 409 si el concurso sigue en la etapa 1 (caratulación en Gestión de Cargos)', async () => {
    dadoConcurso({ subEstado: 'a-caratulado' }, { etapa: 1 })
    await expect(
      createInscriptoCeetpsService('ce1', { apellido: 'PAZ', nombre: 'ANA' }),
    ).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('etapa 1') })
  })

  it('D6: en la división 1 → 2 el inscripto se carga en el concurso principal', async () => {
    const porId = dadoConcurso({}, { concursoPrincipalId: 'p1' })
    porId.p1 = concursoDim({ id: 'p1' }, { puntajeMinimoExamen: 60 })
    inscriptoCeetps.findMany.mockResolvedValue([{ id: 'nuevo', apellido: 'PAZ', nombre: 'ANA' }])
    await createInscriptoCeetpsService('ce1', { apellido: 'PAZ', nombre: 'ANA' })
    expect(inscriptoCeetps.create).toHaveBeenCalledWith({
      data: { concursoId: 'p1', apellido: 'PAZ', nombre: 'ANA' },
    })
  })
})

describe('updateInscriptoCeetpsService', () => {
  it('edita cualquier paso, aunque ya se haya avanzado (editable todo el concurso)', async () => {
    dadoConcurso()
    inscriptoCeetps.findFirst.mockResolvedValue(inscriptoBase)
    inscriptoCeetps.findMany.mockResolvedValue([{ ...inscriptoBase, admitido: false }])
    const r = await updateInscriptoCeetpsService('ce1', 'i1', { admitido: false })
    expect(inscriptoCeetps.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { admitido: false },
    })
    expect(r).toMatchObject({ pasaAdmision: false, pasaExamen: null, finalista: false })
  })

  it('reclamo del examen: lo puede iniciar quien NO aprobó', async () => {
    dadoConcurso()
    const reprobado = { ...inscriptoBase, nota: 40 }
    inscriptoCeetps.findFirst.mockResolvedValue(reprobado)
    inscriptoCeetps.findMany.mockResolvedValue([reprobado])
    await updateInscriptoCeetpsService('ce1', 'i1', { reclamoExamen: true })
    expect(inscriptoCeetps.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { reclamoExamen: true },
    })
  })

  it('409 si quien aprobó el examen intenta reclamar', async () => {
    dadoConcurso()
    inscriptoCeetps.findFirst.mockResolvedValue(inscriptoBase) // 70 >= 60
    await expect(
      updateInscriptoCeetpsService('ce1', 'i1', { reclamoExamen: true }),
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(inscriptoCeetps.update).not.toHaveBeenCalled()
  })

  it('un reclamo ya iniciado se conserva aunque la nota corregida ahora apruebe', async () => {
    dadoConcurso()
    const conReclamo = { ...inscriptoBase, reclamoExamen: true, nota: 40 }
    inscriptoCeetps.findFirst.mockResolvedValue(conReclamo)
    inscriptoCeetps.findMany.mockResolvedValue([{ ...conReclamo, nota: 65 }])
    await updateInscriptoCeetpsService('ce1', 'i1', { notaExamen: 65, resultadoReclamoExamen: 'OK' })
    expect(inscriptoCeetps.update).toHaveBeenCalled()
  })

  it('404 si el inscripto es de otro concurso', async () => {
    dadoConcurso()
    inscriptoCeetps.findFirst.mockResolvedValue(null)
    await expect(
      updateInscriptoCeetpsService('ce1', 'otro', { notaExamen: 70 }),
    ).rejects.toMatchObject({ statusCode: 404 })
    expect(inscriptoCeetps.findFirst).toHaveBeenCalledWith({
      where: { id: 'otro', concursoId: 'ce1' },
    })
  })
})

describe('deleteInscriptoCeetpsService', () => {
  it('borra el inscripto del concurso', async () => {
    dadoConcurso()
    inscriptoCeetps.findFirst.mockResolvedValue(inscriptoBase)
    await deleteInscriptoCeetpsService('ce1', 'i1')
    expect(inscriptoCeetps.delete).toHaveBeenCalledWith({ where: { id: 'i1' } })
  })

  it('409 en concurso finalizado', async () => {
    dadoConcurso({}, { estado: 'finalizado' })
    await expect(deleteInscriptoCeetpsService('ce1', 'i1')).rejects.toMatchObject({
      statusCode: 409,
    })
  })
})

describe('marcarDocumentacionCeetpsService', () => {
  it('marca a todos los inscriptos del concurso', async () => {
    dadoConcurso()
    inscriptoCeetps.updateMany.mockResolvedValue({ count: 12 })
    const r = await marcarDocumentacionCeetpsService('ce1', true)
    expect(inscriptoCeetps.updateMany).toHaveBeenCalledWith({
      where: { concursoId: 'ce1' },
      data: { entregoDocumentacion: true },
    })
    expect(r).toEqual({ actualizados: 12 })
  })

  it('409 en concurso finalizado', async () => {
    dadoConcurso({}, { estado: 'finalizado' })
    await expect(marcarDocumentacionCeetpsService('ce1', true)).rejects.toMatchObject({
      statusCode: 409,
    })
  })
})

describe('importarInscriptosCeetpsService', () => {
  it('schema: exige un paso válido y al menos una fila', () => {
    expect(() => importarInscriptosSchema.parse({ paso: 'orden', filas: [{ DNI: '1' }] })).toThrow()
    expect(() => importarInscriptosSchema.parse({ paso: 'examen', filas: [] })).toThrow()
    expect(() =>
      importarInscriptosSchema.parse({ paso: 'examen', filas: [{ DNI: 1, Nota: 7 }] }),
    ).not.toThrow()
  })

  it('inscripción: crea a los nuevos y actualiza a los que ya estaban (por DNI)', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([inscriptoBase])
    inscriptoCeetps.update.mockImplementation(async ({ data }) => ({ ...inscriptoBase, ...data }))
    const r = await importarInscriptosCeetpsService('ce1', {
      paso: 'inscripcion',
      filas: [
        { Apellido: 'Gomez', Nombre: 'Luis', DNI: '30.111.222', 'Teléfono': '1144445555' },
        { Apellido: 'Paz', Nombre: 'Ana', DNI: '28000111', Email: 'ana@x.com' },
        { Apellido: 'Sin', Nombre: 'Documento' },
      ],
    })
    expect(r).toMatchObject({ creados: 1, actualizados: 1 })
    expect(r.errores).toEqual([{ fila: 4, motivo: 'Falta el DNI o el CUIL.' }])
    expect(inscriptoCeetps.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: expect.objectContaining({ telefono: '1144445555' }),
    })
    expect(inscriptoCeetps.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ concursoId: 'ce1', apellido: 'Paz', dni: '28000111' }),
    })
  })

  it('examen: carga la nota de quien ya está inscripto y avisa de quien no', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([inscriptoBase])
    const r = await importarInscriptosCeetpsService('ce1', {
      paso: 'examen',
      filas: [
        { DNI: '30111222', Nota: '7,5' },
        { DNI: '99999999', Nota: 8 },
      ],
    })
    expect(r).toMatchObject({ creados: 0, actualizados: 1 })
    expect(r.errores).toEqual([
      { fila: 3, motivo: 'No hay un inscripto con DNI/CUIL 99999999 en este concurso.' },
    ])
    expect(inscriptoCeetps.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { presentoExamen: true, nota: 7.5 },
    })
    expect(inscriptoCeetps.create).not.toHaveBeenCalled()
  })

  it('rechaza valores que no se entienden y filas repetidas', async () => {
    dadoConcurso()
    inscriptoCeetps.findMany.mockResolvedValue([inscriptoBase])
    const r = await importarInscriptosCeetpsService('ce1', {
      paso: 'admisibilidad',
      filas: [
        { DNI: '30111222', Admitido: 'quizás' },
        { DNI: '30111222', Admitido: 'SI' },
        { DNI: '30111222', Admitido: 'NO' },
      ],
    })
    expect(r.actualizados).toBe(1)
    expect(r.errores.map((e) => e.fila)).toEqual([2, 4])
  })
})
