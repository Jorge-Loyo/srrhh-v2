import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('../hooks/useReportes', () => ({ useKpiDotacionHistorica: () => ({ data: undefined, isLoading: false }) }))
vi.mock('../components/IndicadoresCargosSection', () => ({ IndicadoresCargosSection: () => null }))
vi.mock('../components/DistribucionCargosSection', () => ({ DistribucionCargosSection: () => null }))
vi.mock('../components/EvolucionDotacionChart', () => ({ EvolucionDotacionChart: () => null }))
vi.mock('../components/EvolucionEspecialidadChart', () => ({ EvolucionEspecialidadChart: () => null }))

const { ReportesPage } = await import('./ReportesPage')

describe('ReportesPage', () => {
  it('no ofrece los slides con cifras de ejemplo', () => {
    const html = renderToStaticMarkup(<ReportesPage />)
    expect(html).toContain('Evolución de dotación')
    expect(html).not.toContain('Presentación — slides')
  })
})
