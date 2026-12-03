import { describe, it, expect, vi } from 'vitest'

vi.mock('../shared/prisma.js', () => ({ prisma: {} }))

import { parsearMarcadorOperacion } from '../modules/solicitudes-alta/marcador-operacion.js'
import { DIM_CARGO_ESTADO } from '../shared/dimCargoEstados.js'

describe('DIM_CARGO_ESTADO', () => {
  it('incluye No vigente', () => {
    expect(DIM_CARGO_ESTADO.NO_VIGENTE).toBe('No vigente')
  })
})

describe('parsearMarcadorOperacion', () => {
  it('reconoce pou_a_pof, pou_eliminar y pou_modificar', () => {
    expect(parsearMarcadorOperacion('pou_a_pof:CPH-G-00012')).toEqual({ operacion: 'pou_a_pof', origenRef: 'CPH-G-00012' })
    expect(parsearMarcadorOperacion('pou_eliminar:CPH-G-00012')).toEqual({ operacion: 'pou_eliminar', origenRef: 'CPH-G-00012' })
    expect(parsearMarcadorOperacion('pou_modificar:5b1f0c0e-1111-4222-8333-944455556666')).toEqual({
      operacion: 'pou_modificar',
      origenRef: '5b1f0c0e-1111-4222-8333-944455556666',
    })
  })

  it('reconoce editar_estructura con nodo y origen', () => {
    expect(parsearMarcadorOperacion('nodo:HGA|REP-12|Dirección > Depto|origen:CPH-J-POU-00003')).toEqual({
      operacion: 'editar_estructura',
      origenRef: 'CPH-J-POU-00003',
      nodo: { sigla: 'HGA', codigoReparticion: 'REP-12' },
    })
  })

  it('nodo sin origen es alta nueva (null)', () => {
    expect(parsearMarcadorOperacion('nodo:HGA|REP-12|Dirección > Depto')).toBeNull()
  })

  it('texto libre, vacío o nulo es null', () => {
    expect(parsearMarcadorOperacion('Expediente 123')).toBeNull()
    expect(parsearMarcadorOperacion('pou_a_pof:')).toBeNull()
    expect(parsearMarcadorOperacion('')).toBeNull()
    expect(parsearMarcadorOperacion(null)).toBeNull()
  })
})
