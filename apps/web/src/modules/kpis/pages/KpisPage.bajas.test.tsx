import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('react-router-dom', () => ({ Link: ({ to, children }: { to: string; children: string }) => <a href={to}>{children}</a> }))
const vacio = { data: undefined, isLoading: false, isError: false }
vi.mock('../hooks/useKpis', () => ({
  useKpiDotacion: () => vacio,
  useKpiConcursos: () => vacio,
  useKpiAlertas: () => vacio,
  useKpiBajas: () => ({ data: { bajasSinConcurso: 386, bajasSinCargo: 1864, porEscalafon: [{ escalafon: 'Médicos', total: 386 }] }, isLoading: false }),
}))

const { KpisPage } = await import('./KpisPage')

describe('KpisPage: tarjetas de bajas', () => {
  it('muestra los dos grupos de Bajas sin concurso y ya no habla de validar ni confirmar', () => {
    const html = renderToStaticMarkup(<KpisPage />)
    expect(html).toContain('Bajas sin concurso')
    expect(html).toContain('Bajas sin cargo')
    expect(html).toContain('386')
    expect(html).toContain('1864')
    expect(html).not.toMatch(/a validar|Bajas confirmadas/)
  })
})
