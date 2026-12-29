import { describe, it, expect, vi, beforeEach } from 'vitest'
// =============================================================================
// Paso 2a — reglas puras de autorización obligatoria para concursos nuevo_cargo.
// Se importan las funciones REALES (sin Prisma). Aplica SOLO a motivo 'nuevo_cargo'.
// =============================================================================
import {
  CAMPOS_ETAPA_2_EN_ADELANTE,
  MENSAJE_BLOQUEO_ETAPA_2,
  camposEtapa2EnBody,
  debeSolicitarAperturaNuevoCargo,
  esNuevoCargoSinAutorizar,
  validarBloqueoEtapa2,
} from '../dominio/concursos/autorizacionNuevoCargo.js'

// ── Mocks para patchConcursoCphService (Paso 2b) ─────────────────────────────
// Cliente transaccional separado: permite verificar que la auto-aprobación CPH
// escribe TODO a través de la tx (atomicidad) y no con el cliente global.
const txMock = vi.hoisted(() => ({
  concursoCph: { findUnique: vi.fn(), update: vi.fn() },
  dimAutorizacion: { findFirst: vi.fn(async () => null) },
}))
const prismaMock = vi.hoisted(() => ({
  concursoCph: { findUnique: vi.fn(), update: vi.fn() },
  dimAutorizacion: { findFirst: vi.fn(async () => null) },
  $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(txMock)),
}))
const authMock = vi.hoisted(() => ({
  crearAutorizacion: vi.fn(async () => ({ id: 'aut1' })),
  resolverSlugPorPermiso: vi.fn(async () => 'sgrasv_x'),
  usuarioPuedeResolverSgrasv: vi.fn(),
  autoAprobarConcurso: vi.fn(async () => ({ id: 'aut-auto' })),
}))
const notifMock = vi.hoisted(() => ({ notificarSgrasvYHijos: vi.fn(async () => undefined) }))
vi.mock('../shared/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../modules/autorizaciones/autorizaciones.service.js', () => authMock)
vi.mock('../dominio/autorizaciones/permisos.js', () => authMock)
vi.mock('../dominio/autorizaciones/resolutores.js', () => authMock)
vi.mock('../dominio/concursos/autoAprobar.js', () => authMock)
vi.mock('../modules/notificaciones/notificaciones.service.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/crear.js', () => ({ crearNotificacion: vi.fn() }))
vi.mock('../dominio/notificaciones/notificarSgrasv.js', () => notifMock)
vi.mock('../modules/tareas/tareas.service.js', () => ({ cerrarTareasDeConcurso: vi.fn(async () => undefined) }))
vi.mock('../dominio/tareas/pendientes.js', () => ({ cerrarTareasDeConcurso: vi.fn(async () => undefined) }))
const { patchConcursoCphService } = await import('../modules/concursos-cph/concursos-cph.service.js')

const nuevoSinAut = { motivoConcurso: 'nuevo_cargo', autorizadoAt: null }
const nuevoAut = { motivoConcurso: 'nuevo_cargo', autorizadoAt: new Date('2026-11-10') }
const existente = { motivoConcurso: null, autorizadoAt: null }
const otroMotivo = { motivoConcurso: 'vacante', autorizadoAt: null }

describe('bloqueo de Etapa 2+ en nuevo_cargo sin autorizar', () => {
  it('rechaza (409) campos de Etapa 2+ sin autorizado_at', () => {
    for (const body of [
      { fechaAutorizacion: '2026-11-10' },
      { sorteoJurado: '2026-11-10' },
      { tipoGestion: 'centralizado' as const },
      { disposicion: 'D-1' },
      { fechaInscDesde: '2026-11-10' },
      { fechaExamen: null },
      { fechaIfacs: '2026-11-10' },
      { insalAceptado: true },
      { eeDesignacion: 'EE-1' },
      { resolucionDesignacion: 'R-1' },
      { dispoDesierta: 'X' },
    ]) {
      expect(() => validarBloqueoEtapa2(nuevoSinAut, body)).toThrow(MENSAJE_BLOQUEO_ETAPA_2)
    }
  })

  it('permite campos de Etapa 1 aun sin autorizar', () => {
    expect(() =>
      validarBloqueoEtapa2(nuevoSinAut, { eeConcurso: 'EE-1', ifAutorizacion: 'IF-1', observaciones: 'x' }),
    ).not.toThrow()
  })

  it('con autorizado_at permite campos de Etapa 2+', () => {
    expect(() => validarBloqueoEtapa2(nuevoAut, { fechaAutorizacion: '2026-11-10' })).not.toThrow()
  })

  it('concursos que NO son nuevo_cargo: siempre permitido (sin cambio)', () => {
    const body = { fechaAutorizacion: '2026-11-10', fechaIfacs: '2026-11-11', eeDesignacion: 'E' }
    expect(() => validarBloqueoEtapa2(existente, body)).not.toThrow()
    expect(() => validarBloqueoEtapa2(otroMotivo, body)).not.toThrow()
    expect(() => validarBloqueoEtapa2(undefined, body)).not.toThrow()
    expect(esNuevoCargoSinAutorizar(existente)).toBe(false)
  })

  it('camposEtapa2EnBody ignora undefined y lista los presentes', () => {
    expect(camposEtapa2EnBody({ disposicion: undefined, fechaExamen: '2026-01-01' })).toEqual(['fechaExamen'])
    expect(CAMPOS_ETAPA_2_EN_ADELANTE).toContain('personaDesignadaId')
  })
})

describe('IF opcional y solicitud de autorización en nuevo_cargo', () => {
  const base = {
    concurso: nuevoSinAut,
    eeConcurso: 'EE-1' as string | null,
    ifAutorizacion: 'IF-1' as string | null,
    tocaEtapa1: true,
    pendienteAutorizacion: false,
    requiereAutorizacionDoble: false,
    tieneCambioProtegido: false,
  }

  it('solo con expediente (sin IF) también solicita: el IF es opcional', () => {
    expect(debeSolicitarAperturaNuevoCargo({ ...base, ifAutorizacion: null })).toBe(true)
  })

  it('solicita cuando la Etapa 1 queda completa y no hay pendiente (no depende de "primera vez")', () => {
    expect(debeSolicitarAperturaNuevoCargo(base)).toBe(true)
  })
  it('no duplica: con pendiente no vuelve a solicitar', () => {
    expect(debeSolicitarAperturaNuevoCargo({ ...base, pendienteAutorizacion: true })).toBe(false)
  })
  it('no solicita si ya está autorizado, si falta el expediente o si no se tocó la Etapa 1', () => {
    expect(debeSolicitarAperturaNuevoCargo({ ...base, concurso: nuevoAut })).toBe(false)
    expect(debeSolicitarAperturaNuevoCargo({ ...base, eeConcurso: null })).toBe(false)
    expect(debeSolicitarAperturaNuevoCargo({ ...base, tocaEtapa1: false })).toBe(false)
  })
  it('respeta la cadena director→SGRASV y el cambio protegido (esas ramas crean su propia autorización)', () => {
    expect(debeSolicitarAperturaNuevoCargo({ ...base, requiereAutorizacionDoble: true })).toBe(false)
    expect(debeSolicitarAperturaNuevoCargo({ ...base, tieneCambioProtegido: true })).toBe(false)
  })
  it('concurso existente (no nuevo_cargo): nunca usa la regla nueva', () => {
    expect(debeSolicitarAperturaNuevoCargo({ ...base, concurso: existente })).toBe(false)
  })
})

describe('patchConcursoCphService — Etapa 1 completa en nuevo_cargo (Paso 2b)', () => {
  const existing = (motivo: string | null) => ({
    id: 'cph1', concursoId: 'c1', eeConcurso: null, ifAutorizacion: null,
    pendienteAutorizacion: false, fechaAutorizacion: null, validado: false, suspendido: false,
    concurso: { motivoConcurso: motivo, autorizadoAt: null, cargo: { codigo: 'C1', hospital: { sigla: 'H' } } },
  })
  const body = { eeConcurso: 'EE-1', ifAutorizacion: 'IF-1' }
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.concursoCph.update.mockImplementation(async ({ data }: { data: object }) => ({ id: 'cph1', ...data }))
    txMock.concursoCph.update.mockImplementation(async ({ data }: { data: object }) => ({ id: 'cph1', ...data }))
    txMock.concursoCph.findUnique.mockResolvedValue(null)
    authMock.autoAprobarConcurso.mockResolvedValue({ id: 'aut-auto' })
  })

  it('sin permiso: queda pendiente en A Autorización y crea la solicitud (sin auto-aprobar)', async () => {
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing('nuevo_cargo'))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(false)
    await patchConcursoCphService('cph1', body as never, 'u1')
    expect(prismaMock.concursoCph.update.mock.calls[0]![0].data).toMatchObject({
      pendienteAutorizacion: true, subEstado: 'a-autzn',
    })
    expect(authMock.crearAutorizacion).toHaveBeenCalledTimes(1)
    expect(authMock.autoAprobarConcurso).not.toHaveBeenCalled()
  })

  it('con permiso: auto-aprueba (traza), no deja pendiente y salta a b-sorteo jur', async () => {
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing('nuevo_cargo'))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    await patchConcursoCphService('cph1', body as never, 'u1')
    // Atómico: el update del concurso va por la tx, no por el cliente global.
    expect(prismaMock.concursoCph.update).not.toHaveBeenCalled()
    const data = txMock.concursoCph.update.mock.calls[0]![0].data
    expect(data).toMatchObject({ pendienteAutorizacion: false, subEstado: 'b-sorteo jur' })
    expect(data.fechaAutorizacion).toBeInstanceOf(Date)
    expect(notifMock.notificarSgrasvYHijos).toHaveBeenCalledWith(expect.anything(), txMock)
    expect(authMock.autoAprobarConcurso).toHaveBeenCalledWith(expect.anything(), {
      tipo: 'concurso_cph', referenciaId: 'cph1', concursoId: 'c1', usuarioId: 'u1',
    })
    expect(authMock.crearAutorizacion).not.toHaveBeenCalled()
  })

  it('sin IF: solicita (sin permiso) y auto-aprueba (con permiso) igual', async () => {
    const soloEe = { eeConcurso: 'EE-1' }
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing('nuevo_cargo'))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(false)
    await patchConcursoCphService('cph1', soloEe as never, 'u1')
    expect(prismaMock.concursoCph.update.mock.calls[0]![0].data).toMatchObject({ pendienteAutorizacion: true, subEstado: 'a-autzn' })
    expect(authMock.crearAutorizacion).toHaveBeenCalledTimes(1)
    vi.clearAllMocks()
    txMock.concursoCph.update.mockImplementation(async ({ data }: { data: object }) => ({ id: 'cph1', ...data }))
    txMock.concursoCph.findUnique.mockResolvedValue(null)
    authMock.autoAprobarConcurso.mockResolvedValue({ id: 'aut-auto' })
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    await patchConcursoCphService('cph1', soloEe as never, 'u1')
    expect(authMock.autoAprobarConcurso).toHaveBeenCalledTimes(1)
    expect(txMock.concursoCph.update.mock.calls[0]![0].data).toMatchObject({ pendienteAutorizacion: false, subEstado: 'b-sorteo jur' })
  })
  it('sin expediente (solo IF) no solicita autorización', async () => {
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing('nuevo_cargo'))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    await patchConcursoCphService('cph1', { ifAutorizacion: 'IF-1' } as never, 'u1')
    expect(authMock.autoAprobarConcurso).not.toHaveBeenCalled()
    expect(authMock.crearAutorizacion).not.toHaveBeenCalled()
  })
  it('ya autorizado: editar el IF después no reabre la autorización ni cambia el sub-estado', async () => {
    const aut = existing('nuevo_cargo')
    aut.concurso.autorizadoAt = new Date('2026-02-01') as never
    ;(aut as Record<string, unknown>).eeConcurso = 'EE-1'
    ;(aut as Record<string, unknown>).subEstado = 'b-sorteo jur'
    prismaMock.concursoCph.findUnique.mockResolvedValue(aut)
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    await patchConcursoCphService('cph1', { ifAutorizacion: 'IF-7' } as never, 'u1')
    expect(authMock.autoAprobarConcurso).not.toHaveBeenCalled()
    expect(authMock.crearAutorizacion).not.toHaveBeenCalled()
    const data = prismaMock.concursoCph.update.mock.calls[0]![0].data
    expect(data).toMatchObject({ ifAutorizacion: 'IF-7' })
    expect(data.pendienteAutorizacion).toBeUndefined()
    expect(data.subEstado).toBe('b-sorteo jur')
  })
  it('con permiso: si falla la autorización automática, la promesa rechaza y nada se escribió fuera de la tx', async () => {
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing('nuevo_cargo'))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    authMock.autoAprobarConcurso.mockRejectedValueOnce(new Error('boom'))
    await expect(patchConcursoCphService('cph1', body as never, 'u1')).rejects.toThrow('boom')
    // El update del concurso ocurrió DENTRO de la tx (que la DB real revierte); el cliente global no escribió.
    expect(prismaMock.concursoCph.update).not.toHaveBeenCalled()
    expect(notifMock.notificarSgrasvYHijos).not.toHaveBeenCalled()
  })
  it('concurso que no es nuevo_cargo: sin cambios (no consulta permiso ni auto-aprueba)', async () => {
    prismaMock.concursoCph.findUnique.mockResolvedValue(existing(null))
    authMock.usuarioPuedeResolverSgrasv.mockResolvedValue(true)
    await patchConcursoCphService('cph1', body as never, 'u1')
    expect(authMock.autoAprobarConcurso).not.toHaveBeenCalled()
    expect(prismaMock.concursoCph.update.mock.calls[0]![0].data.subEstado).toBe('no iniciado')
  })
})
