import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const useValidacionRetenciones = vi.fn()
vi.mock('../hooks/useCadenaRetencion', () => ({ useValidacionRetenciones }))
vi.mock('@/shared/lib/api-client', () => ({ apiClient: {} }))

const { ValidacionRetencionesPage } = await import('./ValidacionRetencionesPage')

const cargo = (codigoCargo: string, motivoBloqueo: string | null) => ({
  codigoCargo, codigo: codigoCargo, literalPuesto: 'MEDICO', motivoBloqueo,
  hospital: { sigla: 'HGAIP', nombre: 'Hospital' }, escalafon: { nombre: 'Profesional' },
})

function render(motivo: string | null) {
  useValidacionRetenciones.mockReturnValue({
    data: [{ persona: { id: 'A', cuil: 'A', apellidoNombre: 'PEREZ' }, cargos: [cargo('C1', motivo)] }],
  })
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ValidacionRetencionesPage />
    </QueryClientProvider>,
  )
}
const boton = (html: string) => html.match(/<button[^>]*>Confirmar retención<\/button>/)![0]

describe('ValidacionRetencionesPage — regla R-01 (D5)', () => {
  it('deshabilita el botón y muestra el motivo', () => {
    const html = render('Tiene otro cargo de ejecución activo (C2): corresponde una baja')
    expect(boton(html)).toContain('disabled')
    expect(html).toContain('Tiene otro cargo de ejecución activo (C2)')
  })

  it('lo deja habilitado si no hay motivo', () => {
    expect(boton(render(null))).not.toContain('disabled=""')
  })
})
