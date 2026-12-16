import { describe, it, expect } from 'vitest'
import { bodyCambiarCandidato } from './cambioCandidato'

describe('bodyCambiarCandidato', () => {
  it('si ya hubo INSAL, el candidato no aceptó: queda excluido y se limpia la fecha INSAL', () => {
    expect(bodyCambiarCandidato('b', '2026-12-16', ['a'])).toEqual({
      inscriptoReservadoId: null,
      insalAceptado: null,
      fechaInsal: null,
      insalRechazados: ['a', 'b'],
    })
  })

  it('no repite un candidato ya excluido', () => {
    expect(bodyCambiarCandidato('a', '2026-12-16', ['a']).insalRechazados).toEqual(['a'])
  })

  it('si todavía no hubo INSAL, es una corrección: solo se quita la reserva', () => {
    expect(bodyCambiarCandidato('b', null, ['a'])).toEqual({
      inscriptoReservadoId: null,
      insalAceptado: null,
    })
  })
})
