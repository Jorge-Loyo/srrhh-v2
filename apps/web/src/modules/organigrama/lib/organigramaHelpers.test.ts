import { describe, it, expect } from 'vitest'
import { etiquetaSituacion, searchOrgTree } from './organigramaHelpers'
import type { OrganigramaNodo } from '../hooks/useOrganigrama'

describe('etiquetaSituacion', () => {
  it('muestra la retención de cargo en texto legible, venga como venga', () => {
    expect(etiquetaSituacion('retencion_de_cargo')).toBe('retención de cargo')
    expect(etiquetaSituacion('retencion de cargo')).toBe('retención de cargo')
    expect(etiquetaSituacion('Retencion de Cargo')).toBe('retención de cargo')
  })
  it('deja el resto en minúscula y sin guiones bajos', () => {
    expect(etiquetaSituacion('Comision')).toBe('comisión')
    expect(etiquetaSituacion('licencia_especial')).toBe('licencia especial')
  })
})

describe('searchOrgTree', () => {
  const nodo = (extra: Record<string, unknown>) =>
    ({ id: 'N0', nombre: 'div legales', tipo: 'DIV', persona: null, cargoVacante: null, otrosTitulares: [], titularEnRetencion: null, hijos: [], ...extra }) as unknown as OrganigramaNodo
  const arbol = nodo({
    id: 'RAIZ',
    nombre: 'hospital',
    hijos: [
      nodo({ id: 'A', persona: { nombre: 'Perez, Ana', cargo: 'jefe', codigoCargo: 'CPH-D-000007' }, otrosTitulares: [{ nombre: 'Gomez, Luis', codigoCargo: 'ENF-J-1' }] }),
      nodo({ id: 'B', cargoVacante: { cargoId: 'c', codigoCargo: 'GER-000099' } }),
      nodo({ id: 'C', titularEnRetencion: { nombre: 'Diaz, Eva', codigoCargo: null } }),
    ],
  })
  const ids = (q: string) => searchOrgTree(arbol, q).map((m) => m.id)

  it('encuentra por código de cargo, ocupado o vacante', () => {
    expect(ids('cph-d-000007')).toEqual(['A'])
    expect(ids('GER-000099')).toEqual(['B'])
  })
  it('encuentra a co-jefes y a jefes en retención', () => {
    expect(ids('gomez')).toEqual(['A'])
    expect(ids('ENF-J-1')).toEqual(['A'])
    expect(ids('diaz')).toEqual(['C'])
  })
})
