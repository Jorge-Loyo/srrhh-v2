import { createRequire } from 'node:module'
import { prisma } from '../../../shared/prisma.js'
import type { ResolucionesConfirmar } from '../carga-semanal.service.js'
import { normalizarTexto } from '@srrhh/utils'
import { clasificarGestionablesBulk } from './gestionables.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../../shared/dimCargoEstados.js'
import { basesConJefaturaOcupada, esCargoNoConcursable } from '../../../dominio/jefaturaBase.js'
import { parseFecha } from './fecha.js'
import { normalizarCodRegistro } from './codRegistro.js'
import { avisarFueraDeCatalogo, cargarCatalogosCarga, siglaConocida } from './catalogosCarga.js'
import { DESDE_INCIDENCIAS_BAJA, bajaSinCubrir, cargosQuePasanAVacante, filtrarBajasNuevas } from './bajasNuevas.js'
import { normalizarRevistaParaCarga } from './mapeo-msgc.js'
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

interface FilaBaja {
  idSialRol: string
  cuil: string
  apellidoNombre: string
  fecNacim: Date | null
  sexo: string | null
  codRep: string | null
  descRep: string | null
  sigla: string | null
  codReg: string | null
  litCodReg: string | null
  puesto: string | null
  litPuesto: string | null
  sitRev: string | null
  cargoDesde: Date | null
  cargoHasta: Date | null
  docRespAlta: string | null
  docRespBaja: string | null
  motBaja: string | null
}

export interface ResumenBajasSalud {
  totalFilas: number
  dimPuestos: { nuevos: number; modificados: number }
  dimActividadHechos: { aCerrar: number }
  gestionables: { bajas: number }
}

// ─── Parser ───────────────────────────────────────────────────────────────────

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

function norm(v: unknown): string | null {
  return normalizarTexto(str(v))
}

function normalizarCuil(v: unknown): string {
  return String(v ?? '').replace(/-/g, '').trim()
}

function parsearFila(row: Record<string, unknown>): FilaBaja {
  return {
    idSialRol:      String(row['CARGO'] ?? '').trim(),
    cuil:           normalizarCuil(row['CUIL']),
    apellidoNombre: str(row['AYN']) ?? '',
    fecNacim:       parseFecha(row['FEC_NACIM']),
    sexo:           str(row['SEXO']),
    codRep:         str(row['COD_REP']),
    descRep:        str(row['DESC_REP']),
    sigla:          normalizarSigla(row['SIGLA']),
    codReg:         normalizarCodRegistro(row['COD_REG']),
    litCodReg:      str(row['LIT_COD_REG']),
    puesto:         str(row['PUESTO']),
    litPuesto:      norm(row['LIT_PUESTO']),
    sitRev:         normalizarRevistaParaCarga(row['SIT_REV']),
    cargoDesde:     parseFecha(row['CARGO_DESDE']),
    cargoHasta:     parseFecha(row['CARGO_HASTA']),
    docRespAlta:    str(row['DOC_RESP_ALTA']),
    docRespBaja:    str(row['DOC_RESP_BAJA']),
    motBaja:        norm(row['MOT_BAJA']),
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

const LOTE = 500

function parsearBuffer(buffer: Buffer): FilaBaja[] {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  if (!wb.SheetNames.length) throw new Error('El archivo no tiene hojas')
  const ws = wb.Sheets[wb.SheetNames[0]!]
  const rawRows = XLSX.utils.sheet_to_json(ws, { defval: null }) as Record<string, unknown>[]
  if (!rawRows.length) throw new Error('El archivo no tiene filas de datos')
  return rawRows.map(parsearFila).filter((f) => f.idSialRol.length > 0)
}

// ─── FASE 1: parsear + calcular diff ─────────────────────────────────────────

export async function parsearYDiffearBajasSalud(
  sesionId: string,
  buffer: Buffer,
  archivoId?: string,
): Promise<ResumenBajasSalud> {
  const filas = parsearBuffer(buffer)

  const idsArchivo = filas.map((f) => f.idSialRol)
  const puestosActuales = await prisma.dimPuestos.findMany({
    where: { idSialRol: { in: idsArchivo } },
    select: { idSialRol: true, puestoHasta: true, motivoBaja: true },
  })
  const mapaActual = new Map(puestosActuales.map((p) => [p.idSialRol, p]))

  const diffs: DiffInput[] = []
  const archivoCargaId = archivoId

  // dim_actividad_hechos — detectar cuáles tienen actividad abierta y se van a cerrar
  const idsConFechaHasta = filas.filter((f) => f.cargoHasta).map((f) => f.idSialRol)
  const actividadesAbiertas = idsConFechaHasta.length > 0
    ? await prisma.dimActividadHechos.findMany({
        where: { idSialRol: { in: idsConFechaHasta }, fechaHasta: null },
        select: { idSialRol: true },
      })
    : []
  const idsConActividadAbierta = new Set(actividadesAbiertas.map((a) => a.idSialRol))

  for (const f of filas) {
    const actual = mapaActual.get(f.idSialRol)
    if (!actual) {
      diffs.push({ sesionId, archivoCargaId, tablaAfectada: 'dim_puestos', tipoDiff: 'nuevo', clave: f.idSialRol })
    } else {
      const anteriorHasta = actual.puestoHasta?.toISOString().slice(0, 10) ?? null
      const nuevoHasta    = f.cargoHasta?.toISOString().slice(0, 10) ?? null
      if (anteriorHasta !== nuevoHasta) {
        diffs.push({
          sesionId, archivoCargaId, tablaAfectada: 'dim_puestos', tipoDiff: 'modificado',
          clave: f.idSialRol, campo: 'puesto_hasta',
          valorAnterior: anteriorHasta, valorNuevo: nuevoHasta,
        })
      }
      if ((norm(actual.motivoBaja) ?? null) !== (f.motBaja ?? null)) {
        diffs.push({
          sesionId, archivoCargaId, tablaAfectada: 'dim_puestos', tipoDiff: 'modificado',
          clave: f.idSialRol, campo: 'motivo_baja',
          valorAnterior: actual.motivoBaja, valorNuevo: f.motBaja,
        })
      }
    }
    if (f.cargoHasta && idsConActividadAbierta.has(f.idSialRol)) {
      diffs.push({
        sesionId, archivoCargaId, tablaAfectada: 'dim_actividad_hechos', tipoDiff: 'eliminado',
        clave: f.idSialRol, campo: 'fecha_hasta',
        valorAnterior: null, valorNuevo: f.cargoHasta.toISOString().slice(0, 10),
      })
    }
  }

  for (let i = 0; i < diffs.length; i += LOTE) {
    await prisma.dimCargaDiff.createMany({ data: diffs.slice(i, i + LOTE) })
  }
  await prisma.dimCargaArchivo.updateMany({ where: { sesionId }, data: { filas: filas.length } })

  const resumen: ResumenBajasSalud = {
    totalFilas: filas.length,
    dimPuestos: {
      nuevos:      diffs.filter((d) => d.tipoDiff === 'nuevo').length,
      modificados: new Set(diffs.filter((d) => d.tipoDiff === 'modificado').map((d) => d.clave)).size,
    },
    dimActividadHechos: { aCerrar: idsConActividadAbierta.size },
    gestionables: {
      bajas: (await clasificarGestionablesBulk(
        filas
          .filter((f) => f.cargoHasta)
          .map((f) => ({ id: f.idSialRol, codigoRegistro: f.codReg, literalPuesto: f.litPuesto }))
      ).then((m) => [...m.values()].filter((v) => v != null).length)),
    },
  }

  return resumen
}

// ─── FASE 2: aplicar cambios ──────────────────────────────────────────────────

export async function aplicarCambiosBajasSalud(
  sesionId: string,
  buffer: Buffer,
  _resoluciones: ResolucionesConfirmar,
): Promise<void> {
  const { Prisma } = await import('@prisma/client')
  const filas = parsearBuffer(buffer)
  const fechaCorte = new Date()
  console.log(`[bajas-salud] iniciando aplicar sesión ${sesionId}, ${filas.length} filas`)

  // dim_puestos — bulk upsert SQL (1 query por lote)
  console.log(`[bajas-salud] upsert dim_puestos...`)
  // Deduplicar por id_sial_rol
  const porId = new Map<string, FilaBaja>()
  for (const f of filas) porId.set(f.idSialRol, f)
  const filasUnicas = [...porId.values()]
  for (let i = 0; i < filasUnicas.length; i += LOTE) {
    const lote = filasUnicas.slice(i, i + LOTE)
    const values = lote.map((f) => Prisma.sql`(${f.idSialRol}, ${f.cargoHasta}, ${f.motBaja}, ${f.docRespBaja}, ${fechaCorte})`)
    await prisma.$executeRaw`
      INSERT INTO dim_puestos (id_sial_rol, puesto_hasta, motivo_baja, doc_resp_baja, bajas_exist)
      VALUES ${Prisma.join(values)}
      ON CONFLICT (id_sial_rol) DO UPDATE SET
        puesto_hasta = COALESCE(EXCLUDED.puesto_hasta, dim_puestos.puesto_hasta),
        motivo_baja  = EXCLUDED.motivo_baja,
        doc_resp_baja = EXCLUDED.doc_resp_baja,
        bajas_exist  = EXCLUDED.bajas_exist
    `
  }
  console.log(`[bajas-salud] dim_puestos OK`)

  // dim_personas — marcar inactivo solo si el CUIL no tiene actividad abierta en otros puestos
  const cuilsUnicos = [...new Set(filas.filter((f) => f.cuil).map((f) => f.cuil))]
  if (cuilsUnicos.length > 0) {
    // Un CUIL sigue activo si tiene al menos una actividad abierta (fechaHasta = null)
    // en un puesto que NO está en el archivo de bajas actual
    const idsEnBaja = new Set(filas.map((f) => f.idSialRol))
    const actividadesAbiertas = await prisma.dimActividadHechos.findMany({
      where: { cuil: { in: cuilsUnicos }, fechaHasta: null },
      select: { cuil: true, idSialRol: true },
    })
    const cuilsActivos = new Set(
      actividadesAbiertas
        .filter((a) => a.cuil && !idsEnBaja.has(a.idSialRol))
        .map((a) => a.cuil!)
    )
    const cuilsAInactivar = cuilsUnicos.filter((c) => !cuilsActivos.has(c))
    for (let i = 0; i < cuilsAInactivar.length; i += LOTE) {
      await prisma.dimPersonas.updateMany({
        where: { cuil: { in: cuilsAInactivar.slice(i, i + LOTE) } },
        data: { activo: false },
      })
    }
  }
  console.log(`[bajas-salud] dim_personas OK`)

  // dim_actividad_hechos — cerrar en bulk por fecha de baja de cada puesto
  // Usamos SQL para hacer un UPDATE con JOIN en un solo round-trip por lote
  console.log(`[bajas-salud] cerrando actividad_hechos...`)
  const catalogos = await cargarCatalogosCarga()
  avisarFueraDeCatalogo('bajas-salud', filas, catalogos)
  const filasConBaja = filas.filter((f) => f.cargoHasta)
  // Puestos cuya actividad abierta se cierra en esta carga (bajas nuevas). El archivo trae
  // todo el historial; solo estas bajas cambian el cargo o generan incidencia.
  const cerradasEnEstaCarga = new Set<string>()
  for (let i = 0; i < filasConBaja.length; i += LOTE) {
    const lote = filasConBaja.slice(i, i + LOTE)
    const values = lote.map((f) => Prisma.sql`(${f.idSialRol}::text, ${f.cargoHasta}::timestamptz)`)
    const cerradas = await prisma.$queryRaw<{ id_sial_rol: string }[]>`
      UPDATE dim_actividad_hechos AS dah
      SET fecha_hasta = v.fecha_hasta,
          -- Una actividad abierta por la carga (desde = fecha de corte) puede cerrarse con una baja anterior:
          -- el desde pasa al inicio del puesto en el padrón (o al día de la baja) para que nunca quede desde > hasta.
          fecha_desde = CASE WHEN dah.fecha_desde > v.fecha_hasta::date
            THEN COALESCE((SELECT LEAST(pu.puesto_desde, v.fecha_hasta::date) FROM dim_puestos pu WHERE pu.id_sial_rol = dah.id_sial_rol), v.fecha_hasta::date)
            ELSE dah.fecha_desde END
      FROM (VALUES ${Prisma.join(values)}) AS v(id_sial_rol, fecha_hasta)
      WHERE dah.id_sial_rol = v.id_sial_rol AND dah.fecha_hasta IS NULL
      RETURNING dah.id_sial_rol
    `
    for (const c of cerradas) cerradasEnEstaCarga.add(c.id_sial_rol)
  }
  // Las que cerró Cargos Salud en esta misma sesión (puestos bajados del padrón) también cuentan.
  for (const d of await prisma.dimCargaDiff.findMany({
    where: { sesionId, tablaAfectada: 'dim_actividad_hechos', tipoDiff: 'eliminado' },
    select: { clave: true },
  })) cerradasEnEstaCarga.add(d.clave)
  const filasBajaNueva = filtrarBajasNuevas(filasConBaja, cerradasEnEstaCarga)
  console.log(`[bajas-salud] bajas nuevas en esta carga: ${filasBajaNueva.length} de ${filasConBaja.length} filas con baja`)
  console.log(`[bajas-salud] actividad_hechos OK`)

  // dim_cargos: el estado solo cambia con las bajas de esta carga
  console.log(`[bajas-salud] gestionables...`)
  if (filasBajaNueva.length > 0) {
    const idsConBaja = filasBajaNueva.map((f) => f.idSialRol)

    // Resolver codigo_cargo via dim_actividad_hechos (el link id_sial_rol → dim_cargos)
    const actividades = await prisma.dimActividadHechos.findMany({
      where: { idSialRol: { in: idsConBaja }, codigoCargo: { not: null } },
      select: { idSialRol: true, codigoCargo: true },
    })
    const codigosCargo = [...new Set(actividades.map((a) => a.codigoCargo!))]
    if (codigosCargo.length > 0) {
      // Un cargo base vinculado a una jefatura CEETPS/SGAII con ocupante abierto no pasa a Vacante.
      const basesProtegidas = new Set<string>()
      for (let i = 0; i < codigosCargo.length; i += LOTE) {
        for (const c of await basesConJefaturaOcupada(prisma, codigosCargo.slice(i, i + LOTE))) basesProtegidas.add(c)
      }
      const conOcupanteAbierto = new Set<string>()
      const estados: { codigoCargo: string; estado: string | null; subEstado: string | null }[] = []
      for (let i = 0; i < codigosCargo.length; i += LOTE) {
        const lote = codigosCargo.slice(i, i + LOTE)
        for (const a of await prisma.dimActividadHechos.findMany({
          where: { codigoCargo: { in: lote }, fechaHasta: null },
          select: { codigoCargo: true },
        })) if (a.codigoCargo) conOcupanteAbierto.add(a.codigoCargo)
        estados.push(...await prisma.dimCargos.findMany({
          where: { codigoCargo: { in: lote } },
          select: { codigoCargo: true, estado: true, subEstado: true },
        }))
      }
      const codigosAVacante = cargosQuePasanAVacante(estados, conOcupanteAbierto, basesProtegidas)
      console.log(`[bajas-salud] cargos que pasan a En validación / Vacante: ${codigosAVacante.length}`)
      if (codigosAVacante.length > 0) await prisma.dimCargos.updateMany({
        where: { codigoCargo: { in: codigosAVacante } },
        data:  { estado: DIM_CARGO_ESTADO.EN_VALIDACION, subEstado: DIM_CARGO_SUB_ESTADO.VACANTE },
      })
    }

  }
  // Incidencias: toda baja desde 2024 cuyo cargo no se cubrió y no está No vigente
  // (el equipo de supervisión las depura). No se duplican: se saltean las que ya existen.
  const filasIncidencia = filasConBaja.filter((f) => f.cargoHasta && f.cargoHasta >= DESDE_INCIDENCIAS_BAJA)
  if (filasIncidencia.length > 0) {
    const actividades: { idSialRol: string; codigoCargo: string | null }[] = []
    for (let i = 0; i < filasIncidencia.length; i += LOTE) {
      actividades.push(...await prisma.dimActividadHechos.findMany({
        where: { idSialRol: { in: filasIncidencia.slice(i, i + LOTE).map((f) => f.idSialRol) }, codigoCargo: { not: null } },
        select: { idSialRol: true, codigoCargo: true },
        orderBy: { fechaDesde: 'asc' },
      }))
    }
    const codigosCargo = [...new Set(actividades.map((a) => a.codigoCargo!))]
    // Estado actual y ocupante abierto de esos cargos: un cargo cubierto o No vigente no lleva incidencia.
    const estadoPorCargo = new Map<string, string | null>()
    const cubiertos = new Set<string>()
    for (let i = 0; i < codigosCargo.length; i += LOTE) {
      const lote = codigosCargo.slice(i, i + LOTE)
      for (const c of await prisma.dimCargos.findMany({ where: { codigoCargo: { in: lote } }, select: { codigoCargo: true, estado: true } })) estadoPorCargo.set(c.codigoCargo, c.estado)
      for (const a of await prisma.dimActividadHechos.findMany({ where: { codigoCargo: { in: lote }, fechaHasta: null }, select: { codigoCargo: true } })) if (a.codigoCargo) cubiertos.add(a.codigoCargo)
    }
    const clasificacion = await clasificarGestionablesBulk(
      filasIncidencia.map((f) => ({ id: f.idSialRol, codigoRegistro: f.codReg, literalPuesto: f.litPuesto }))
    )

    // B-12: dim_incidencias no tiene restricción única por puesto/tipo, así que
    // `skipDuplicates` no evita nada. Se saltean a mano los puestos que ya tienen una
    // incidencia de baja (en cualquier estado) para que re-aprobar el mismo archivo
    // no las duplique.
    const gestionablesIds = filasIncidencia.filter((f) => f.sigla && clasificacion.get(f.idSialRol) != null).map((f) => f.idSialRol)
    const yaConIncidencia = new Set<string>()
    for (let i = 0; i < gestionablesIds.length; i += LOTE) {
      const existentes = await prisma.dimIncidencia.findMany({
        where: { tipo: 'baja_gestionable', idSialRol: { in: gestionablesIds.slice(i, i + LOTE) } },
        select: { idSialRol: true },
      })
      for (const e of existentes) if (e.idSialRol) yaConIncidencia.add(e.idSialRol)
    }

    // B-15: completar código de cargo (vía dim_actividad_hechos) y especialidad
    // (el archivo de bajas no la trae; vive en dim_puestos).
    // OJO: en los datos actuales dim_actividad_hechos.codigo_cargo puede traer el código de
    // CARRERA ("37", "23"…) en vez de un código de cargo; solo se usa si existe en dim_cargos.
    const codigosValidos = new Set<string>()
    for (let i = 0; i < codigosCargo.length; i += LOTE) {
      const encontrados = await prisma.dimCargos.findMany({
        where: { codigoCargo: { in: codigosCargo.slice(i, i + LOTE) } },
        select: { codigoCargo: true },
      })
      for (const c of encontrados) codigosValidos.add(c.codigoCargo)
    }
    const codigoCargoPorRol = new Map(
      actividades.filter((a) => codigosValidos.has(a.codigoCargo!)).map((a) => [a.idSialRol, a.codigoCargo!]),
    )
    const especialidadPorRol = new Map<string, string | null>()
    for (let i = 0; i < gestionablesIds.length; i += LOTE) {
      const ps = await prisma.dimPuestos.findMany({
        where: { idSialRol: { in: gestionablesIds.slice(i, i + LOTE) } },
        select: { idSialRol: true, especialidad: true },
      })
      for (const p of ps) especialidadPorRol.set(p.idSialRol, p.especialidad)
    }

    const incidenciasNuevas: { tipo: 'baja_gestionable'; sesionId: string; idSialRol: string; codigoRegistro: string; efector: string; literalPuesto: string; especialidad: string | null; codigoCargo: string | null; cuil: string | null }[] = []
    for (const f of filasIncidencia) {
      const sigla = siglaConocida(catalogos, f.sigla)
      if (!sigla) continue
      if (yaConIncidencia.has(f.idSialRol)) continue
      // Jefaturas ENF-J/TEC-J/SGAII-J/EG-J y EG se designan: no generan incidencia de concurso.
      if (esCargoNoConcursable(codigoCargoPorRol.get(f.idSialRol))) continue
      if (!bajaSinCubrir(codigoCargoPorRol.get(f.idSialRol), estadoPorCargo, cubiertos)) continue
      if (clasificacion.get(f.idSialRol) != null) {
        incidenciasNuevas.push({
          tipo:           'baja_gestionable',
          sesionId,
          idSialRol:      f.idSialRol,
          codigoRegistro: f.codReg ?? '',
          efector:        sigla,
          literalPuesto:  f.litPuesto ?? '',
          especialidad:   especialidadPorRol.get(f.idSialRol) ?? null,
          codigoCargo:    codigoCargoPorRol.get(f.idSialRol) ?? null,
          cuil:           f.cuil || null,
        })
      }
    }
    for (let i = 0; i < incidenciasNuevas.length; i += LOTE) {
      await prisma.dimIncidencia.createMany({ data: incidenciasNuevas.slice(i, i + LOTE), skipDuplicates: true })
    }
  }
  console.log(`[bajas-salud] gestionables OK`)
  // Jefatura que se queda sin ocupante por una baja: su cargo base se libera y entra a Bajas sin concurso.
  {
    const { alinearJefaturas } = await import('./jefaturas.js')
    const j = await alinearJefaturas(sesionId)
    console.log(`[bajas-salud] jefaturas: ${j.tomas} tomadas, ${j.jefaturasCreadas} jefaturas y ${j.basesCreadas} bases creadas, ${j.dejas} dejadas, ${j.liberadas} liberadas`)
  }

  // Snapshot
  console.log(`[bajas-salud] snapshot...`)
  const snapshotData = filas.map((f) => ({
    sesionId, fechaCorte, origen: 'bajas_salud',
    idSialRol:        f.idSialRol,
    cuil:             f.cuil || null,
    apellidoNombre:   f.apellidoNombre || null,
    codigoRegistro:   f.codReg,
    litCodReg:        f.litCodReg,
    codRep:           f.codRep,
    descRep:          f.descRep,
    literalPuesto:    f.litPuesto,
    especialidad:     null,
    situacionRevista: f.sitRev,
    jcat:             null,
    cargoDesde:       f.cargoDesde,
    cargoHasta:       f.cargoHasta,
  }))
  for (let i = 0; i < snapshotData.length; i += LOTE) {
    await prisma.dimCargaPadronSnapshot.createMany({ data: snapshotData.slice(i, i + LOTE) })
  }
  console.log(`[bajas-salud] snapshot OK`)

  // (aplicar no cambia estado — lo hace despacharConfirmar)
}
