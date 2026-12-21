// Excel "Dotación" con el formato de Doc/Referencias/12 - Diciembre Dotacion 01-12-26.xlsx (hoja Dotacion): las mismas 57
// columnas y en el mismo orden, una fila por id SIAL rol del padrón de la última importación de Cargos Salud.
//
// Escalafón, régimen, jefatura y la clasificación del puesto (código de puesto, agrupamiento, familia) no los guarda la
// importación: salen del catálogo de la propia referencia (catalogoDotacionReferencia.ts).
// Fuentes: el padrón de esa carga (dim_carga_padron_snapshot: persona, carrera, repartición, puesto, situación de revista,
// jefatura, fechas del cargo) completado con lo que el sistema guarda de cada rol (dim_puestos: escritorio, día, POU, documentos,
// bloqueo), de cada persona (dim_personas: nacimiento, sexo, contacto, antigüedad), del efector y de la carrera, y el código de
// cargo (dim_actividad_hechos). Lo que el sistema no guarda sale vacío: ver COLUMNAS_SIN_DATO.
// Normalización como en la referencia: mayúsculas sin tildes (se conserva la Ñ), CUIL sin guiones, fechas dd/mm/aaaa sin hora,
// teléfono solo dígitos sin 54 / 0 inicial. Las columnas de documentación quedan como vienen.
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { construirXlsxEnBloques, type FilaXlsx } from '../../shared/xlsxEnBloques.js'
import { CARRERA_REFERENCIA, JEFATURA_REFERENCIA, PUESTO_REFERENCIA } from './catalogoDotacionReferencia.js'

export const ENCABEZADOS_DOTACION = [
  'ID CARGO', 'ID_SIAL', 'CUIL', 'CUIL_Y_ROL', 'AYN', 'FECHA_NACIMIENTO', 'EDAD', 'SEXO', 'TIPO_DOC', 'NUMERO_DOC', 'CODIGO_REPA',
  'DESCRIPCION_REPA', 'SIGLAS', 'UNIVERSO_TOTALIZADOR', 'TIPO_DE_HOSPITAL_SIGLA', 'MONOVALENCIA', 'ESCALAFON', 'CODIGO_DE_REGISTRO',
  'LITERAL_CR', 'REGIMEN', 'SITUACION_DE_REVISTA', 'PUESTO', 'LITERAL_PUESTO', 'ESPECIALIDAD', 'CODIGO_JEFATURAS', 'JEFE_ESCALAFON',
  'CARGO_JEFATURA', 'DOCUMENTACION_JEFATURA', 'COMENTARIOS_JEFATURAS', 'ESCRITORIO', 'POU_DESDE', 'DIA', 'DOCUMENTACION_POU',
  'SR_DOC_RESPALD', 'SR_COMENTARIO', 'COMISION', 'REPA_COMISION', 'CR_COMENTARIO', 'COD_AGRUPAMIENTO', 'AGRUPAMIENTO', 'COD_SITUACION',
  'TELEFONO', 'MAIL_PERSONAL', 'MAIL_LABORAL', 'DOMICILIO', 'LOCALIDAD', 'PROVINCIA', 'FECHA_BLOQUEO', 'BLOQUEO_COMENTARIO',
  'BLOQ_MOTIVO', 'CARGO_DESDE', 'CARGO_HASTA', 'DOCUMENTACION_DEL_ROL', 'DOCUMENTACION_BAJA', 'ANTIGUEDAD', 'COD_FAMILIA', 'LIT_FAMILIA',
] as const

/** Columnas que el sistema no guarda (la importación de Cargos Salud no las trae): salen vacías. */
export const COLUMNAS_SIN_DATO = [
  'DOCUMENTACION_JEFATURA', 'COMENTARIOS_JEFATURAS', 'SR_COMENTARIO', 'COMISION', 'REPA_COMISION', 'CR_COMENTARIO', 'COD_SITUACION',
  'BLOQUEO_COMENTARIO',
]

const ANCHOS = [14, 13, 13, 15, 32, 12, 7, 6, 9, 11, 12, 40, 10, 18, 28, 14, 20, 10, 28, 9, 18, 9, 34, 32, 10, 12, 16, 22, 22, 10, 11, 12, 22,
  22, 18, 10, 12, 18, 10, 18, 10, 13, 30, 30, 40, 24, 10, 12, 18, 22, 12, 12, 22, 22, 12, 10, 18]

/** Mayúsculas sin tildes ni diéresis; la Ñ se conserva. */
export function normalizarTexto(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/\r|\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s) return null
  return s.replace(/ñ/g, '\u0001').replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\u0001/g, 'Ñ')
}
const texto = (v: string | null | undefined): string | null => {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/\r|\n/g, ' ').trim()
  return s || null
}
const numero = (v: string | null | undefined): number | null => {
  const s = (v ?? '').replace(/\D/g, '')
  return s ? Number(s) : null
}
/** "Apellido,Nombre" → "APELLIDO, NOMBRE". */
const ayn = (v: string | null | undefined): string | null => normalizarTexto((v ?? '').replace(/,\s*/g, ', '))
/** Solo dígitos, sin 54 ni 0 inicial. */
export function telefonoSoloDigitos(v: string | null | undefined): number | null {
  let d = (v ?? '').replace(/\D/g, '')
  if (d.startsWith('54') && d.length > 10) d = d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  return d ? Number(d) : null
}
/** El DNI va dentro del CUIL (2 dígitos de tipo, 8 de documento, 1 verificador). */
export function documentoDelCuil(cuil: string | null | undefined): string | null {
  const c = (cuil ?? '').replace(/\D/g, '')
  if (c.length !== 11) return null
  return c.slice(2, 10).replace(/^0+/, '') || null
}

interface FilaCruda {
  id_sial_rol: string; cuil: string | null; apellido_nombre: string | null; codigo_registro: string | null; lit_cod_reg: string | null
  cod_rep: string | null; desc_rep: string | null; literal_puesto: string | null; especialidad: string | null; situacion_revista: string | null
  jcat: string | null; cargo_desde: string | null; cargo_hasta: string | null
  codigo_cargo: string | null; esp_cargo: string | null
  siglas: string | null; escritorio: string | null; dia: string | null; pou_desde: string | null; doc_resp: string | null
  sr_doc_respald: string | null; doc_respald_alta: string | null; doc_resp_baja: string | null; bloq_desde: string | null; bl_motivo: string | null
  fecha_nacimiento: string | null; edad: number | null; sexo: string | null; telefono: string | null; mail_personal: string | null
  mail_laboral: string | null; domicilio: string | null; localidad: string | null; provincia: string | null; antiguedad: string | null
  universo: string | null; tipo_efector: string | null; monovalencia: string | null; escalafon: string | null
}

/** La carrera de la referencia: el código del padrón puede venir sin el cero inicial ("7" por "07"). */
function carreraReferencia(cr: string | null | undefined) {
  const k = (cr ?? '').trim()
  return CARRERA_REFERENCIA[k] ?? CARRERA_REFERENCIA[k.padStart(2, '0')] ?? null
}

export function filaDotacion(r: FilaCruda): FilaXlsx {
  const cuil = (r.cuil ?? '').replace(/\D/g, '')
  const carrera = carreraReferencia(r.codigo_registro)
  const literalPadron = normalizarTexto(r.literal_puesto)
  const puesto = literalPadron ? PUESTO_REFERENCIA[`${(r.codigo_registro ?? '').trim()}|${literalPadron}`] ?? null : null
  const jcat = texto(r.jcat) && texto(r.jcat) !== '0' ? texto(r.jcat) : null
  const jefatura = jcat ? JEFATURA_REFERENCIA[jcat] ?? null : null
  const conEspecialidad = CARRERAS_CON_ESPECIALIDAD.has((r.codigo_registro ?? '').trim().padStart(2, '0'))
  const rol = r.id_sial_rol
  const sufijoRol = rol.includes('-') ? rol.split('-')[1] : ''
  // La especialidad es la del padrón; si no la trae, la que ya tiene el cargo, salvo en las carreras que no la llevan.
  const esp = normalizarTexto(r.especialidad) ?? (conEspecialidad && r.esp_cargo && normalizarTexto(r.esp_cargo) !== 'SIN ESPECIALIDAD' ? normalizarTexto(r.esp_cargo) : null)
  const sinId = !r.codigo_cargo
  return [
    { valor: r.codigo_cargo, estilo: sinId ? 2 : 0 }, // ID CARGO (amarillo si el puesto todavía no tiene cargo)
    rol,
    cuil ? Number(cuil) : null,
    cuil ? `${cuil}-${sufijoRol}` : null,
    ayn(r.apellido_nombre),
    r.fecha_nacimiento,
    r.edad,
    normalizarTexto(r.sexo),
    cuil ? 'DNI' : null,
    documentoDelCuil(cuil),
    numero(r.cod_rep),
    normalizarTexto(r.desc_rep),
    normalizarTexto(r.siglas),
    normalizarTexto(r.universo) ?? (normalizarTexto(r.tipo_efector) === 'SAME' ? 'SAME' : null),
    normalizarTexto(r.tipo_efector),
    normalizarTexto(r.monovalencia),
    carrera?.[0] ?? normalizarTexto(r.escalafon),
    texto(r.codigo_registro),
    carrera?.[2] ?? normalizarTexto((r.lit_cod_reg ?? '').replace(/^\|/, '')),
    carrera?.[1] ?? null, // REGIMEN
    normalizarTexto(r.situacion_revista),
    puesto?.[1] ?? null, // PUESTO (código)
    puesto?.[0] ?? literalPadron,
    esp,
    jcat,
    jefatura?.[0] ?? null, jefatura?.[1] ?? null, null, null, // JEFE_ESCALAFON, CARGO_JEFATURA; DOCUMENTACION_JEFATURA y COMENTARIOS_JEFATURAS no se guardan
    texto(r.escritorio),
    r.pou_desde,
    normalizarTexto(r.dia),
    texto(r.doc_resp), // DOCUMENTACION_POU
    texto(r.sr_doc_respald),
    null, null, null, null, // SR_COMENTARIO, COMISION, REPA_COMISION, CR_COMENTARIO
    puesto?.[2] ?? null, puesto?.[3] ?? null, // COD_AGRUPAMIENTO, AGRUPAMIENTO
    null, // COD_SITUACION
    telefonoSoloDigitos(r.telefono),
    normalizarTexto(r.mail_personal),
    normalizarTexto(r.mail_laboral),
    normalizarTexto(r.domicilio),
    normalizarTexto(r.localidad),
    texto(r.provincia),
    r.bloq_desde,
    null, // BLOQUEO_COMENTARIO
    normalizarTexto(r.bl_motivo),
    r.cargo_desde,
    r.cargo_hasta ?? '01/01/4000',
    texto(r.doc_respald_alta),
    texto(r.doc_resp_baja),
    r.antiguedad,
    puesto?.[4] ?? null, puesto?.[5] ?? null, // COD_FAMILIA, LIT_FAMILIA
  ]
}

/** Carreras que llevan especialidad en la referencia (enfermería 87, gabinete, gerencial y plantas transitorias no la llevan). */
const CARRERAS_CON_ESPECIALIDAD = new Set(['07', '19', '22', '23', '24', '25', '37', '83', '85'])

const BLOQUE = 2000

/** Excel de la última importación de Cargos Salud con el formato de la referencia. */
export async function exportDotacionFormatoService(): Promise<{ buffer: Buffer; fechaCorte: string; filas: number }> {
  const sesion = await prisma.dimCargaSesion.findFirst({
    where: { estado: 'completado', snapshots: { some: { origen: 'cargos_salud' } } },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  if (!sesion) throw AppError.notFound('Todavía no hay una importación de cargos confirmada')
  const fechaRow = await prisma.dimCargaPadronSnapshot.findFirst({ where: { sesionId: sesion.id, origen: 'cargos_salud' }, select: { fechaCorte: true } })
  const fechaCorte = fechaRow ? fechaRow.fechaCorte.toISOString().slice(0, 10) : ''

  // Un rol puede venir repetido en el padrón: se queda con la fila vigente (sin fecha de fin) y, si no, la última.
  let ultRep = ''
  let ultRol = ''
  let terminado = false
  const { buffer, filas } = await construirXlsxEnBloques({
    nombreHoja: 'Dotacion',
    encabezados: [...ENCABEZADOS_DOTACION],
    anchos: ANCHOS,
    siguienteBloque: async () => {
      if (terminado) return []
      const rows = await prisma.$queryRaw<FilaCruda[]>(Prisma.sql`
        WITH base AS (
          SELECT DISTINCT ON (s.id_sial_rol) s.*
          FROM dim_carga_padron_snapshot s
          WHERE s.sesion_id = ${sesion.id}::uuid AND s.origen = 'cargos_salud'
          ORDER BY s.id_sial_rol, (s.cargo_hasta IS NULL) DESC, s.id DESC
        )
        SELECT b.id_sial_rol, b.cuil, b.apellido_nombre, b.codigo_registro, b.lit_cod_reg, b.cod_rep, b.desc_rep, b.literal_puesto,
               b.especialidad, b.situacion_revista, b.jcat,
               to_char(b.cargo_desde, 'DD/MM/YYYY') AS cargo_desde, to_char(b.cargo_hasta, 'DD/MM/YYYY') AS cargo_hasta,
               ac.codigo_cargo, esp.nombre AS esp_cargo,
               pu.efector AS siglas, pu.escritorio, pu.dia, to_char(pu.pou_desde, 'DD/MM/YYYY') AS pou_desde, pu.doc_resp, pu.sr_doc_respald,
               pu.doc_respald_alta, pu.doc_resp_baja, to_char(pu.bloq_desde, 'DD/MM/YYYY') AS bloq_desde, pu.bl_motivo,
               to_char(pe.fecha_nacimiento, 'DD/MM/YYYY') AS fecha_nacimiento,
               CASE WHEN pe.fecha_nacimiento IS NULL THEN NULL ELSE date_part('year', age(b.fecha_corte, pe.fecha_nacimiento))::int END AS edad,
               pe.sexo, pe.telefono, pe.mail_personal, pe.mail_laboral, pe.domicilio, pe.localidad, pe.provincia,
               to_char(pe.antiguedad_desde, 'DD/MM/YYYY') AS antiguedad,
               ef.universo_totalizador AS universo, ef.tipo AS tipo_efector, ef.monovalencia, ca.escalafon
        FROM base b
        LEFT JOIN dim_puestos pu ON pu.id_sial_rol = b.id_sial_rol
        LEFT JOIN dim_personas pe ON pe.cuil = b.cuil
        LEFT JOIN dim_efectores ef ON ef.sigla = pu.efector
        LEFT JOIN dim_carreras ca ON ca.codigo_registro = b.codigo_registro
        LEFT JOIN LATERAL (
          SELECT a.codigo_cargo FROM dim_actividad_hechos a WHERE a.id_sial_rol = b.id_sial_rol AND a.codigo_cargo IS NOT NULL
          ORDER BY (a.fecha_hasta IS NULL) DESC, a.fecha_desde DESC, a.id DESC LIMIT 1) ac ON true
        LEFT JOIN dim_cargos dc ON dc.codigo_cargo = ac.codigo_cargo
        LEFT JOIN dim_especialidades esp ON esp.id = dc.especialidad_id
        WHERE (coalesce(b.cod_rep, ''), b.id_sial_rol) > (${ultRep}, ${ultRol})
        ORDER BY coalesce(b.cod_rep, ''), b.id_sial_rol
        LIMIT ${BLOQUE}`)
      if (rows.length < BLOQUE) terminado = true
      const ult = rows[rows.length - 1]
      if (ult) { ultRep = ult.cod_rep ?? ''; ultRol = ult.id_sial_rol }
      return rows.map(filaDotacion)
    },
  })
  if (!filas) throw AppError.notFound('La última importación no tiene filas de cargos')
  return { buffer, fechaCorte, filas }
}
