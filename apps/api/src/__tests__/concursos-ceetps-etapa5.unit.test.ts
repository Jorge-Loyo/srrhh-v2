import { describe, it, expect, vi, beforeEach } from 'vitest'
import { concursoDim } from './ceetpsDim.fixture.js'

// =============================================================================
// Wizard CEETPS — campos nuevos del PATCH: Etapa 5 (designación), puntajes
// mínimos y cronograma de la Etapa 3. Schema + guardado con prisma simulado.
// =============================================================================
// Sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): el PATCH guarda en dim_concurso_ceetps.
let concurso: ReturnType<typeof concursoDim>
const dimConcurso = { findUnique: vi.fn(async (_args?: { where: { id: string } }) => concurso), update: vi.fn() }
const dimConcursoCeetps = { update: vi.fn() }
const tx = { dimConcurso, dimConcursoCeetps }
vi.mock('../shared/prisma.js', () => ({
  prisma: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
}))
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({
  crearNotificacion: vi.fn(),
}))
vi.mock('../dominio/notificaciones/crear.js', () => ({
  crearNotificacion: vi.fn(),
}))
vi.mock('../modules/concursos-ceetps/dim/respuestaModulo.js', async (orig) => ({
  ...(await orig<object>()),
  respuestaModulo: vi.fn(async (id: string) => ({ id })),
}))

const { patchConcursoCeetpsSchema } =
  await import('../modules/concursos-ceetps/concursos-ceetps.schema.js')
const { patchConcursoCeetpsService } =
  await import('../modules/concursos-ceetps/concursos-ceetps.service.js')
const { camposEtapa2Modificados } =
  await import('../modules/concursos-ceetps/autorizacionNuevoCargo.js')

// Fila del Sprint 27 para camposEtapa2Modificados (lógica pura, sin base).
const filaBase = {
  id: 'ce1',
  concursoId: 'c1',
  cargoId: 'cg1',
  estado: 'autorizado',
  subEstado: null,
  expedienteConcurso: 'EE-1',
  ifAutorizacion: null,
  fechaCaratulacion: null,
  fechaAutorizacion: null,
  puestoSolicitado: null,
  dispoLlamado: null,
  fechaIfacs: null,
  fechaInsal: null,
  expedienteDesignacion: null,
  dispoDesignacion: null,
  resolucionDesignacion: null,
  puestoDesignado: null,
  estadoApto: null,
  numeroAptoMedico: null,
  fechaProyectoDispo: null,
  altaSial: null,
  codigoSial: null,
  tramiteDesignacion: null,
  fechaResolucion: null,
  cronograma: {},
}

beforeEach(() => {
  vi.clearAllMocks()
  concurso = concursoDim()
  dimConcurso.findUnique.mockImplementation(async () => concurso)
})

describe('patchConcursoCeetpsSchema — campos nuevos', () => {
  it('acepta los campos nuevos de etapa 5, puntajes mínimos y cronograma', () => {
    expect(() =>
      patchConcursoCeetpsSchema.parse({
        cargaDocumentacion: true,
        tramiteDesignacion: 'gene1303',
        fechaAptoMedico: '2026-11-01',
        fechaDispoDesignacion: '2026-11-02',
        resolucionConvalidacion: 'RESFC-1',
        proyectoResolucion: false,
        resoALaFirma: true,
        fechaResolucion: '2026-11-03',
        puntajeMinimoExamen: 60,
        puntajeMinimoCv: 7.5,
        puntajeMinimoEntrevista: null,
        cronograma: { examen: '2026-09-10', inscripcion_desde: null },
      }),
    ).not.toThrow()
  })

  it('rechaza fechaIte y los lugares del jurado (tienen endpoint propio)', () => {
    expect(() => patchConcursoCeetpsSchema.parse({ fechaIte: '2026-11-01' })).toThrow()
    expect(() => patchConcursoCeetpsSchema.parse({ juradoCantTitulares: 3 })).toThrow()
  })

  it('rechaza tramiteDesignacion fuera de tad/gene1303', () => {
    expect(() => patchConcursoCeetpsSchema.parse({ tramiteDesignacion: 'otro' })).toThrow()
    expect(() => patchConcursoCeetpsSchema.parse({ tramiteDesignacion: 'tad' })).not.toThrow()
  })

  it('rechaza claves de cronograma desconocidas y fechas mal formadas', () => {
    expect(() =>
      patchConcursoCeetpsSchema.parse({ cronograma: { cualquiera: '2026-09-10' } }),
    ).toThrow()
    expect(() =>
      patchConcursoCeetpsSchema.parse({ cronograma: { examen: '10/09/2026' } }),
    ).toThrow()
  })

  it('rechaza puntajes mínimos negativos', () => {
    expect(() => patchConcursoCeetpsSchema.parse({ puntajeMinimoExamen: -1 })).toThrow()
  })
})

describe('patchConcursoCeetpsService — campos nuevos', () => {
  it('convierte las fechas nuevas a Date al guardar', async () => {
    await patchConcursoCeetpsService(
      'ce1',
      {
        fechaResolucion: '2026-11-02',
        fechaAptoMedico: '2026-11-01',
        fechaDispoDesignacion: '2026-11-03',
      },
      'u1',
    )
    const data = dimConcursoCeetps.update.mock.calls[0][0].data
    expect(data.fechaResolucion).toBeInstanceOf(Date)
    expect(data.fechaAptoMedico).toBeInstanceOf(Date)
    expect(data.fechaDispoDesignacion).toBeInstanceOf(Date)
  })

  it('guarda el cronograma tal cual (las fechas quedan como texto dentro del JSON)', async () => {
    await patchConcursoCeetpsService('ce1', { cronograma: { examen: '2026-09-10' } }, 'u1')
    const data = dimConcursoCeetps.update.mock.calls[0][0].data
    expect(data.cronograma).toEqual({ examen: '2026-09-10' })
    // D1: además copia la fecha a la columna que usa la regla de dim para la etapa 3.
    expect(data.fechaExamen).toEqual(new Date('2026-09-10'))
  })

  it('D6: los puntajes mínimos se guardan en el concurso principal de la división 1 → 2', async () => {
    const hermano = concursoDim({ concursoPrincipalId: 'p1' })
    const principal = concursoDim({ id: 'p1' })
    dimConcurso.findUnique.mockImplementation(async (args) => (args?.where.id === 'p1' ? principal : hermano))
    await patchConcursoCeetpsService('ce1', { puntajeMinimoExamen: 60, tramiteDesignacion: 'tad' }, 'u1')
    expect(dimConcursoCeetps.update).toHaveBeenCalledWith({ where: { concursoId: 'ce1' }, data: { tramiteDesignacion: 'tad' } })
    expect(dimConcursoCeetps.update).toHaveBeenCalledWith({ where: { concursoId: 'p1' }, data: { puntajeMinimoExamen: 60 } })
  })

  it('D5: los datos de la etapa 1 sin cambios se ignoran (el wizard los reenvía)', async () => {
    await patchConcursoCeetpsService('ce1', { expedienteConcurso: 'EX-2026-1', puestoSolicitado: 'Enfermero profesional', dispoLlamado: 'DI-2' }, 'u1')
    expect(dimConcursoCeetps.update.mock.calls[0][0].data).toEqual({ dispoLlamado: 'DI-2' })
  })

  it('D5: cambiar un dato de la etapa 1 devuelve 400 y no escribe', async () => {
    await expect(
      patchConcursoCeetpsService('ce1', { expedienteConcurso: 'EX-OTRO' }, 'u1'),
    ).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Gestión de Cargos') })
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
  })

  it('D5: concurso todavía en la etapa 1: cambiar tramiteDesignacion devuelve 409 y no escribe', async () => {
    concurso = concursoDim({ etapa: 1 }, { subEstado: 'a-caratulado' })
    await expect(
      patchConcursoCeetpsService('ce1', { tramiteDesignacion: 'tad' }, 'u1'),
    ).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('etapa 1') })
    expect(dimConcursoCeetps.update).not.toHaveBeenCalled()
  })
})

describe('camposEtapa2Modificados — cronograma y puntajes', () => {
  it('un cronograma con el mismo contenido no cuenta como cambio (orden de claves y nulls no importan)', () => {
    const existing = {
      ...filaBase,
      cronograma: { examen: '2026-09-10', inscripcion_desde: '2026-08-27' },
    }
    expect(
      camposEtapa2Modificados(
        {
          cronograma: {
            inscripcion_desde: '2026-08-27',
            examen: '2026-09-10',
            entrevistas_desde: null,
          },
        },
        existing,
      ),
    ).toEqual([])
    expect(camposEtapa2Modificados({ cronograma: {} }, { ...filaBase, cronograma: {} })).toEqual([])
  })

  it('un cronograma con una fecha distinta sí cuenta como cambio', () => {
    const existing = { ...filaBase, cronograma: { examen: '2026-09-10' } }
    expect(camposEtapa2Modificados({ cronograma: { examen: '2026-09-11' } }, existing)).toEqual([
      'cronograma',
    ])
  })

  it('puntajes mínimos y campos de etapa 5 cuentan como Etapa 2+', () => {
    expect(
      camposEtapa2Modificados(
        { puntajeMinimoExamen: 60, resoALaFirma: true, fechaResolucion: '2026-11-02' },
        filaBase,
      ),
    ).toEqual(expect.arrayContaining(['puntajeMinimoExamen', 'resoALaFirma', 'fechaResolucion']))
  })
})
