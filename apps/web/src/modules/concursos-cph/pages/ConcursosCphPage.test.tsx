import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const usuario = vi.hoisted(() => ({ permisos: [] as { modulo: string; accion: string }[] }))
vi.mock('@/modules/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: usuario }) }))
vi.mock('@/modules/cargos/hooks/useBandejaGestionDim', () => ({ useBandejaGestionDim: () => ({}) }))
vi.mock('../components/ConcursosListaTab', () => ({ ConcursosListaTab: () => <div>listado</div> }))
vi.mock('../components/JuradosTab', () => ({ JuradosTab: () => null }))
vi.mock('../components/OrdenesMeritoTab', () => ({ OrdenesMeritoTab: () => null }))

const { ConcursosCphPage } = await import('./ConcursosCphPage')

describe('ConcursosCphPage', () => {
  it('con concursos-cph/ver muestra las tres pestañas: ya no hay permisos por pestaña', () => {
    usuario.permisos = [{ modulo: 'concursos-cph', accion: 'ver' }]
    const html = renderToStaticMarkup(<ConcursosCphPage />)
    expect(html).toContain('Concursos')
    expect(html).toContain('Jurados')
    expect(html).toContain('Órdenes de mérito')
    expect(html).toContain('listado')
  })
  it('sin concursos-cph/ver no muestra nada del módulo', () => {
    usuario.permisos = []
    const html = renderToStaticMarkup(<ConcursosCphPage />)
    expect(html).toContain('No tenés permiso')
    expect(html).not.toContain('listado')
  })
})
