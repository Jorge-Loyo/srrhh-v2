import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Prisma } from '@prisma/client'

// =============================================================================
// Módulo Personas sobre dim_*: lista (búsqueda + filtros de catálogo), detalle,
// sial-roles, bajas SIAL y catálogos. Se mockea prisma.$queryRaw y se inspecciona
// el SQL generado (mismo patrón que el test anterior de conCargoVigente).
// =============================================================================

const $queryRaw = vi.fn()
vi.mock('../shared/prisma.js', () => ({ prisma: { $queryRaw } }))

const { personasQuerySchema } = await import('../modules/personas/personas.schema.js')
const {
  listPersonasService,
  getPersonaByIdService,
  getPersonaSialRolesService,
  getPersonaBajasSialService,
  getPersonasCatalogosService,
} = await import('../modules/personas/personas.service.js')

const norm = (s: string) => s.replace(/\s+/g, ' ')
function sqlDeLlamada(i: number): Prisma.Sql {
  return $queryRaw.mock.calls[i][0] as Prisma.Sql
}
// SQL del listado (la 1ª llamada es la página; la 2ª, el conteo).
const sqlLista = () => norm(sqlDeLlamada(0).text)
const valoresLista = () => sqlDeLlamada(0).values
const sqlConteo = () => norm(sqlDeLlamada(1).text)

const CUIL = '27304004180'

beforeEach(() => {
  vi.clearAllMocks()
})

async function lista(q: Record<string, string> = {}) {
  $queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 0n }])
  return listPersonasService(personasQuerySchema.parse(q))
}

describe('schema', () => {
  it('convierte "true"/"false" a boolean y deja undefined si no vienen', () => {
    expect(personasQuerySchema.parse({ conCargoVigente: 'true' }).conCargoVigente).toBe(true)
    expect(personasQuerySchema.parse({ soloJefes: 'false' }).soloJefes).toBe(false)
    expect(personasQuerySchema.parse({ activo: 'true' }).activo).toBe(true)
    expect(personasQuerySchema.parse({}).conCargoVigente).toBeUndefined()
  })

  it('acepta ids de catálogo dim (no uuid) y rechaza vacíos', () => {
    const q = personasQuerySchema.parse({
      hospitalId: 'HGAP',
      escalafonId: 'Nueva Carrera Profesional Hospitalaria',
      codigoRegistroId: '22',
      puestoCargoId: '5',
      especialidadPuestoId: '904',
    })
    expect(q.hospitalId).toBe('HGAP')
    expect(q.codigoRegistroId).toBe('22')
    expect(q.puestoCargoId).toBe('5')
    expect(() => personasQuerySchema.parse({ hospitalId: '' })).toThrow()
  })

  it('parsea `grupos` JSON con ids dim y rechaza JSON inválido', () => {
    const q = personasQuerySchema.parse({
      grupos: JSON.stringify([{ hospitalId: 'HQ', codigoRegistroId: '37' }, {}]),
    })
    expect(q.grupos).toEqual([{ hospitalId: 'HQ', codigoRegistroId: '37' }])
    expect(() => personasQuerySchema.parse({ grupos: '{no-json' })).toThrow()
  })
})

describe('listPersonasService', () => {
  it('sin filtros: pagina sobre dim_personas, devuelve meta y no toca tablas legacy', async () => {
    $queryRaw
      .mockResolvedValueOnce([{ id: CUIL }])
      .mockResolvedValueOnce([{ count: 120n }])
    const r = await listPersonasService(personasQuerySchema.parse({ page: '2', limit: '50' }))
    expect(r.meta).toEqual({ total: 120, page: 2, limit: 50, pages: 3 })
    expect(r.data).toEqual([{ id: CUIL }])
    const sql = sqlLista()
    expect(sql).toContain('FROM dim_personas p')
    expect(sql).toContain('ORDER BY p.apellido_nombre ASC, p.cuil ASC LIMIT $1 OFFSET $2')
    expect(valoresLista().slice(0, 2)).toEqual([50, 50])
    expect(sql).toContain("substring(pg.cuil from 3 for 8) AS \"numeroDoc\"")
    expect(sql).toContain("'DNI' AS \"tipoDoc\"")
    expect(sql).not.toMatch(/\b(FROM|JOIN) (personas|ocupaciones|cargos|hospitales|codigos_registro|escalafones|puestos_cargo|especialidades_puesto|padron_historico)\b/)
    expect(sqlConteo()).not.toContain('LATERAL')
  })

  it('el puesto principal se elige vigente primero y el último si no hay vigente', async () => {
    await lista()
    const sql = sqlLista()
    expect(sql).toContain('(a.fecha_hasta IS NULL) DESC, (pu.puesto_hasta IS NULL) DESC, a.fecha_desde DESC NULLS LAST, a.id DESC')
    // la lista ya no deriva fechas de alta/modificación del puesto
    expect(sql).not.toContain('"createdAt"')
    expect(sql).not.toContain('"updatedAt"')
    // la especialidad principal sale de dim_personas, no del puesto principal
    expect(sql).toContain(`NULLIF(TRIM(pg.especialidad), '') AS "especialidadPrincipal"`)
    // especialidadCph ya no se deriva del puesto
    expect(sql).not.toContain('especialidadCph')
  })

  it('búsqueda: nombre (tsvector), CUIL y DNI (8 dígitos centrales del CUIL)', async () => {
    await lista({ search: 'perez juan' })
    const sql = sqlLista()
    expect(sql).toContain("to_tsvector('spanish_unaccent', p.apellido_nombre)")
    expect(sql).toContain('p.cuil ILIKE')
    expect(sql).toContain('substring(p.cuil from 3 for 8) ILIKE')
    expect(valoresLista()).toContain('perez:* & juan:*')
    expect(valoresLista()).toContain('%perez juan%')
    // el conteo usa el mismo WHERE
    expect(sqlConteo()).toContain('substring(p.cuil from 3 for 8) ILIKE')
  })

  it('búsqueda por CUIL y por DNI usan el patrón recibido', async () => {
    await lista({ search: CUIL })
    expect(valoresLista()).toContain(`%${CUIL}%`)
    vi.clearAllMocks()
    await lista({ search: '30400418' })
    expect(valoresLista()).toContain('%30400418%')
  })

  it('activo filtra por dim_personas.activo', async () => {
    await lista({ activo: 'false' })
    expect(sqlLista()).toContain('p.activo = $1')
    expect(valoresLista()[0]).toBe(false)
  })

  it('hospitalId filtra por dim_puestos.efector (sigla) dentro de un EXISTS', async () => {
    await lista({ hospitalId: 'HGAP' })
    const sql = sqlLista()
    expect(sql).toContain('EXISTS ( SELECT 1 FROM dim_actividad_hechos a2 JOIN dim_puestos pu2 ON pu2.id_sial_rol = a2.id_sial_rol')
    expect(sql).toContain('LEFT JOIN dim_cargos cc ON cc.codigo_cargo = a2.codigo_cargo')
    expect(sql).toContain('pu2.efector = $')
    expect(valoresLista()).toContain('HGAP')
  })

  it('escalafonId filtra por los códigos de registro de dim_carreras de ese escalafón', async () => {
    await lista({ escalafonId: 'Salud - Guardias' })
    const sql = sqlLista()
    expect(sql).toContain('pu2.codigo_registro IN ( SELECT dc.codigo_registro FROM dim_carreras dc WHERE COALESCE(dc.escalafon, dc.lit_cod_reg) = $')
    expect(valoresLista()).toContain('Salud - Guardias')
  })

  it('codigoRegistroId filtra por dim_puestos.codigo_registro', async () => {
    await lista({ codigoRegistroId: '22' })
    expect(sqlLista()).toContain('pu2.codigo_registro = $')
    expect(valoresLista()).toContain('22')
  })

  it('modalidad: pof/pou comparan dim_cargos.modalidad en mayúscula; "ambos" no filtra', async () => {
    await lista({ modalidad: 'pof' })
    expect(sqlLista()).toContain('cc.modalidad = $')
    expect(valoresLista()).toContain('POF')
    vi.clearAllMocks()
    await lista({ modalidad: 'pou' })
    expect(valoresLista()).toContain('POU')
    vi.clearAllMocks()
    await lista({ modalidad: 'ambos' })
    expect(sqlLista()).not.toContain('cc.modalidad')
    expect(sqlLista()).not.toContain('EXISTS')
  })

  it('puestoCargoId → dim_cargos.tipo_cargo_id (entero) y especialidadPuestoId → especialidad_id', async () => {
    await lista({ puestoCargoId: '70', especialidadPuestoId: '904' })
    const sql = sqlLista()
    expect(sql).toContain('cc.tipo_cargo_id = $')
    expect(sql).toContain('cc.especialidad_id = $')
    expect(valoresLista()).toEqual(expect.arrayContaining([70, 904]))
  })

  it('un id de puesto/especialidad no numérico no matchea nada (nunca 500)', async () => {
    await lista({ puestoCargoId: 'abc', especialidadPuestoId: 'x' })
    const sql = sqlLista()
    expect(sql).toContain('FALSE')
    expect(sql).not.toContain('cc.tipo_cargo_id')
  })

  it('varias dimensiones del mismo grupo van en UN EXISTS (misma fila de actividad)', async () => {
    await lista({ hospitalId: 'HGAP', codigoRegistroId: '37', puestoCargoId: '70' })
    const sql = sqlLista()
    expect(sql.match(/EXISTS/g)).toHaveLength(1)
    expect(sql).toContain('pu2.efector = $')
    expect(sql).toContain('pu2.codigo_registro = $')
    expect(sql).toContain('cc.tipo_cargo_id = $')
  })

  it('grupos: cada grupo es un EXISTS y entre grupos hay OR', async () => {
    await lista({
      grupos: JSON.stringify([{ hospitalId: 'HQ' }, { codigoRegistroId: '83' }]),
      especialidadPuestoId: '904',
    })
    const sql = sqlLista()
    expect(sql.match(/EXISTS/g)).toHaveLength(3)
    expect(sql.match(/\) OR EXISTS/g)).toHaveLength(2)
    expect(valoresLista()).toEqual(expect.arrayContaining(['HQ', '83', 904]))
  })

  it('soloJefes: actividad abierta sobre un cargo de conducción', async () => {
    await lista({ soloJefes: 'true' })
    const sql = sqlLista()
    expect(sql).toContain('JOIN dim_cargos cj ON cj.codigo_cargo = aj.codigo_cargo')
    expect(sql).toContain('aj.fecha_hasta IS NULL')
    expect(sql).toContain("tj.tipo_cargo = 'conduccion'")
  })

  it('conCargoVigente: persona activa con actividad abierta sobre un cargo Vigente', async () => {
    await lista({ conCargoVigente: 'true', search: '2711' })
    const sql = sqlLista()
    expect(sql).toContain('p.activo = true AND EXISTS')
    expect(sql).toContain('av.fecha_hasta IS NULL')
    expect(sql).toContain("cv.estado = 'Vigente'")
  })

  it('sin soloJefes ni conCargoVigente no agrega esas condiciones', async () => {
    await lista({ search: '2711' })
    const sql = sqlLista()
    expect(sql).not.toContain('av.fecha_hasta')
    expect(sql).not.toContain('aj.fecha_hasta')
  })

  it('idSial: id_sial_rol exacto o id_sial base (`<id>-%`), escapando comodines', async () => {
    await lista({ idSial: ' 001824155 ' })
    const sql = sqlLista()
    expect(sql).toContain('a3.id_sial_rol = $')
    expect(sql).toContain('a3.id_sial_rol LIKE $')
    expect(valoresLista()).toEqual(expect.arrayContaining(['001824155', '001824155-%']))
    vi.clearAllMocks()
    await lista({ idSial: '10_0%' })
    expect(valoresLista()).toContain('10\\_0\\%-%')
  })
})

// -----------------------------------------------------------------------------
// Detalle
// -----------------------------------------------------------------------------
const personaRow = {
  cuil: CUIL,
  apellidoNombre: 'ABACA,LEILA INGRID',
  fechaNacimiento: new Date('1990-05-01'),
  sexo: 'F',
  activo: true,
  telefono: null,
  mailPersonal: null,
  mailLaboral: null,
  domicilio: null,
  localidad: null,
  provincia: null,
  antiguedadDesde: new Date('2015-01-01'),
  especialidad: ' hematologia ',
}
const base = {
  situacionRevista: 'Planta',
  puestoSituacionRevista: null,
  literalPuesto: 'medico de planta',
  especialidad: 'pediatria',
  codigoRegistro: '37',
  litCodReg: 'Nueva Carrera Profesional Hospitalaria',
  escalafon: 'Nueva Carrera Profesional Hospitalaria',
  codRep: '123',
  descRep: 'Hospital X',
  efector: 'HGAP',
  efectorNombre: 'Hospital Penna',
  cargoIdSistema: null,
  tipoCargo: 'ejecucion',
  tipoCargoNombre: 'Medico de planta',
  tienePuesto: true,
}
const actividadVigente = {
  ...base,
  actividadId: 10,
  idSialRol: '001634656-2',
  fechaDesde: new Date('2020-01-01'),
  fechaHasta: null,
  codigoCargo: 'CPH-P-10733',
}
// Histórica: dim_actividad_hechos.codigo_cargo traía el código de carrera, que
// no existe en dim_cargos → el LEFT JOIN devuelve codigoCargo null.
const actividadHistoricaSinCargo = {
  ...base,
  actividadId: 11,
  idSialRol: '001634656-1',
  situacionRevista: null,
  puestoSituacionRevista: 'Planta',
  fechaDesde: new Date('2010-03-01'),
  fechaHasta: new Date('2019-12-31'),
  codigoCargo: null,
  tipoCargo: null,
  tipoCargoNombre: null,
}

describe('getPersonaByIdService', () => {
  it('arma el detalle con id = CUIL, doc derivado y una entrada por cada id_sial_rol', async () => {
    $queryRaw
      .mockResolvedValueOnce([personaRow])
      .mockResolvedValueOnce([actividadVigente, actividadHistoricaSinCargo])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    const d = await getPersonaByIdService(CUIL)
    expect(d.id).toBe(CUIL)
    expect(d.cuil).toBe(CUIL)
    expect(d.numeroDoc).toBe('30400418')
    expect(d.tipoDoc).toBe('DNI')
    // viene de dim_personas.especialidad, no de la especialidad del puesto ('pediatria')
    expect(d.especialidadPrincipal).toBe('hematologia')
    expect(d).not.toHaveProperty('createdAt')
    expect(d).not.toHaveProperty('updatedAt')
    expect(d.ocupaciones).toHaveLength(2)
    expect(d.ocupaciones.map((o) => o.idSialRol)).toEqual(['001634656-2', '001634656-1'])
    // cargo válido
    expect(d.ocupaciones[0].cargo.codigo).toBe('CPH-P-10733')
    expect(d.ocupaciones[0].hasta).toBeNull()
    // fila histórica sin código de cargo (el código de la actividad no es un cargo)
    expect(d.ocupaciones[1].cargo.codigo).toBeNull()
    expect(d.ocupaciones[1].hasta).toEqual(new Date('2019-12-31'))
    expect(d.ocupaciones[1].situacionRevista).toBe('Planta')
    expect(d.ocupaciones[1].cargo.literalPuesto).toBe('medico de planta')
    // historial de padrón: ambos id_sial_rol con sus fechas, más reciente primero
    expect(d.padronHistorico.map((h) => [h.idSialRol, h.estadoPersona])).toEqual([
      ['001634656-2', 'Vigente'],
      ['001634656-1', 'Baja'],
    ])
    expect(d.padronHistorico[1].fechaAsignada).toEqual(new Date('2010-03-01'))
  })

  it('marca la jefatura cuando el cargo es de conducción', async () => {
    $queryRaw
      .mockResolvedValueOnce([personaRow])
      .mockResolvedValueOnce([{ ...actividadVigente, tipoCargo: 'conduccion', tipoCargoNombre: 'Jefe de servicio' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    const d = await getPersonaByIdService(CUIL)
    expect(d.ocupaciones[0].codigoJefaturas).toBe('conduccion')
    expect(d.ocupaciones[0].jefeEscalafon).toBe('Jefe de servicio')
  })

  it('usa cargo_id_sistema como id del cargo cuando existe', async () => {
    $queryRaw
      .mockResolvedValueOnce([personaRow])
      .mockResolvedValueOnce([{ ...actividadVigente, cargoIdSistema: 'uuid-1' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    const d = await getPersonaByIdService(CUIL)
    expect(d.ocupaciones[0].cargo.id).toBe('uuid-1')
    expect(d.ocupaciones[0].cargoId).toBe('uuid-1')
  })

  it('persona sin actividad: sin ocupaciones; sin especialidad en dim_personas queda null (sin respaldo en el puesto)', async () => {
    $queryRaw
      .mockResolvedValueOnce([{ ...personaRow, especialidad: null }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    const d = await getPersonaByIdService(CUIL)
    expect(d.ocupaciones).toEqual([])
    expect(d.padronHistorico).toEqual([])
    expect(d.especialidadPrincipal).toBeNull()
  })

  it('concursos CPH y CEETPS donde fue designada, por designado_ref_cuil', async () => {
    const concurso = {
      id: 'cph-1',
      estado: 'finalizado',
      subEstado: 'n-designado',
      resolucionDesignacion: 'RESOL-1',
      fechaResolucion: new Date('2026-10-01'),
      cargoSial: null,
      createdAt: new Date('2026-09-01'),
      concursoId: 'c-1',
      fechaVacante: new Date('2026-01-01'),
      efector: 'SSAH',
      efectorNombre: null,
      codigoCargo: 'CPH-P-1',
      literalPuesto: 'medico de planta',
    }
    $queryRaw
      .mockResolvedValueOnce([personaRow])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([concurso])
      .mockResolvedValueOnce([{ ...concurso, id: 'ce-1', estado: 'autorizado' }])
    const d = await getPersonaByIdService(CUIL)
    expect(d.concursosCphDesignado).toHaveLength(1)
    expect(d.concursosCphDesignado[0]).toMatchObject({
      id: 'cph-1',
      estado: 'finalizado',
      cargo: { codigo: 'CPH-P-1', literalPuesto: 'medico de planta' },
      hospital: { sigla: 'SSAH', nombre: 'SSAH' },
      concurso: { id: 'c-1' },
    })
    expect(d.concursosCeetpsDesignado[0].id).toBe('ce-1')
    const sqls = [1, 2, 3].map((i) => norm(sqlDeLlamada(i).text))
    expect(sqls[1]).toContain('FROM dim_concurso_cph cph JOIN dim_concurso co')
    expect(sqls[1]).toContain('cph.designado_ref_cuil = $1')
    expect(sqls[2]).toContain('FROM dim_concurso_ceetps ce JOIN dim_concurso co')
    expect(sqls[2]).toContain('ce.designado_ref_cuil = $1')
    for (const s of sqls) expect(s).not.toMatch(/\b(FROM|JOIN) (personas|ocupaciones|cargos|padron_historico)\b/)
  })

  it('lee solo dim_*: no usa padron_historico ni tablas legacy', async () => {
    $queryRaw
      .mockResolvedValueOnce([personaRow])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    await getPersonaByIdService(CUIL)
    for (let i = 0; i < 4; i++) {
      expect(norm(sqlDeLlamada(i).text)).not.toMatch(
        /\b(FROM|JOIN) (personas|ocupaciones|cargos|hospitales|codigos_registro|escalafones|puestos_cargo|especialidades_puesto|padron_historico|baja_sial_registros|baja_sial_snapshots)\b/,
      )
    }
    expect(norm(sqlDeLlamada(1).text)).toContain('FROM dim_actividad_hechos a LEFT JOIN dim_puestos pu')
  })

  it('404 con un id que no es un CUIL (ej. uuid legacy) sin consultar la base', async () => {
    await expect(getPersonaByIdService('b8a1c9a0-1111-2222-3333-444455556666')).rejects.toMatchObject({
      statusCode: 404,
    })
    expect($queryRaw).not.toHaveBeenCalled()
  })

  it('404 si el CUIL no existe en dim_personas', async () => {
    $queryRaw.mockResolvedValueOnce([])
    await expect(getPersonaByIdService('20000000000')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Persona no encontrada',
    })
  })
})

// -----------------------------------------------------------------------------
// sial-roles
// -----------------------------------------------------------------------------
describe('getPersonaSialRolesService', () => {
  it('devuelve cada id_sial_rol (vigentes primero), incluida la fila sin código de cargo', async () => {
    const filas = [
      { idSialRol: '001634656-2', cargoId: 'CPH-P-1', codigoCargo: 'CPH-P-1' },
      { idSialRol: '001634656-1', cargoId: null, codigoCargo: null },
    ]
    $queryRaw.mockResolvedValueOnce([{ cuil: CUIL }]).mockResolvedValueOnce(filas)
    const r = await getPersonaSialRolesService(CUIL)
    expect(r).toEqual(filas)
    expect(r[1].codigoCargo).toBeNull()
    const sql = norm(sqlDeLlamada(1).text)
    expect(sql).toContain('FROM dim_actividad_hechos a LEFT JOIN dim_puestos pu')
    expect(sql).toContain('LEFT JOIN dim_cargos c ON c.codigo_cargo = a.codigo_cargo')
    expect(sql).toContain('a.cuil = $1')
    expect(sql).toContain('ORDER BY (a.fecha_hasta IS NULL) DESC')
    expect(sql).not.toMatch(/\b(FROM|JOIN) (ocupaciones|cargos|hospitales|personas)\b/)
  })

  it('404 con id inválido o persona inexistente', async () => {
    await expect(getPersonaSialRolesService('uuid-legacy')).rejects.toMatchObject({ statusCode: 404 })
    $queryRaw.mockResolvedValueOnce([])
    await expect(getPersonaSialRolesService('20000000000')).rejects.toMatchObject({ statusCode: 404 })
  })
})

// -----------------------------------------------------------------------------
// bajas SIAL
// -----------------------------------------------------------------------------
describe('getPersonaBajasSialService', () => {
  it('lee las bajas de dim_puestos (puesto_hasta, motivo y doc de baja) de los roles de la persona', async () => {
    const baja = {
      cargo: '001624037-3',
      lit_puesto: 'psicologo de guardia',
      escalafon: 'Salud - Guardias',
      cargo_desde: new Date('2023-01-03'),
      cargo_hasta: new Date('2024-03-31'),
      mot_baja: 'cese de cargo',
      doc_resp_baja: 'RES/1077/MSGC/2024',
      desc_rep: 'hospital',
      car_codigo: '23',
      codigo_cargo: null,
    }
    $queryRaw.mockResolvedValueOnce([{ cuil: CUIL }]).mockResolvedValueOnce([baja])
    const r = await getPersonaBajasSialService(CUIL)
    expect(r).toEqual([baja])
    const sql = norm(sqlDeLlamada(1).text)
    expect(sql).toContain('FROM dim_puestos pu')
    expect(sql).toContain('pu.puesto_hasta IS NOT NULL')
    expect(sql).toContain('pu.motivo_baja AS mot_baja')
    expect(sql).toContain('pu.doc_resp_baja')
    expect(sql).toContain('a.cuil = $1 AND a.id_sial_rol = pu.id_sial_rol')
    expect(sql).not.toMatch(/baja_sial|FROM cargos/)
  })

  it('404 si el CUIL no existe', async () => {
    $queryRaw.mockResolvedValueOnce([])
    await expect(getPersonaBajasSialService('20000000000')).rejects.toMatchObject({ statusCode: 404 })
  })
})

// -----------------------------------------------------------------------------
// catálogos de los filtros
// -----------------------------------------------------------------------------
describe('getPersonasCatalogosService', () => {
  it('arma efectores, escalafones, códigos de registro y puestos con especialidades (ids dim)', async () => {
    $queryRaw
      .mockResolvedValueOnce([
        { sigla: 'HGAP', nombre: 'Hospital Penna' },
        { sigla: 'XYZ', nombre: null },
      ])
      .mockResolvedValueOnce([
        { codigo: '22', literal: 'Nueva Carrera Profesional Hospitalaria', escalafon: 'Nueva Carrera Profesional Hospitalaria' },
        { codigo: '37', literal: 'Nueva Carrera Profesional Hospitalaria', escalafon: 'Nueva Carrera Profesional Hospitalaria' },
        { codigo: '23', literal: 'Salud - Guardias', escalafon: 'Salud - Guardias' },
      ])
      .mockResolvedValueOnce([
        { id: 70, nombre: 'medico de planta', codigoRegistro: '37', escalafon: 'Nueva Carrera Profesional Hospitalaria' },
      ])
      .mockResolvedValueOnce([
        { id: 904, tipoCargoId: 70, nombre: 'pediatria' },
        { id: 905, tipoCargoId: 70, nombre: 'cardiologia' },
      ])
    const c = await getPersonasCatalogosService()
    expect(c.hospitales).toEqual([
      { id: 'HGAP', sigla: 'HGAP', nombre: 'Hospital Penna' },
      { id: 'XYZ', sigla: 'XYZ', nombre: 'XYZ' },
    ])
    expect(c.escalafones.map((e) => [e.id, e.codigo])).toEqual([
      ['Nueva Carrera Profesional Hospitalaria', '22'],
      ['Salud - Guardias', '23'],
    ])
    expect(c.codigosRegistro).toContainEqual({
      id: '37',
      codigo: '37',
      literal: 'Nueva Carrera Profesional Hospitalaria',
      escalafonId: 'Nueva Carrera Profesional Hospitalaria',
    })
    expect(c.puestos).toEqual([
      {
        id: '70',
        nombre: 'medico de planta',
        escalafonId: 'Nueva Carrera Profesional Hospitalaria',
        codigoRegistro: '37',
        especialidades: [
          { id: '904', nombre: 'pediatria' },
          { id: '905', nombre: 'cardiologia' },
        ],
      },
    ])
    const sqls = [0, 1, 2, 3].map((i) => norm(sqlDeLlamada(i).text))
    expect(sqls[0]).toContain('FROM dim_efectores')
    expect(sqls[1]).toContain('FROM dim_carreras dc')
    expect(sqls[2]).toContain('FROM dim_tipos_cargos t')
    expect(sqls[3]).toContain('FROM dim_especialidades')
  })
})
