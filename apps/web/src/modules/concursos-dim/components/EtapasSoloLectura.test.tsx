import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EtapasSoloLectura } from './EtapasSoloLectura'
import type { ConcursoDimDetalle } from '../lib/etapa1'

const concurso = { tipo: 'ceetps', ceetps: { dispoLlamado: 'DI-1' } } as unknown as ConcursoDimDetalle

describe('EtapasSoloLectura', () => {
  it('dice dónde se editan las etapas 2 a 5 y muestra los datos cargados', () => {
    const html = renderToStaticMarkup(<EtapasSoloLectura concurso={concurso} etapa={2} />)
    expect(html).toContain('Las etapas 2 a 5 se gestionan desde Concursos CEETPS.')
    expect(html).not.toContain('carga semanal')
    expect(html).toContain('DI-1')
  })
})
