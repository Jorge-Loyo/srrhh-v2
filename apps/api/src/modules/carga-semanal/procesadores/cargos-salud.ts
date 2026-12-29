import { createRequire } from 'node:module'
import { prefijoCodigoMsgc } from '../../../shared/acronimoMsgc.js'
import { prisma } from '../../../shared/prisma.js'
import { repararMojibake } from '../../../shared/repararMojibake.js'
import type { ResolucionesConfirmar } from '../carga-semanal.service.js'
import { normalizarTexto } from '@srrhh/utils'
import { clasificarGestionablesBulk } from './gestionables.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../../shared/dimCargoEstados.js'
import { esCargoNoConcursable } from '../../../dominio/jefaturaBase.js'
import { parseFecha } from './fecha.js'
import { normalizarCodRegistro } from './codRegistro.js'
import { avisarFueraDeCatalogo, cargarCatalogosCarga, carreraConocida, siglaConocida } from './catalogosCarga.js'
import { abrirActividadesFaltantes, crearIncidenciasFaltantes, planificarActividadesFaltantes, type PuestoEnPadron, type PuestoSinJustificar } from './actividades-faltantes.js'
import { codigosMapeoPorRol, normalizarRevistaParaCarga } from './mapeo-msgc.js'
import { detectarTransferenciasEnPadron } from '../../transferencias/transferencias.service.js'
import { normalizarSigla } from './siglaEfector.js'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx') as {
  read: (data: Buffer, opts: Record<string, unknown>) => {
    SheetNames: string[]
    Sheets: Record<string, unknown>
  }
  utils: {
    sheet_to_json: (ws: unknown, opts: Record<string, unknown>) => Record<string, unknown>[]
  }
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface FilaCargo {
  idSialRol: string
  cuil: string
  apellidoNombre: string
  fecNacim: Date | null
  sexo: string | null
  tipDoc: string | null
  numDoc: string | null
  codRep: string | null
  descRep: string | null
  sigla: string | null
  escalafon: string | null
  sitRev: string | null
  jcat: string | null
  docRespald: string | null
  codReg: string | null
  litCodReg: string | null
  puesto: string | null
  litPuesto: string | null
  especialidad: string | null
  cargoDesde: Date | null
  cargoHasta: Date | null
  docRespAlta: string | null
  docRespBaja: string | null
  bloqDesde: Date | null
  blMotivo: string | null
  escritorio: string | null
  pouDesde: Date | null
  dia: string | null
  docResp: string | null
  telefono: string | null
  mailPersonal: string | null
  mailLaboral: string | null
  domicilio: string | null
  localidad: string | null
  provincia: string | null
  saludPrimerCargo: Date | null
  srDocRespald: string | null
}

export interface ResumenCargosSalud {
  totalFilas: number
  dimPuestos: { nuevos: number; modificados: number; eliminados: number; sinActividadPrevia: number }
  dimPersonas: { nuevas: number; modificadas: number }
  dimActividadHechos: { aAbrir: number; aCerrar: number }
  gestionables: { puestosNuevos: number }
  advertencias: AdvertenciaFila[]
}

export interface AdvertenciaFila {
  idSialRol: string
  cuil: string
  motivos: string[]
}

// ─── Parser ────────────────────────────────���──────────────────────────────────

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null
  // El padrón trae algunos textos (domicilio, localidad) con los acentos mal codificados ("AutÃ³noma").
  const s = repararMojibake(String(v).trim())
  return s === '' ? null : s
}

function norm(v: unknown): string | null {
  return normalizarTexto(str(v))
}

function normalizarCuil(v: unknown): string {
  return String(v ?? '').replace(/-/g, '').trim()
}

function normalizarEmail(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim().toLowerCase().replace(/\s+/g, '')
  return s === '' ? null : s
}

function parsearFila(row: Record<string, unknown>): FilaCargo {
  return {
    idSialRol:        String(row['CARGO'] ?? '').trim(),
    cuil:             normalizarCuil(row['CUIL']),
    apellidoNombre:   str(row['AYN']) ?? '',
    fecNacim:         parseFecha(row['FEC_NACIM']),
    sexo:             str(row['SEXO']),
    tipDoc:           str(row['TIP_DOC']),
    numDoc:           str(row['NUM_DOC']),
    codRep:           str(row['COD_REP']),
    descRep:          str(row['DESC_REP']),
    sigla:            normalizarSigla(row['SIGLA']),
    escalafon:        norm(row['ESCALAFON']),
    sitRev:           normalizarRevistaParaCarga(row['SIT_REV']),
    jcat:             str(row['JCAT']),
    docRespald:       str(row['DOC_RESPALD']),
    codReg:           normalizarCodRegistro(row['COD_REG']),
    litCodReg:        str(row['LIT_COD_REG']),
    puesto:           str(row['PUESTO']),
    litPuesto:        norm(row['LIT_PUESTO']),
    especialidad:     norm(row['LIT_ESP_CARGO']),
    cargoDesde:       parseFecha(row['CARGO_DESDE']),
    cargoHasta:       parseFecha(row['CARGO_HASTA']),
    docRespAlta:      str(row['DOC_RESP_ALTA']),
    docRespBaja:      str(row['DOC_RESP_BAJA']),
    bloqDesde:        parseFecha(row['BLOQ_DESDE']),
    blMotivo:         str(row['BL_MOTIVO']),
    escritorio:       str(row['ESCRITORIO']),
    pouDesde:         parseFecha(row['POU_DESDE']),
    dia:              str(row['DIA']),
    docResp:          str(row['DOC_RESP']),
    telefono:         str(row['TELEFONO']),
    mailPersonal:     normalizarEmail(row['MAIL_PERSONAL']),
    mailLaboral:      normalizarEmail(row['MAIL_LABORAL']),
    domicilio:        str(row['DOMICILIO']),
    localidad:        str(row['LOCALIDAD']),
    provincia:        str(row['PROVINCIA']),
    saludPrimerCargo: parseFecha(row['SALUD_1ER_CARGO']),
    srDocRespald:     str(row['SR_DOC_RESPALD']),
  }
}

// ─── Validaciones y advertencias ──────────────────────────────────────────────

function advertenciasFila(f: FilaCargo): string[] {
  const motivos: string[] = []

  // CUIL con formato inválido
  if (f.cuil) {
    const digits = f.cuil.replace(/\D/g, '')
    if (digits.length < 10 || digits.length > 11) {
      motivos.push(`CUIL con formato inválido: "${f.cuil}"`)
    } else if (f.numDoc) {
      // CUIL vs DNI: los dígitos 2-9 del CUIL deben coincidir con el DNI
      const cuilDni = digits.slice(2, 10).replace(/^0+/, '')
      const dni = f.numDoc.replace(/\D/g, '').replace(/^0+/, '')
      if (dni && cuilDni !== dni) {
        motivos.push(`DNI (${f.numDoc}) no coincide con CUIL (${f.cuil})`)
      }
    }
  }

  // Fechas invertidas cargo_desde > cargo_hasta
  if (f.cargoDesde && f.cargoHasta) {
    const hasta = f.cargoHasta.getFullYear()
    if (hasta < 4000 && f.cargoHasta < f.cargoDesde) {
      motivos.push(`CARGO_HASTA (${f.cargoHasta.toISOString().slice(0, 10)}) anterior a CARGO_DESDE`)
    }
  }

  return motivos
}

// ─── Helpers de diff ──────────────────────────────────────────────────────────

type DiffInput = {
  sesionId: string
  archivoCargaId?: string
  tablaAfectada: string
  tipoDiff: 'nuevo' | 'modificado' | 'eliminado'
  clave: string
  campo?: string
  valorAnterior?: string | null
  valorNuevo?: string | null
}

function diffCampo(
  acum: DiffInput[],
  sesionId: string,
  tabla: string,
  clave: string,
  campo: string,
  anterior: string | null | undefined,
  nuevo: string | null | undefined,
  archivoCargaId?: string,
) {
  const a = anterior ?? null
  const n = nuevo ?? null
  if (a !== n) {
    acum.push({ sesionId, archivoCargaId, tablaAfectada: tabla, tipoDiff: 'modificado', clave, campo, valorAnterior: a, valorNuevo: n })
  }
}

// ─── FASE 1: parsear + calcular diff (sin escribir datos de negocio) ──────────

const LOTE = 500

export async function parsearYDiffearCargosSalud(
  sesionId: string,
  buffer: Buffer,
  archivoId?: string,
): Promise<ResumenCargosSalud> {
  // 1. Parsear Excel
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  if (!wb.SheetNames.length) throw new Error('El archivo no tiene hojas')
  const ws = wb.Sheets[wb.SheetNames[0]!]
  const rawRows = XLSX.utils.sheet_to_json(ws, { defval: null }) as Record<string, unknown>[]
  if (!rawRows.length) throw new Error('El archivo no tiene filas de datos')

  const filas = rawRows.map(parsearFila).filter((f) => f.idSialRol.length > 0)

  // 2. Cargar estado actual en memoria
  const [puestosActuales, personasActuales] = await Promise.all([
    prisma.dimPuestos.findMany({
      where: { padronExist: { not: null } },
      select: {
        idSialRol: true, literalPuesto: true, especialidad: true,
        codigoRegistro: true, codRep: true, hospitalSigla: true, situacionRevista: true,
      },
    }),
    prisma.dimPersonas.findMany({
      select: {
        cuil: true, apellidoNombre: true, sexo: true, mailLaboral: true, telefono: true,
      },
    }),
  ])

  const mapaActualPuestos = new Map(puestosActuales.map((p) => [p.idSialRol, p]))
  const mapaActualPersonas = new Map(personasActuales.map((p) => [p.cuil, p]))

  // 3. Calcular diffs
  const diffs: DiffInput[] = []
  const idsEnArchivo = new Set<string>()
  const cuilsVistos = new Set<string>()
  const advertencias: AdvertenciaFila[] = []
  const archivoCargaId = archivoId

  for (const f of filas) {
    idsEnArchivo.add(f.idSialRol)

    // Advertencias
    const motivos = advertenciasFila(f)
    if (motivos.length > 0) advertencias.push({ idSialRol: f.idSialRol, cuil: f.cuil, motivos })

    // dim_puestos
    const actual = mapaActualPuestos.get(f.idSialRol)
    if (!actual) {
      diffs.push({ sesionId, archivoCargaId, tablaAfectada: 'dim_puestos', tipoDiff: 'nuevo', clave: f.idSialRol })
    } else {
      diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'literal_puesto',    norm(actual.literalPuesto),    f.litPuesto, archivoCargaId)
      if (f.especialidad !== null)
        diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'especialidad',    norm(actual.especialidad),     f.especialidad, archivoCargaId)
      diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'codigo_registro',   str(actual.codigoRegistro),    f.codReg, archivoCargaId)
      diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'cod_rep',           str(actual.codRep),            f.codRep, archivoCargaId)
      diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'situacion_revista', normalizarRevistaParaCarga(actual.situacionRevista), f.sitRev, archivoCargaId)
      diffCampo(diffs, sesionId, 'dim_puestos', f.idSialRol, 'efector',           str(actual.hospitalSigla),     f.sigla, archivoCargaId)
    }

    // dim_personas (primera aparición por CUIL)
    if (f.cuil && !cuilsVistos.has(f.cuil)) {
      cuilsVistos.add(f.cuil)
      const actualP = mapaActualPersonas.get(f.cuil)
      if (!actualP) {
        diffs.push({ sesionId, archivoCargaId, tablaAfectada: 'dim_personas', tipoDiff: 'nuevo', clave: f.cuil })
      } else {
        diffCampo(diffs, sesionId, 'dim_personas', f.cuil, 'apellido_nombre', actualP.apellidoNombre, f.apellidoNombre, archivoCargaId)
        diffCampo(diffs, sesionId, 'dim_personas', f.cuil, 'mail_laboral',    actualP.mailLaboral,    f.mailLaboral, archivoCargaId)
        diffCampo(diffs, sesionId, 'dim_personas', f.cuil, 'telefono',        actualP.telefono,       f.telefono, archivoCargaId)
      }
    }
  }

  // Puestos eliminados (estaban en BD, ya no están en el archivo)
  for (const id of mapaActualPuestos.keys()) {
    if (!idsEnArchivo.has(id)) {
      diffs.push({ sesionId, archivoCargaId, tablaAfectada: 'dim_puestos', tipoDiff: 'eliminado', clave: id })
    }
  }

  // dim_actividad_hechos — actividades a abrir (puestos nuevos) y cerrar (puestos eliminados)
  const idsNuevosPuestos = diffs
    .filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'nuevo')
    .map((d) => d.clave)
  const idsEliminadosPuestos = diffs
    .filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'eliminado')
    .map((d) => d.clave)

  // Clasificar gestionables una sola vez para el resumen del preview
  const mapaFilasPreview = new Map(filas.map((f) => [f.idSialRol, f]))
  const clasificacionPreview = await clasificarGestionablesBulk(
    idsNuevosPuestos.map((id) => ({
      id,
      codigoRegistro: mapaFilasPreview.get(id)?.codReg ?? null,
      literalPuesto:  mapaFilasPreview.get(id)?.litPuesto ?? null,
    }))
  )

  // Actividades abiertas existentes para los eliminados (para saber cuáles se van a cerrar)
  const actividadesAbiertas = idsEliminadosPuestos.length > 0
    ? await prisma.dimActividadHechos.findMany({
        where: { idSialRol: { in: idsEliminadosPuestos }, fechaHasta: null },
        select: { idSialRol: true, situacionRevista: true },
      })
    : []
  const mapaActividadesAbiertas = new Map(actividadesAbiertas.map((a) => [a.idSialRol, a]))
  const idsSinActividadPrevia = idsEliminadosPuestos.filter((id) => !mapaActividadesAbiertas.has(id))

  for (const id of idsNuevosPuestos) {
    diffs.push({
      sesionId, archivoCargaId, tablaAfectada: 'dim_actividad_hechos', tipoDiff: 'nuevo', clave: id,
      campo: 'fecha_desde', valorAnterior: null, valorNuevo: new Date().toISOString().slice(0, 10),
    })
  }
  for (const id of idsEliminadosPuestos) {
    if (mapaActividadesAbiertas.has(id)) {
      diffs.push({
        sesionId, archivoCargaId, tablaAfectada: 'dim_actividad_hechos', tipoDiff: 'eliminado', clave: id,
        campo: 'fecha_hasta', valorAnterior: null, valorNuevo: new Date().toISOString().slice(0, 10),
      })
    }
  }

  // 4. Persistir diffs y actualizar conteo de filas (en serie para no saturar Neon)
  for (let i = 0; i < diffs.length; i += LOTE) {
    await prisma.dimCargaDiff.createMany({ data: diffs.slice(i, i + LOTE) })
  }
  await prisma.dimCargaArchivo.updateMany({ where: { sesionId }, data: { filas: filas.length } })

  const resumen: ResumenCargosSalud = {
    totalFilas: filas.length,
    dimPuestos: {
      nuevos:             diffs.filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'nuevo').length,
      modificados:        diffs.filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'modificado').length,
      eliminados:         diffs.filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'eliminado').length,
      sinActividadPrevia: idsSinActividadPrevia.length,
    },
    dimPersonas: {
      nuevas:      diffs.filter((d) => d.tablaAfectada === 'dim_personas' && d.tipoDiff === 'nuevo').length,
      modificadas: diffs.filter((d) => d.tablaAfectada === 'dim_personas' && d.tipoDiff === 'modificado').length,
    },
    dimActividadHechos: {
      aAbrir:  diffs.filter((d) => d.tablaAfectada === 'dim_actividad_hechos' && d.tipoDiff === 'nuevo').length,
      aCerrar: diffs.filter((d) => d.tablaAfectada === 'dim_actividad_hechos' && d.tipoDiff === 'eliminado').length,
    },
    gestionables: {
      puestosNuevos: idsNuevosPuestos.filter((id) => clasificacionPreview.get(id) != null).length,
    },
    advertencias,
  }

  // 5. Marcar sesión como pendiente de confirmación — lo hace registrarResumenParcial en index.ts
  return resumen
}

/**
 * Código final por id_sial_rol (solo los que figuran en el mapeo). Si el código del mapeo
 * ya lo tiene otro cargo en dim_cargos, o ya lo tomó otro puesto del mismo lote, se usa el
 * id_sial_rol: createMany con skipDuplicates lo descartaría en silencio. Cargo y actividad
 * usan este mismo valor.
 */
export function resolverCodigosNuevos(ids: string[], codigoMapeo: Map<string, string>, yaEnCargos: Set<string>): Map<string, string> {
  const out = new Map<string, string>()
  const usados = new Set<string>(yaEnCargos)
  for (const id of ids) {
    const m = codigoMapeo.get(id)
    if (!m) continue
    if (usados.has(m)) {
      console.warn(`[cargos-salud] código de mapeo ${m} ya está en uso; el puesto ${id} usa su id_sial_rol`)
      out.set(id, id)
      usados.add(id)
    } else {
      out.set(id, m)
      usados.add(m)
    }
  }
  return out
}
/**
 * Completa en `codigoFinal` el código de los puestos que generan cargo automático y no figuran en el
 * mapeo: prefijo de su carrera (prefijoCodigoMsgc) + siguiente número libre en dim_cargos. Si la carrera
 * no tiene regla, queda el id_sial_rol (como hasta ahora), nunca el código de registro.
 */
export async function asignarCodigosCargoAutomatico(
  ids: string[],
  mapaFilas: Map<string, Pick<FilaCargo, 'codReg' | 'litPuesto'>>,
  codigoFinal: Map<string, string>,
  db: Pick<typeof prisma, '$queryRaw'> = prisma,
): Promise<void> {
  if (!ids.length) return
  const { Prisma } = await import('@prisma/client')
  const maximos = new Map<string, number>()
  for (const id of ids) {
    const f = mapaFilas.get(id)
    const prefijo = f?.codReg
      ? prefijoCodigoMsgc({
          cr: f.codReg,
          literalPuesto: f.litPuesto ?? '',
          plantaGuardia: /guardia/i.test(f.litPuesto ?? '') ? 'GUARDIA' : 'Planta',
          tieneLineaArbol: false,
        })
      : null
    if (!prefijo) { codigoFinal.set(id, id); continue }
    if (!maximos.has(prefijo)) {
      const r = await db.$queryRaw<{ max: number | null }[]>(Prisma.sql`
        SELECT MAX(CAST(SUBSTRING(codigo_cargo FROM '([0-9]{5})$') AS INTEGER)) AS max
        FROM dim_cargos WHERE codigo_cargo ~ ${'^' + prefijo.replace(/-/g, '\\-') + '-[0-9]{5}$'}`)
      maximos.set(prefijo, Number(r[0]?.max ?? 0))
    }
    const n = maximos.get(prefijo)! + 1
    maximos.set(prefijo, n)
    codigoFinal.set(id, `${prefijo}-${String(n).padStart(5, '0')}`)
  }
}
// ─── helpers SQL bulk ─────────────────────────────────────────────────────────

// Ejecuta un INSERT ... ON CONFLICT DO UPDATE en un solo round-trip
async function bulkUpsertPuestos(filas: FilaCargo[], fechaCorte: Date): Promise<void> {
  if (!filas.length) return
  const { Prisma } = await import('@prisma/client')
  // Deduplicar por id_sial_rol (última fila gana)
  const porId = new Map<string, FilaCargo>()
  for (const f of filas) porId.set(f.idSialRol, f)
  const unicas = [...porId.values()]
  for (let i = 0; i < unicas.length; i += LOTE) {
    const lote = unicas.slice(i, i + LOTE)
    const values = lote.map((f) => Prisma.sql`(
      ${f.idSialRol}, ${f.litPuesto}, ${f.especialidad}, ${f.codReg}, ${f.codRep},
      ${f.descRep}, ${f.jcat}, ${f.sitRev}, ${f.cargoDesde}, ${f.cargoHasta},
      ${f.docRespAlta}, ${f.docRespBaja}, ${f.srDocRespald}, ${f.bloqDesde}, ${f.blMotivo},
      ${f.escritorio}, ${f.pouDesde}, ${f.dia}, ${f.docResp}, ${fechaCorte},
      (SELECT sigla FROM dim_efectores WHERE sigla = ${f.sigla} LIMIT 1)
    )`)
    const q = Prisma.sql`
      INSERT INTO dim_puestos
        (id_sial_rol, literal_puesto, especialidad, codigo_registro, cod_rep,
         desc_rep, jcat, situacion_revista, puesto_desde, puesto_hasta,
         doc_respald_alta, doc_resp_baja, sr_doc_respald, bloq_desde, bl_motivo,
         escritorio, pou_desde, dia, doc_resp, padron_exist, efector)
      VALUES ${Prisma.join(values)}
      ON CONFLICT (id_sial_rol) DO UPDATE SET
        literal_puesto     = EXCLUDED.literal_puesto,
        especialidad       = COALESCE(EXCLUDED.especialidad, dim_puestos.especialidad),
        codigo_registro    = EXCLUDED.codigo_registro,
        cod_rep            = EXCLUDED.cod_rep,
        desc_rep           = EXCLUDED.desc_rep,
        jcat               = EXCLUDED.jcat,
        efector            = EXCLUDED.efector,
        situacion_revista  = EXCLUDED.situacion_revista,
        puesto_desde       = EXCLUDED.puesto_desde,
        -- Un período nuevo (otra fecha de alta) trae su propia fecha de fin, aunque venga vacía; en el mismo
        -- período, un "hasta" vacío no borra el que ya había.
        puesto_hasta       = CASE WHEN EXCLUDED.puesto_desde IS DISTINCT FROM dim_puestos.puesto_desde
                                  THEN EXCLUDED.puesto_hasta
                                  ELSE COALESCE(EXCLUDED.puesto_hasta, dim_puestos.puesto_hasta) END,
        doc_respald_alta   = EXCLUDED.doc_respald_alta,
        doc_resp_baja      = EXCLUDED.doc_resp_baja,
        sr_doc_respald     = EXCLUDED.sr_doc_respald,
        bloq_desde         = EXCLUDED.bloq_desde,
        bl_motivo          = EXCLUDED.bl_motivo,
        escritorio         = EXCLUDED.escritorio,
        pou_desde          = EXCLUDED.pou_desde,
        dia                = EXCLUDED.dia,
        doc_resp           = EXCLUDED.doc_resp,
        padron_exist       = EXCLUDED.padron_exist
    `
    const affected = await prisma.$executeRaw(q)
    if (i === 0) console.log(`[bulkUpsertPuestos] lote 0: ${lote.length} filas enviadas, ${affected} affected`)
  }
}

async function bulkUpsertPersonas(filas: FilaCargo[], fechaCorte: Date): Promise<void> {
  if (!filas.length) return
  const { Prisma } = await import('@prisma/client')
  // deduplicar por cuil
  const porCuil = new Map<string, FilaCargo>()
  for (const f of filas) { if (f.cuil) porCuil.set(f.cuil, f) }
  const unicas = [...porCuil.values()]
  for (let i = 0; i < unicas.length; i += LOTE) {
    const lote = unicas.slice(i, i + LOTE)
    const values = lote.map((f) => Prisma.sql`(
      ${f.cuil}, ${f.apellidoNombre}, ${f.fecNacim}, ${f.sexo},
      ${f.telefono}, ${f.mailPersonal}, ${f.mailLaboral},
      ${f.domicilio}, ${f.localidad}, ${f.provincia}, ${f.saludPrimerCargo}, ${true}
    )`)
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO dim_personas
        (cuil, apellido_nombre, fecha_nacimiento, sexo,
         telefono, mail_personal, mail_laboral,
         domicilio, localidad, provincia, salud_1er_cargo, activo)
      VALUES ${Prisma.join(values)}
      ON CONFLICT (cuil) DO UPDATE SET
        apellido_nombre    = EXCLUDED.apellido_nombre,
        fecha_nacimiento   = EXCLUDED.fecha_nacimiento,
        sexo               = EXCLUDED.sexo,
        telefono           = EXCLUDED.telefono,
        mail_personal      = EXCLUDED.mail_personal,
        mail_laboral       = EXCLUDED.mail_laboral,
        domicilio          = EXCLUDED.domicilio,
        localidad          = EXCLUDED.localidad,
        provincia          = EXCLUDED.provincia,
        salud_1er_cargo    = EXCLUDED.salud_1er_cargo,
        activo             = true
    `)
  }
}

// ─── FASE 2: aplicar cambios (escribe en BD, se llama al confirmar) ───────────

export async function aplicarCambiosCargosSalud(
  sesionId: string,
  buffer: Buffer,
  resoluciones: ResolucionesConfirmar,
): Promise<void> {
  console.log(`[cargos-salud] iniciando aplicar sesión ${sesionId}`)

  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]!]
  const rawRows = XLSX.utils.sheet_to_json(ws, { defval: null }) as Record<string, unknown>[]
  const filas = rawRows.map(parsearFila).filter((f) => f.idSialRol.length > 0)
  const catalogos = await cargarCatalogosCarga()
  avisarFueraDeCatalogo('cargos-salud', filas, catalogos)
  const fechaCorte = new Date()
  console.log(`[cargos-salud] ${filas.length} filas parseadas`)

  const diffs = await prisma.dimCargaDiff.findMany({
    where: { sesionId },
    select: { tipoDiff: true, clave: true, tablaAfectada: true },
  })
  console.log(`[cargos-salud] ${diffs.length} diffs cargados`)

  const nuevosPuestosSet = new Set(
    diffs.filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'nuevo').map((d) => d.clave)
  )
  const eliminadosPuestos = diffs
    .filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'eliminado')
    .map((d) => d.clave)
  const modResol = resoluciones.modificados ?? {}
  const delResol = resoluciones.eliminados ?? {}

  // Filtrar filas respetando resolución 'actual' (no pisar)
  const filasAplicar = filas.filter((f) => {
    const esMod = diffs.some((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'modificado' && d.clave === f.idSialRol)
    return !(esMod && modResol[f.idSialRol] === 'actual')
  })

  // dim_puestos — bulk upsert SQL (1 query por lote de 500)
  console.log(`[cargos-salud] upsert dim_puestos (${filasAplicar.length} filas)...`)
  await bulkUpsertPuestos(filasAplicar, fechaCorte)
  console.log(`[cargos-salud] dim_puestos OK`)

  // dim_personas — bulk upsert SQL (1 query por lote de 500)
  console.log(`[cargos-salud] upsert dim_personas...`)
  await bulkUpsertPersonas(filasAplicar, fechaCorte)
  console.log(`[cargos-salud] dim_personas OK`)

  const nuevosPuestos = [...nuevosPuestosSet]
  const idsAEliminar = eliminadosPuestos.filter((id) => delResol[id] !== 'mantener')
  const mapaFilas = new Map(filas.map((f) => [f.idSialRol, f]))

  // Cerrar actividad de puestos eliminados que ya tenían actividad abierta
  if (idsAEliminar.length > 0) {
    console.log(`[cargos-salud] cerrando actividad de ${idsAEliminar.length} puestos eliminados...`)
    const cerradas = await prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: idsAEliminar }, fechaHasta: null, codigoCargo: { not: null } },
      select: { codigoCargo: true },
    })
    const cuilsCerrados = [...new Set((await prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: idsAEliminar }, fechaHasta: null, cuil: { not: null } },
      select: { cuil: true },
    })).map((a) => a.cuil!))]
    await prisma.dimActividadHechos.updateMany({
      where: { idSialRol: { in: idsAEliminar }, fechaHasta: null },
      data: { fechaHasta: fechaCorte },
    })
    // La persona que se quedó sin ningún puesto abierto sale del padrón (Personas → «En el padrón: No»),
    // igual que con una baja (bajas-salud.ts). Antes quedaba activa cuando el puesto desaparecía sin baja.
    if (cuilsCerrados.length) {
      const siguen = new Set((await prisma.dimActividadHechos.findMany({
        where: { cuil: { in: cuilsCerrados }, fechaHasta: null }, select: { cuil: true },
      })).map((a) => a.cuil))
      const sinPuesto = cuilsCerrados.filter((c) => !siguen.has(c))
      for (let i = 0; i < sinPuesto.length; i += LOTE) {
        await prisma.dimPersonas.updateMany({ where: { cuil: { in: sinPuesto.slice(i, i + LOTE) } }, data: { activo: false } })
      }
    }
    // El cargo que deja un puesto que salió del padrón sin baja queda sin ocupante: Vacante (el estado no se toca;
    // el caso se ve en Incidencias → Desaparición sin baja). Un cargo base de una jefatura ocupada no cambia.
    const codigos = [...new Set(cerradas.map((c) => c.codigoCargo!))]
    if (codigos.length) {
      const ocupados = new Set((await prisma.dimActividadHechos.findMany({
        where: { codigoCargo: { in: codigos }, fechaHasta: null }, select: { codigoCargo: true },
      })).map((a) => a.codigoCargo))
      const { basesConJefaturaOcupada } = await import('../../../dominio/jefaturaBase.js')
      const protegidas = await basesConJefaturaOcupada(prisma, codigos)
      const libres = codigos.filter((c) => !ocupados.has(c) && !protegidas.has(c))
      if (libres.length) await prisma.dimCargos.updateMany({ where: { codigoCargo: { in: libres }, subEstado: DIM_CARGO_SUB_ESTADO.OCUPADO }, data: { subEstado: DIM_CARGO_SUB_ESTADO.VACANTE } })
    }
  }

  // Un puesto eliminado sin actividad previa no genera actividad: abrirla y cerrarla el mismo día
  // no aporta historial y, si el puesto vuelve al padrón, lo dejaba sin actividad abierta.
  // M2/M3: el código del mapeo MSGC manda cuando el id_sial_rol figura en él.
  const codigoMapeo = await codigosMapeoPorRol(nuevosPuestos)
  // Códigos del mapeo ya ocupados en dim_cargos: se resuelven antes de armar actividades y cargos.
  const codigosMapeoUsados = [...new Set(codigoMapeo.values())]
  const yaEnCargos = new Set<string>()
  for (let i = 0; i < codigosMapeoUsados.length; i += LOTE) {
    const r = await prisma.dimCargos.findMany({
      where: { codigoCargo: { in: codigosMapeoUsados.slice(i, i + LOTE) } },
      select: { codigoCargo: true },
    })
    for (const c of r) yaEnCargos.add(c.codigoCargo)
  }
  const codigoFinal = resolverCodigosNuevos(nuevosPuestos, codigoMapeo, yaEnCargos)
  // Gestionables → incidencia (la actividad queda sin código hasta que se gestione el cargo).
  // No gestionables o no concursables → cargo automático: su código sale del mapeo o, si no figura,
  // del formato de su carrera, y la actividad lleva EXACTAMENTE el mismo código que el cargo.
  // Nunca se usa el código de registro (carrera) como código de cargo.
  const clasificacion = nuevosPuestos.length > 0
    ? await clasificarGestionablesBulk(
        nuevosPuestos.map((id) => ({ id, codigoRegistro: mapaFilas.get(id)?.codReg ?? null, literalPuesto: mapaFilas.get(id)?.litPuesto ?? null })),
      )
    : new Map<string, Awaited<ReturnType<typeof clasificarGestionablesBulk>> extends Map<string, infer V> ? V : never>()
  const generaCargoAutomatico = (id: string) => {
    const f = mapaFilas.get(id)
    if (!f || !f.sigla) return false
    return !(esCargoNoConcursable(codigoFinal.get(id)) ? null : clasificacion.get(id))
  }
  await asignarCodigosCargoAutomatico(
    nuevosPuestos.filter((id) => generaCargoAutomatico(id) && !codigoFinal.has(id)),
    mapaFilas,
    codigoFinal,
  )
  // Abrir actividad para puestos nuevos
  if (nuevosPuestos.length > 0) {
    // Excluir los que ya tienen fila abierta (evita duplicados por datos sucios)
    const yaAbiertos = await prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: nuevosPuestos }, fechaHasta: null },
      select: { idSialRol: true },
    })
    const yaAbiertosSet = new Set(yaAbiertos.map((r) => r.idSialRol))

    const nuevasActividades = nuevosPuestos
      .filter((id) => mapaFilas.has(id) && !yaAbiertosSet.has(id))
      .map((id) => {
        const f = mapaFilas.get(id)!
        return {
          idSialRol:        id,
          cuil:             f.cuil || null,
          situacionRevista: f.sitRev,
          codigoCargo:      codigoFinal.get(id) ?? (null as string | null),
          fechaDesde:       fechaCorte,
          fechaHasta:       null as Date | null,
        }
      })
    for (let i = 0; i < nuevasActividades.length; i += LOTE) {
      await prisma.dimActividadHechos.createMany({ data: nuevasActividades.slice(i, i + LOTE) })
    }
  }

  // Puestos que están en este padrón y siguen sin actividad abierta (reaparecidos o con actividad cerrada)
  // y están justificados (documento de respaldo o concurso abierto), se abre una con el código de su
  // última actividad, del mapeo MSGC o vacío. Solo sin actividad previa o con cerradas el mismo día.
  {
    const puestosPadron: PuestoEnPadron[] = filas.map((f) => ({
      idSialRol: f.idSialRol, cuil: f.cuil || null, situacionRevista: f.sitRev, codigoRegistro: f.codReg,
      literalPuesto: f.litPuesto, especialidad: f.especialidad, efector: siglaConocida(catalogos, f.sigla),
      vigente: !f.cargoHasta || f.cargoHasta >= fechaCorte,
    }))
    const sinJustificar: PuestoSinJustificar[] = []
    const plan = await planificarActividadesFaltantes(puestosPadron, prisma, sinJustificar)
    if (sinJustificar.length > 0) {
      // Observación: no se abre actividad sin documento de respaldo ni concurso abierto.
      console.warn(`[cargos-salud] ${sinJustificar.length} puestos sin actividad abierta y sin documento ni concurso abierto; no se abre actividad: ${sinJustificar.slice(0, 50).map((x) => x.idSialRol).join(', ')}${sinJustificar.length > 50 ? ' …' : ''}`)
    }
    if (plan.length > 0) {
      const abiertas = await abrirActividadesFaltantes(plan, fechaCorte)
      const incidencias = await crearIncidenciasFaltantes(plan, new Map(puestosPadron.map((p) => [p.idSialRol, p])), sesionId)
      console.log(`[cargos-salud] actividades abiertas para puestos sin actividad: ${abiertas} (incidencias ${incidencias})`)
    }
  }
  // 8.1 — Puestos nuevos: gestionables → dim_incidencias, no gestionables → dim_cargos
  if (nuevosPuestos.length > 0) {

    const incidenciasNuevas: { tipo: 'puesto_nuevo_gestionable'; sesionId: string; idSialRol: string; codigoRegistro: string; efector: string; literalPuesto: string; especialidad: string | null; cuil: string | null }[] = []
    const cargosNuevos: { codigoCargo: string; codigoRegistro: string | null; efector: string | null; literalPuestoLegacy: string | null; especialidadLegacy: string | null; estado: string; subEstado: string }[] = []

    for (const id of nuevosPuestos) {
      const f = mapaFilas.get(id)
      if (!f || !f.sigla) continue
      // Jefaturas ENF-J/TEC-J/SGAII-J/EG-J y EG se designan: no generan incidencia de concurso (van a dim_cargos).
      // Sin efector en dim_efectores no puede haber incidencia (FK): queda como cargo sin efector.
      const tipoConcurso = esCargoNoConcursable(codigoFinal.get(id)) || !siglaConocida(catalogos, f.sigla) ? null : clasificacion.get(id)

      if (tipoConcurso) {
        incidenciasNuevas.push({
          tipo:           'puesto_nuevo_gestionable',
          sesionId,
          idSialRol:      id,
          codigoRegistro: f.codReg ?? '',
          efector:        f.sigla,
          literalPuesto:  f.litPuesto ?? '',
          especialidad:   f.especialidad,
          cuil:           f.cuil || null,
        })
      } else {
        cargosNuevos.push({
          codigoCargo:         codigoFinal.get(id) ?? id, // asignarCodigosCargoAutomatico ya lo completó
          codigoRegistro:      carreraConocida(catalogos, f.codReg),
          efector:             siglaConocida(catalogos, f.sigla),
          literalPuestoLegacy: f.litPuesto,
          especialidadLegacy:  f.especialidad,
          estado:              DIM_CARGO_ESTADO.VIGENTE,
          subEstado:           f.cuil ? DIM_CARGO_SUB_ESTADO.OCUPADO : DIM_CARGO_SUB_ESTADO.VACANTE,
        })
      }
    }

    for (let i = 0; i < incidenciasNuevas.length; i += LOTE) {
      await prisma.dimIncidencia.createMany({ data: incidenciasNuevas.slice(i, i + LOTE), skipDuplicates: true })
    }
    for (let i = 0; i < cargosNuevos.length; i += LOTE) {
      await prisma.dimCargos.createMany({ data: cargosNuevos.slice(i, i + LOTE), skipDuplicates: true })
    }
    console.log(`[cargos-salud] gestionables OK`)
  }
  // El designado de un concurso que ya aparece en el padrón pasa a ocupar el cargo del concurso.
  {
    const { planificarDesignadosOcupanCargo, aplicarDesignadosOcupanCargo } = await import('./designadoOcupaCargo.js')
    const asignados = await aplicarDesignadosOcupanCargo(await planificarDesignadosOcupanCargo())
    console.log(`[cargos-salud] designados que pasan a ocupar el cargo del concurso: ${asignados}`)
  }
  // El padrón es ley para el puesto: el cargo de cada actividad abierta toma el puesto que trae el padrón.
  {
    const { planificarPuestosDelPadron, aplicarPuestosDelPadron } = await import('./puestoPadron.js')
    const cambiados = await aplicarPuestosDelPadron(await planificarPuestosDelPadron())
    console.log(`[cargos-salud] cargos que toman el puesto del padrón: ${cambiados}`)
  }
  // Modalidad de los cargos CPH según su código (CPH-G y CPH-J-POU son POU; el resto, POF).
  {
    const { MODALIDAD_CPH_SQL } = await import('../../../shared/modalidadCph.js')
    const { Prisma } = await import('@prisma/client')
    const n = await prisma.$executeRaw(Prisma.sql`
      UPDATE dim_cargos SET modalidad = ${MODALIDAD_CPH_SQL}
      WHERE codigo_cargo LIKE 'CPH-%' AND modalidad IS DISTINCT FROM ${MODALIDAD_CPH_SQL}`)
    console.log(`[cargos-salud] modalidad CPH alineada al código: ${n}`)
  }
  // Jefaturas ENF-J / TEC-J / SGAII-J: se asignan por repartición (JCAT del puesto) y liberan su base al quedar vacantes.
  {
    const { alinearJefaturas } = await import('./jefaturas.js')
    const j = await alinearJefaturas(sesionId)
    console.log(`[cargos-salud] jefaturas: ${j.tomas} tomadas, ${j.jefaturasCreadas} jefaturas y ${j.basesCreadas} bases creadas, ${j.dejas} dejadas, ${j.liberadas} liberadas`)
  }
  // Especialidades vacías: se completan con lo que ya dicen el padrón, el concurso, el histórico o la ficha (ver completarEspecialidades.ts).
  {
    const { completarEspecialidadesVacias } = await import('../../../shared/completarEspecialidades.js')
    const r = await completarEspecialidadesVacias()
    console.log(`[cargos-salud] especialidades vacías completadas: ${r.reduce((n, x) => n + (Number(x.cargos) || 0), 0)}`)
  }
  // Cargos POU (CPH-G): vínculo con su fila de la norma POU (efector + perfil + especialidad).
  {
    const { vincularCargosPou } = await import('../../pou/vincularCargosPou.js')
    console.log(`[cargos-salud] cargos POU revinculados a la norma: ${await vincularCargosPou()}`)
  }
  // El padrón es ley: situación de revista de las actividades abiertas. Un reemplazo (R-/TTR) existe solo si alguien
  // lo ocupa o si tiene concurso de retención (Jorge, 15/12/2026): la carga ya no los crea y borra los vacantes sueltos.
  {
    const { alinearRevistaConPadron, limpiarReemplazosVacantes } = await import('./revista-padron.js')
    const revista = filasAplicar.map((f) => ({ idSialRol: f.idSialRol, sitRev: f.sitRev }))
    const cambiadas = await alinearRevistaConPadron(revista)
    const borrados = await limpiarReemplazosVacantes()
    console.log(`[cargos-salud] revista alineada al padrón: ${cambiadas}; reemplazos vacantes sin concurso borrados: ${borrados}`)
  }
  // Actividades abiertas sin cargo de carreras no gestionadas: cargo automático.
  {
    const { proponerCargosAutomaticosSinCodigo, aplicarCargosAutomaticosSinCodigo } = await import("./cargoAutomaticoSinCodigo.js")
    const vinculadas = await aplicarCargosAutomaticosSinCodigo(await proponerCargosAutomaticosSinCodigo())
    console.log(`[cargos-salud] cargos automáticos para actividades sin cargo (carreras no gestionadas): ${vinculadas}`)
  }

  // Snapshot
  console.log(`[cargos-salud] snapshot...`)
  const snapshotData = filas.map((f) => ({
    sesionId, fechaCorte, origen: 'cargos_salud', idSialRol: f.idSialRol, cuil: f.cuil || null,
    apellidoNombre: f.apellidoNombre || null, codigoRegistro: f.codReg,
    litCodReg: f.litCodReg, codRep: f.codRep, descRep: f.descRep,
    literalPuesto: f.litPuesto, especialidad: f.especialidad,
    situacionRevista: f.sitRev, jcat: f.jcat, cargoDesde: f.cargoDesde, cargoHasta: f.cargoHasta,
  }))
  for (let i = 0; i < snapshotData.length; i += LOTE) {
    await prisma.dimCargaPadronSnapshot.createMany({ data: snapshotData.slice(i, i + LOTE) })
  }
  console.log(`[cargos-salud] snapshot OK`)
  // G-J1: transferencias declaradas cuyo CUIL ya figura en el padrón (sigla destino).
  // Un fallo acá no debe tumbar la carga semanal.
  try {
    const detectadas = await detectarTransferenciasEnPadron(sesionId)
    console.log(`[cargos-salud] transferencias detectadas en padrón: ${detectadas}`)
  } catch (err) {
    console.error('[cargos-salud] detección de transferencias falló (se ignora):', err)
  }

  // KPIs
  console.log(`[cargos-salud] KPIs...`)
  const kpisMap = new Map<string, { codigoRegistro: string | null; efector: string | null; activos: Set<string>; personas: Set<string> }>()
  for (const f of filas) {
    const key = `${f.codReg ?? 'NULL'}|${f.sigla ?? 'NULL'}`
    if (!kpisMap.has(key)) kpisMap.set(key, { codigoRegistro: f.codReg, efector: f.sigla, activos: new Set(), personas: new Set() })
    const entry = kpisMap.get(key)!
    entry.activos.add(f.idSialRol)
    if (f.cuil) entry.personas.add(f.cuil)
  }
  const anio = fechaCorte.getFullYear()
  const mes  = fechaCorte.getMonth() + 1
  for (const entry of kpisMap.values()) {
    await prisma.dimCargaKpisPeriodo.upsert({
      where: { fechaCorte_codigoRegistro_efector: { fechaCorte, codigoRegistro: entry.codigoRegistro ?? '', efector: entry.efector ?? '' } },
      create: {
        sesionId, fechaCorte, anio, mes, codigoRegistro: entry.codigoRegistro, efector: entry.efector,
        totalActivos: entry.activos.size, totalPersonas: entry.personas.size, totalVacantes: 0,
        totalNuevos: diffs.filter((d) => d.tablaAfectada === 'dim_puestos' && d.tipoDiff === 'nuevo').length,
        totalBajas: idsAEliminar.length,
      },
      update: { sesionId, totalActivos: entry.activos.size, totalPersonas: entry.personas.size },
    })
  }
  console.log(`[cargos-salud] KPIs OK`)

  // (aplicar no cambia estado — lo hace despacharConfirmar)
}
