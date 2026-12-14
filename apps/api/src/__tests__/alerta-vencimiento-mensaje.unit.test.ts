import { describe, it, expect, vi } from 'vitest'

const h = vi.hoisted(() => ({ crear: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })), dias: 1 }))
vi.mock('../shared/prisma.js', () => ({
  prisma: {
    dimAlertaVencimiento: { findMany: vi.fn(async () => [{ id: 'a1', rolSlug: 'director', dias: 30, tipo: null, efector: null }]) },
    $queryRaw: vi.fn(async () => [{ id_sial_rol: '1-1', literal_puesto: 'jefe unidad', efector: 'HGNPE', puesto_hasta: new Date('2027-01-02'), apellido_nombre: 'PRUEBA', codigo_cargo: null, tipo: 'conduccion', dias: h.dias }]),
    notificacion: { createMany: h.crear },
  },
}))

import { materializarAlertasVencimientoPuestos } from '../modules/dim-incidencias/vencimientos.service.js'

const ultimo = () => h.crear.mock.calls.at(-1)![0].data[0] as { titulo: string; mensaje: string }

describe('texto del aviso de vencimiento', () => {
  it('a un día dice "1 día", en el título y en el mensaje', async () => {
    h.dias = 1
    await materializarAlertasVencimientoPuestos()
    expect(ultimo().titulo).toContain('(1 día)')
    expect(ultimo().mensaje).toContain('vence en 1 día (02/01/2027)')
  })
  it('el día del vencimiento dice "vence hoy"', async () => {
    h.dias = 0
    await materializarAlertasVencimientoPuestos()
    expect(ultimo().titulo).toContain('(hoy)')
    expect(ultimo().mensaje).toContain('vence hoy')
  })
})
