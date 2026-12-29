import { describe, it, expect } from 'vitest'
import { resolverFilas, claveFila } from '../modules/actualizadores/concursos/matcher.js'
import { calcularCambios, clasificarFila, validarBaja, soloSistema } from '../modules/actualizadores/concursos/diff.js'
import type { ConcursoExistente, FilaConcursoNormalizada } from '../dominio/actualizadores/tipos.js'

const fila = (o: Partial<FilaConcursoNormalizada> = {}): FilaConcursoNormalizada => ({
  origen: 'cph', hoja: 'Base de Concursos', filaOrigen: 2, sigla: 'HGAP', motivoOrigen: 'baja', origenCrudo: 'Bajas 2025',
  origenDesconocido: false, eeBaja: null, idSialRolBaja: null, eeConcurso: null, estado: 'activo', sinEstado: false,
  noProspera: false, subEstado: null, fechaBaja: null, escalafon: null, puestoSolicitado: null, puestoBaja: null,
  especialidadSolicitada: null, especialidadBaja: null, cambioEspecialidad: null, codigoSeguimiento: null, etapa: null,
  tipificadorObraServicio: null, ...o,
}) as FilaConcursoNormalizada
const conc = (o: Partial<ConcursoExistente> = {}): ConcursoExistente => ({
  id: 'c1', tipo: 'cph', efector: 'HGAP', motivoOrigen: 'baja', eeBaja: null, idSialRolBaja: null, eeConcurso: null,
  codigoCargo: null, codigoCargoMapeo: null, estado: 'activo', etapa: 1, tipoCargoId: null, especialidadId: null,
  fechaBaja: null, subEstado: null, cambioEspecialidad: null, puestoSolicitado: null, especialidadSolicitada: null, ...o,
})

describe('resolverFilas CPH', () => {
  it('resuelve por EE concurso normalizado', () => {
    const r = resolverFilas([fila({ eeConcurso: '2023-31' })], [conc({ id: 'a', eeConcurso: 'EX-2023-0031-GCABA-HGAP' })])
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'a' })
  })
  it('fallback por CARGO BAJA + EE BAJA y por código de seguimiento (solo BD sin EE concurso)', () => {
    const exist = [
      conc({ id: 'b', idSialRolBaja: '001-1', eeBaja: '2020-5' }),
      conc({ id: 'c', codigoCargo: 'cph-p-77' }),
    ]
    const r = resolverFilas([
      fila({ eeConcurso: '2024-1', idSialRolBaja: '001-1', eeBaja: '2020-5' }),
      fila({ codigoSeguimiento: 'CPH-P-77' }),
    ], exist)
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'b' })
    expect(r[1]).toMatchObject({ estado: 'existente', concursoId: 'c' })
  })
  it('nuevo cuando no hay coincidencia', () => {
    expect(resolverFilas([fila({ eeConcurso: '2025-9' })], [conc({ eeConcurso: '2025-1' })])[0].estado).toBe('nuevo')
  })
  it('clave repetida en el archivo y varias coincidencias en BD => ambiguo', () => {
    const r = resolverFilas([fila({ eeConcurso: '2025-9' }), fila({ eeConcurso: '2025-9' })], [])
    expect(r.map((x) => x.estado)).toEqual(['ambiguo', 'ambiguo'])
    const r2 = resolverFilas([fila({ eeConcurso: '2025-1' })], [conc({ id: 'a', eeConcurso: '2025-1' }), conc({ id: 'b', eeConcurso: '2025-1' })])
    expect(r2[0]).toMatchObject({ estado: 'ambiguo', concursoId: null })
  })
  it('sin ninguna clave => ambiguo', () => {
    expect(claveFila(fila())).toBeNull()
    expect(resolverFilas([fila()], [])[0].estado).toBe('ambiguo')
  })
})

describe('resolverFilas CEETPS', () => {
  const f = (o: Partial<FilaConcursoNormalizada>) => fila({ origen: 'ceetps', ...o })
  const c = (o: Partial<ConcursoExistente>) => conc({ tipo: 'ceetps', ...o })
  it('par (EX BAJA, EXPEDIENTE CONCURSO)', () => {
    const r = resolverFilas([f({ eeBaja: '2020-1', eeConcurso: '2024-5' })], [c({ id: 'p', eeBaja: '2020-1', eeConcurso: '2024-5' })])
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'p' })
  })
  it('si la BD tiene el par con EE concurso vacío, completa por EX BAJA', () => {
    const r = resolverFilas([f({ eeBaja: '2020-1', eeConcurso: '2024-5' })], [c({ id: 'p', eeBaja: '2020-1', eeConcurso: null })])
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'p' })
  })
  it('par repetido en el archivo => ambiguo; CPH no se mezcla con CEETPS', () => {
    const r = resolverFilas([f({ eeBaja: '2020-1', eeConcurso: '2024-5' }), f({ eeBaja: '2020-1', eeConcurso: '2024-5' })], [])
    expect(r.map((x) => x.estado)).toEqual(['ambiguo', 'ambiguo'])
    expect(resolverFilas([f({ eeBaja: '2020-1', eeConcurso: '2024-5' })], [conc({ eeBaja: '2020-1', eeConcurso: '2024-5' })])[0].estado).toBe('nuevo')
  })
})

describe('calcularCambios', () => {
  it('diferencia solo de formato = sin cambios', () => {
    const cambios = calcularCambios(
      fila({ eeConcurso: '2023-31', subEstado: 'a-caratulado', fechaBaja: new Date('2023-08-18T00:00:00.000Z') }),
      conc({ eeConcurso: 'EX-2023-0031-GCABA', subEstado: 'A-CARATULADO ', fechaBaja: new Date('2023-08-18T00:00:00.000Z') }),
    )
    expect(cambios).toEqual([])
  })
  it('celda vacía no pisa el valor del sistema', () => {
    expect(calcularCambios(fila({ eeBaja: null, subEstado: null }), conc({ eeBaja: '2020-1', subEstado: 'vacante' }))).toEqual([])
  })
  it('informa campo, anterior y nuevo', () => {
    expect(calcularCambios(fila({ estado: 'finalizado' }), conc({ estado: 'activo' }))).toEqual([
      { campo: 'estado', anterior: 'activo', nuevo: 'finalizado' },
    ])
  })
  it('nunca baja la etapa pero sí la sube', () => {
    expect(calcularCambios(fila({ etapa: 1 }), conc({ etapa: 2 }))).toEqual([])
    expect(calcularCambios(fila({ etapa: 2 }), conc({ etapa: 1 }))).toEqual([{ campo: 'etapa', anterior: 1, nuevo: 2 }])
  })
  it('no toca campos fuera de la lista blanca', () => {
    const cambios = calcularCambios(fila({ sigla: 'OTRO', escalafon: 'POU', puestoBaja: 'X' }), conc())
    expect(cambios).toEqual([])
  })
})

describe('validarBaja', () => {
  const bajas = new Map([['A', { puestoHasta: new Date('2025-01-01') }], ['B', { puestoHasta: null }]])
  it('los 4 resultados', () => {
    expect(validarBaja('A', bajas, null)).toBe('ok')
    expect(validarBaja(null, bajas, null)).toBe('sin CARGO BAJA')
    expect(validarBaja('Z', bajas, new Date('2019-05-01T00:00:00.000Z'))).toBe('baja anterior a 2024, fuera del archivo de bajas')
    expect(validarBaja('B', bajas, new Date('2025-05-01T00:00:00.000Z'))).toBe('baja aún no registrada en SIAL')
    expect(validarBaja('Z', bajas, null)).toBe('baja aún no registrada en SIAL')
  })
})

describe('clasificarFila', () => {
  const ctx = { efectores: new Set(['HGAP']), bajasPorIdSialRol: new Map([['A', { puestoHasta: new Date('2025-01-01') }]]) }
  const nuevo = { estado: 'nuevo' as const, concursoId: null, clave: 'k' }
  const existente = { estado: 'existente' as const, concursoId: 'c1', clave: 'k' }

  it('alta de abierto con baja válida => nuevo', () => {
    expect(clasificarFila(fila({ idSialRolBaja: 'A' }), nuevo, null, ctx).categoria).toBe('nuevo')
  })
  it('finalizado no existente no se inserta', () => {
    expect(clasificarFila(fila({ estado: 'finalizado', idSialRolBaja: 'A' }), nuevo, null, ctx)).toMatchObject({ categoria: 'no_actualizado', motivo: 'finalizado no cargado' })
  })
  it('finalizado existente se actualiza', () => {
    const r = clasificarFila(fila({ estado: 'finalizado' }), existente, conc({ estado: 'activo' }), ctx)
    expect(r.categoria).toBe('modificado')
    expect(r.cambios[0]).toMatchObject({ campo: 'estado', nuevo: 'finalizado' })
  })
  it('existente igual => sin_cambios; ambiguo => ambiguo', () => {
    expect(clasificarFila(fila(), existente, conc(), ctx).categoria).toBe('sin_cambios')
    expect(clasificarFila(fila(), { estado: 'ambiguo', concursoId: null, clave: 'k', motivo: 'clave repetida en el archivo' }, null, ctx))
      .toMatchObject({ categoria: 'ambiguo', motivo: 'clave repetida en el archivo' })
  })
  it('motivos de no_actualizado', () => {
    expect(clasificarFila(fila({ origenDesconocido: true, motivoOrigen: null }), nuevo, null, ctx).motivo).toMatch(/origen desconocido/)
    expect(clasificarFila(fila({ sigla: 'XXX', idSialRolBaja: 'A' }), nuevo, null, ctx).motivo).toMatch(/efector inexistente/)
    expect(clasificarFila(fila({ idSialRolBaja: null }), nuevo, null, ctx).motivo).toBe('sin CARGO BAJA')
    expect(clasificarFila(fila({ idSialRolBaja: 'Z', fechaBaja: new Date('2020-01-01T00:00:00.000Z') }), nuevo, null, ctx).motivo)
      .toBe('baja anterior a 2024, fuera del archivo de bajas')
    expect(clasificarFila(fila({ estado: null, noProspera: true, origen: 'ceetps' }), nuevo, null, ctx).categoria).toBe('no_actualizado')
  })
  it('la baja solo se valida para origen baja', () => {
    expect(clasificarFila(fila({ motivoOrigen: 'ampliacion', idSialRolBaja: null }), nuevo, null, ctx).categoria).toBe('nuevo')
  })
  it('no revalida la baja de concursos existentes', () => {
    expect(clasificarFila(fila({ idSialRolBaja: null }), existente, conc({ idSialRolBaja: '1' }), ctx).categoria).not.toBe('no_actualizado')
  })
})

describe('soloSistema', () => {
  it('concursos de la BD no vistos en el archivo', () => {
    const exist = [conc({ id: 'a' }), conc({ id: 'b' }), conc({ id: 'c', tipo: 'ceetps' })]
    const r = soloSistema(exist, [{ estado: 'existente', concursoId: 'a', clave: 'k' }], 'cph')
    expect(r.map((x) => x.id)).toEqual(['b'])
  })
})

describe('resolverFilas: textos que no son expedientes ("CARGO POU")', () => {
  it('CPH sin EE concurso real se encuentra por código de cargo aunque la base tenga "CARGO POU" como EE', () => {
    const r = resolverFilas(
      [fila({ eeConcurso: null, eeBaja: 'CARGOPOU', idSialRolBaja: null, codigoSeguimiento: 'CPH-G-06972' })],
      [conc({ id: 'k1', eeConcurso: 'CARGO POU', eeBaja: 'CARGO POU', codigoCargo: 'CPH-G-06972' })],
    )
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'k1' })
  })
})

describe('resolverFilas: último recurso por código de cargo', () => {
  it('CPH con EE concurso nuevo encuentra el concurso abierto sin EE del mismo cargo (no crea otro)', () => {
    const r = resolverFilas(
      [fila({ eeConcurso: '2026-54389190', eeBaja: '2026-48887702', idSialRolBaja: '001055783-1', codigoCargoMapeo: 'CPH-G-01216' })],
      [conc({ id: 'k2', eeConcurso: null, eeBaja: '2026-48887702', idSialRolBaja: null, codigoCargo: 'CPH-G-01216', estado: 'no_iniciado' })],
    )
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'k2' })
  })
  it('un concurso finalizado del mismo cargo no se reutiliza', () => {
    const r = resolverFilas(
      [fila({ eeConcurso: '2026-1', codigoCargoMapeo: 'CPH-P-1' })],
      [conc({ id: 'k3', eeConcurso: null, codigoCargo: 'CPH-P-1', estado: 'finalizado' })],
    )
    expect(r[0].estado).toBe('nuevo')
  })
  it('CEETPS: cargo con concurso abierto sin EE concurso se reutiliza', () => {
    const r = resolverFilas(
      [fila({ origen: 'ceetps', eeConcurso: '2026-53533961', eeBaja: '2026-53205111', codigoCargoMapeo: 'ENF-10177' })],
      [conc({ id: 'k4', tipo: 'ceetps', eeConcurso: null, eeBaja: null, codigoCargo: 'ENF-10177', estado: 'autorizado' })],
    )
    expect(r[0]).toMatchObject({ estado: 'existente', concursoId: 'k4' })
  })
})

describe('TIPIFICADOR 1 que es solo etiqueta ("CARGO POU")', () => {
  it('en un concurso existente no cambia el motivo', () => {
    const cambios = calcularCambios(fila({ motivoOrigen: 'ampliacion', motivoInferido: true }), conc({ motivoOrigen: 'baja' }))
    expect(cambios.find((c) => c.campo === 'motivo_origen')).toBeUndefined()
  })
})
describe('calcularCambios: reglas del 10/12/2026', () => {
  it('un concurso finalizado no vuelve atrás', () => {
    expect(calcularCambios(fila({ estado: 'suspendido' }), conc({ estado: 'finalizado' })).map((c) => c.campo)).not.toContain('estado')
  })
  it('el sub-estado CPH no retrocede, pero sí avanza y puede pasar a desierto', () => {
    expect(calcularCambios(fila({ subEstado: 'a-caratulado' }), conc({ subEstado: 'b-sorteo jur' })).map((c) => c.campo)).not.toContain('sub_estado')
    expect(calcularCambios(fila({ subEstado: 'c-dispo de llamado' }), conc({ subEstado: 'b-sorteo jur' })).map((c) => c.campo)).toContain('sub_estado')
    expect(calcularCambios(fila({ subEstado: 'q-desierto' }), conc({ subEstado: 'b-sorteo jur' })).map((c) => c.campo)).toContain('sub_estado')
  })
  it('en un concurso creado en el sistema el Excel solo completa vacíos', () => {
    const cambios = calcularCambios(
      fila({ motivoOrigen: 'baja', idSialRolBaja: '001-1', especialidadId: 9, eeConcurso: '2026-1', estado: 'activo' }),
      conc({ motivoOrigen: 'alta_por_baja', idSialRolBaja: null, especialidadId: 5, eeConcurso: null, estado: 'no_iniciado' }),
    )
    const campos = cambios.map((c) => c.campo)
    expect(campos).not.toContain('motivo_origen')
    expect(campos).not.toContain('especialidad_id')
    expect(campos).toEqual(expect.arrayContaining(['id_sial_rol_baja', 'ee_concurso', 'estado']))
  })
  it('en un concurso del sistema activo, el Excel no le cambia el estado', () => {
    const cambios = calcularCambios(fila({ estado: 'no_iniciado' }), conc({ motivoOrigen: 'retencion_de_cargo', estado: 'activo' }))
    expect(cambios.map((c) => c.campo)).not.toContain('estado')
  })
})
describe('calcularCambios: concursos en cargos R-', () => {
  it('no copia el mapeo del Excel (apunta al cargo del titular)', () => {
    const cambios = calcularCambios(fila({ codigoCargoMapeo: 'CPH-P-03354' }), conc({ codigoCargo: 'R-CPH-P-00003', codigoCargoMapeo: null }))
    expect(cambios.map((c) => c.campo)).not.toContain('codigo_cargo_mapeo')
  })
})

describe('destino único por cargo (concursos que nacen de una baja)', () => {
  const nueva = (n: number, cargoDestino: string | null): any => ({
    origen: 'cph', hoja: 'h', filaOrigen: n, sigla: 'HGA', motivoOrigen: 'baja', origenCrudo: 'Baja', origenDesconocido: false,
    eeBaja: `2025-${n}`, idSialRolBaja: `00000000${n}-1`, eeConcurso: `2026-${n}`, estado: 'activo', sinEstado: false, noProspera: false,
    subEstado: null, fechaBaja: null, escalafon: 'POF', puestoSolicitado: null, puestoBaja: null, especialidadSolicitada: null,
    especialidadBaja: null, cambioEspecialidad: null, codigoSeguimiento: null, etapa: 1, tipificadorObraServicio: null, tipificadores: [],
    cargoDestino,
  })
  const abierto = (id: string, codigoCargo: string): any => ({
    id, tipo: 'cph', efector: 'HGA', motivoOrigen: 'baja', eeBaja: null, idSialRolBaja: null, eeConcurso: `2020-${id}`, codigoCargo,
    codigoCargoMapeo: null, estado: 'activo', etapa: 1, tipoCargoId: null, especialidadId: null, fechaBaja: null, subEstado: null,
    cambioEspecialidad: null, puestoSolicitado: null, especialidadSolicitada: null,
  })
  it('dos filas nuevas al mismo cargo: la segunda queda ambigua', () => {
    const r = resolverFilas([nueva(1, 'CPH-P-00001'), nueva(2, 'CPH-P-00001'), nueva(3, 'CPH-P-00002')], [])
    expect(r.map((x) => x.estado)).toEqual(['nuevo', 'ambiguo', 'nuevo'])
    expect(r[1].motivo).toMatch(/ya recibe otro concurso nuevo/)
  })
  it('un destino con concurso abierto en la base queda ambiguo', () => {
    const [r] = resolverFilas([nueva(1, 'R-CPH-P-00001')], [abierto('x', 'R-CPH-P-00001')])
    expect(r.estado).toBe('ambiguo')
    expect(r.motivo).toMatch(/ya tiene un concurso abierto/)
  })
  it('un destino con concurso finalizado no bloquea', () => {
    const [r] = resolverFilas([nueva(1, 'CPH-P-00001')], [{ ...abierto('x', 'CPH-P-00001'), estado: 'finalizado' }])
    expect(r.estado).toBe('nuevo')
  })
  it('sin destino (propuesta) no se comparan cargos', () => {
    const r = resolverFilas([nueva(1, null), nueva(2, null)], [])
    expect(r.map((x) => x.estado)).toEqual(['nuevo', 'nuevo'])
  })
})
