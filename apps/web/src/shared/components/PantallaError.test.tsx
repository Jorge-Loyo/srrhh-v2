import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('react-router-dom', () => ({
  useRouteError: () => new TypeError('algo interno: toLocaleString of undefined'),
  Link: ({ to, children }: { to: string; children: string }) => <a href={to}>{children}</a>,
}))

const { PantallaError } = await import('./PantallaError')

describe('PantallaError', () => {
  it('explica el problema en castellano y ofrece salir, sin mostrar el error crudo', () => {
    const html = renderToStaticMarkup(<PantallaError />)
    expect(html).toContain('Algo salió mal')
    expect(html).toContain('Reintentar')
    expect(html).toContain('href="/"')
    expect(html).not.toContain('toLocaleString')
  })
})
