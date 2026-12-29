import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// Cambio de especialidad en CEETPS (espejo de CPH, 21/12/2026): queda pedido y pendiente de SGRASV.
// Una sola autorización pendiente por concurso; el valor pedido se guarda en la hija.

let concurso: ReturnType<typeof concursoDim>
const dimConcurso = {
  findUnique: vi.fn(async () => concurso),
  update: vi.fn(async ({ data }: { data: object }) => Object.assign(concurso, data)),
}
const dimConcursoCeetps = {
  update: vi.fn(async ({ data }: { data: object }) => Object.assign(concurso.ceetps, data)),
}
const dimAutorizacion = { findFirst: vi.fn() }
const tx = { dimConcurso, dimConcursoCeetps, dimAutorizacion }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))
const crearAutorizacion = vi.fn()
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => ({
  crearAutorizacion: (...a: unknown[]) => crearAutorizacion(...a),
  resolverSlugPorPermiso: vi.fn(async () => 'sgrasv_x'),
}))
vi.mock('../dominio/autorizaciones/permisos.js', () => ({
  crearAutorizacion: (...a: unknown[]) => crearAutorizacion(...a),
  resolverSlugPorPermiso: vi.fn(async () => 'sgrasv_x'),
}))
vi.mock('../dominio/autorizaciones/resolutores.js', () => ({
  crearAutorizacion: (...a: unknown[]) => crearAutorizacion(...a),
  resolverSlugPorPermiso: vi.fn(async () => 'sgrasv_x'),
}))
const cerrarTareasDeConcurso = vi.fn()
vi.mock('../modules/tareas/tareas.service.js', () => ({
  cerrarTareasDeConcurso: (...a: unknown[]) => cerrarTareasDeConcurso(...a),
}))
vi.mock('../dominio/tareas/pendientes.js', () => ({
  cerrarTareasDeConcurso: (...a: unknown[]) => cerrarTareasDeConcurso(...a),
}))
vi.mock('../modules/concursos-ceetps/dim/respuestaModulo.js', async (orig) => ({
  ...(await orig<object>()),
  respuestaModulo: vi.fn(async (id: string) => ({ id })),
}))

const { cambioEspecialidadCeetpsService } = await import('../modules/concursos-ceetps/cambioEspecialidad.service.js')

const body = { especialidadSolicitada: 'Cardiología', motivo: 'Expediente EX-2026-9 — el servicio cambió de perfil' }

beforeEach(() => {
  vi.clearAllMocks()
  concurso = concursoDim({ etapa: 3 }, { subEstado: 'b2-inscripcion ex' })
  dimAutorizacion.findFirst.mockResolvedValue(null)
})

describe('cambioEspecialidadCeetpsService', () => {
  it('guarda lo pedido y deja el concurso pendiente de autorización', async () => {
    await cambioEspecialidadCeetpsService('ce1', body, 'u1')
    expect(dimConcursoCeetps.update.mock.calls[0][0]).toMatchObject({
      where: { concursoId: 'ce1' },
      data: {
        especialidadSolicitada: 'Cardiología',
        motivoCambioEspecialidad: body.motivo,
        docCambioEspecialidad: body.motivo,
        cambioEspecialidad: true,
        pendienteAutorizacion: true,
      },
    })
  })

  it('el doc de la tabla (500 caracteres) se recorta, el motivo completo se guarda entero', async () => {
    const largo = 'x'.repeat(900)
    await cambioEspecialidadCeetpsService('ce1', { ...body, motivo: largo }, 'u1')
    const data = dimConcursoCeetps.update.mock.calls[0][0].data as Record<string, string>
    expect(data.docCambioEspecialidad).toHaveLength(500)
    expect(data.motivoCambioEspecialidad).toHaveLength(900)
  })

  it('crea UNA autorización concurso_ceetps para SGRASV y cierra las tareas del concurso', async () => {
    await cambioEspecialidadCeetpsService('ce1', body, 'u1')
    expect(crearAutorizacion).toHaveBeenCalledTimes(1)
    expect(crearAutorizacion.mock.calls[0][1]).toEqual({
      tipo: 'concurso_ceetps', referenciaId: 'ce1', referenciaTipo: 'dim_concurso',
      solicitadoPorId: 'u1', resolverPorRolSlug: 'sgrasv_x',
    })
    expect(cerrarTareasDeConcurso).toHaveBeenCalledTimes(1)
  })

  it('409 y sin duplicar si ya hay una autorización pendiente', async () => {
    dimAutorizacion.findFirst.mockResolvedValue({ id: 'a1' })
    await expect(cambioEspecialidadCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(crearAutorizacion).not.toHaveBeenCalled()
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
  })

  it('409 si el concurso está finalizado', async () => {
    concurso = concursoDim({ estado: 'finalizado', etapa: 5 })
    await expect(cambioEspecialidadCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(crearAutorizacion).not.toHaveBeenCalled()
  })

  it('409 si es un cargo nuevo sin autorizar', async () => {
    concurso = concursoDim({ etapa: 3, motivoOrigen: 'nuevo_cargo', eeCreacion: null })
    await expect(cambioEspecialidadCeetpsService('ce1', body, 'u1')).rejects.toMatchObject({ statusCode: 409 })
    expect(crearAutorizacion).not.toHaveBeenCalled()
  })
})
