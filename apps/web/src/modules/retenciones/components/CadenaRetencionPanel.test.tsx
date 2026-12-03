import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const useCadenaRetencion = vi.fn()
vi.mock('../hooks/useCadenaRetencion', () => ({ useCadenaRetencion }))

const { CadenaRetencionPanel } = await import('./CadenaRetencionPanel')

const nodo = (codigoCargo: string) => ({ codigoCargo })
const render = (codigoCargo: string | null, data: unknown) => {
  useCadenaRetencion.mockReturnValue({ data })
  return renderToStaticMarkup(<CadenaRetencionPanel codigoCargo={codigoCargo} />)
}

describe('CadenaRetencionPanel (O-31)', () => {
  it('se muestra cuando el cargo forma parte de una cadena', () => {
    expect(render('X-1', { nodos: [nodo('X-1'), nodo('R-X-1')] })).toContain('Cadena de retención')
    expect(useCadenaRetencion).toHaveBeenLastCalledWith('X-1')
  })

  it('no se muestra si la cadena es solo el propio cargo', () => {
    expect(render('X-1', { nodos: [nodo('X-1')] })).toBe('')
  })

  it('no consulta ni se muestra sin código dim', () => {
    expect(render(null, undefined)).toBe('')
    expect(useCadenaRetencion).toHaveBeenLastCalledWith(undefined)
  })
})
