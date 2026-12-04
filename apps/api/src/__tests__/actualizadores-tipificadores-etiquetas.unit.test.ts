import { describe, it, expect, vi } from 'vitest'
import { tipificadoresFormales } from '../modules/actualizadores/concursos/normalizar.js'

vi.mock('../shared/prisma.js', () => ({ prisma: {} }))
const { asignarEtiquetasTx } = await import('../modules/actualizadores/actualizadores.service.js')

describe('tipificadoresFormales', () => {
  it('toma todos los tipificadores, sin repetidos (sin distinguir mayúsculas ni acentos)', () => {
    expect(tipificadoresFormales('Bajas 2025', 'POU a POF', 'POU A POF', 'Proyecto Turnos', 'proyecto turnos'))
      .toEqual(['Bajas 2025', 'POU a POF', 'Proyecto Turnos'])
  })
  it('descarta los valores no formales', () => {
    expect(tipificadoresFormales('-', 'No Hallado', '', null, '27282011757', '2025-10-08 00:00:00', new Date(), 'PERIODO', 'VACANTE', 'TIPIFICADOR 2', 'CUIL BAJA'))
      .toEqual([])
  })
})

describe('asignarEtiquetasTx', () => {
  function txFake(catalogo: { id: string; nombre: string }[]) {
    const etiquetas = [...catalogo]
    const asignadas: { etiquetaId: string; concursoId: string }[] = []
    return {
      asignadas,
      etiquetas,
      etiqueta: {
        findMany: vi.fn(async (args?: { where?: { nombre?: { in: string[] } } }) =>
          args?.where?.nombre ? etiquetas.filter((e) => args.where!.nombre!.in.includes(e.nombre)) : etiquetas),
        createMany: vi.fn(async ({ data }: { data: { nombre: string }[] }) => {
          for (const d of data) etiquetas.push({ id: `nueva-${d.nombre}`, nombre: d.nombre })
          return { count: data.length }
        }),
      },
      dimEtiquetaConcurso: {
        createMany: vi.fn(async ({ data }: { data: { etiquetaId: string; concursoId: string }[] }) => {
          let n = 0
          for (const d of data) if (!asignadas.some((a) => a.etiquetaId === d.etiquetaId && a.concursoId === d.concursoId)) { asignadas.push(d); n++ }
          return { count: n }
        }),
      },
    }
  }
  it('reutiliza la etiqueta existente aunque cambien las mayúsculas y crea las que faltan', async () => {
    const tx = txFake([{ id: 'e1', nombre: 'CEMAR 3' }])
    const n = await asignarEtiquetasTx(tx, [{ concursoId: 'c1', tipificadores: ['cemar 3', 'Proyecto Turnos'] }])
    expect(n).toBe(2)
    expect(tx.asignadas).toContainEqual({ etiquetaId: 'e1', concursoId: 'c1' })
    expect(tx.etiquetas.map((e) => e.nombre)).toContain('Proyecto Turnos')
  })
  it('es idempotente: aplicar dos veces no duplica', async () => {
    const tx = txFake([])
    await asignarEtiquetasTx(tx, [{ concursoId: 'c1', tipificadores: ['A'] }])
    const n = await asignarEtiquetasTx(tx, [{ concursoId: 'c1', tipificadores: ['A'] }])
    expect(n).toBe(0)
    expect(tx.asignadas).toHaveLength(1)
  })
  it('sin tipificadores no toca nada', async () => {
    const tx = txFake([])
    expect(await asignarEtiquetasTx(tx, [{ concursoId: 'c1', tipificadores: [] }, { concursoId: 'c2' }])).toBe(0)
    expect(tx.etiqueta.findMany).not.toHaveBeenCalled()
  })
})

describe('esAnalisisHuerfano', async () => {
  const { esAnalisisHuerfano } = await import('../modules/actualizadores/actualizadores.service.js')
  const ahora = Date.parse('2026-12-04T18:00:00Z')
  it('procesando hace más de 30 minutos es huérfano', () => {
    expect(esAnalisisHuerfano({ estado: 'procesando', createdAt: '2026-12-04T17:20:00Z' }, ahora)).toBe(true)
  })
  it('procesando reciente o en otro estado no lo es', () => {
    expect(esAnalisisHuerfano({ estado: 'procesando', createdAt: '2026-12-04T17:45:00Z' }, ahora)).toBe(false)
    expect(esAnalisisHuerfano({ estado: 'pendiente_confirmacion', createdAt: '2026-12-04T10:00:00Z' }, ahora)).toBe(false)
  })
})
