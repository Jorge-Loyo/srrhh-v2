import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { normExpediente } from '../../dominio/actualizadores/normalizar.js'
import { AppError } from '../../shared/errors/AppError.js'
import { parsearCph } from './concursos/parse-cph.js'
import { parsearCeetps } from './concursos/parse-ceetps.js'
import { recalcularSubEstadoCeetpsTx } from './concursos/subEstadoCeetps.js'
import { resolverFilas } from './concursos/matcher.js'
import { clasificarFila, soloSistema, type BajaPuesto } from './concursos/diff.js'
import type {
  CambioCampo, CategoriaItem, ConcursoExistente, DatosPropuestaCargo, FilaConcursoNormalizada, OrigenArchivo, ResolucionCargo,
} from '../../dominio/actualizadores/tipos.js'
import { codigoRegistroDe, crearCatalogos } from '../../dominio/catalogos.js'
import { guardarBuffer, leerBuffers, limpiarBuffers } from './buffers.js'
import { resolverCargoBaja, codigoReemplazo, claveVacante, type ContextoCargoBaja, type PuestoPrevio, type OcupanteCargo } from '../../dominio/cargos/cargoBaja.js'
import { siguienteCodigoCargoDim } from '../../shared/codigoCargoDim.js'
import { tipoOrigenReemplazo } from '../../shared/codigoReemplazo.js'
import { concursoAbiertoDeCargo } from '../../shared/concursoAbierto.js'
import { esSituacionRetencion } from '../../shared/situacionRevista.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'

const LOTE = 1000
const TIMEOUT_TX_MS = 5 * 60 * 1000
/** Updates por transacción al confirmar: con Neon cada update son 2 idas y vueltas; 1.000+ en una sola
 *  transacción interactiva superaba el límite ("Transaction not found"). */
const LOTE_UPDATES = 100
/** Una sesión en 'confirmando' sin terminar después de este tiempo se considera huérfana (la API se
 *  reinició a mitad de la confirmación): se puede reintentar o descartar. */
const CONFIRMANDO_HUERFANA_MS = 15 * 60 * 1000
const ORIGENES: OrigenArchivo[] = ['cph', 'ceetps']
const CATEGORIAS: CategoriaItem[] = ['nuevo', 'modificado', 'sin_cambios', 'ambiguo', 'no_actualizado', 'solo_sistema']

function trozos<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

const cortar = (s: string | null | undefined, n: number): string | null => (s ? s.slice(0, n) : null)
/** Objeto con fechas a JSON plano (Prisma Json no acepta Date). */
const aJson = <T>(v: T): any => JSON.parse(JSON.stringify(v))

export const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex')

// ─── Crear sesión ──────────────────────────────────────────────────────────────

export interface ArchivoSubido { buffer: Buffer; filename: string }

export async function crearSesionConcursos(input: { cph: ArchivoSubido; ceetps: ArchivoSubido; usuarioId?: string }): Promise<{ sesionId: string }> {
  const sesion = await prisma.dimActualizadorSesion.create({
    data: {
      tipo: 'concursos',
      estado: 'procesando',
      usuarioId: input.usuarioId ?? null,
      archivos: {
        create: ORIGENES.map((origen) => ({
          origen,
          filename: input[origen].filename.slice(0, 255),
          sha256: sha256(input[origen].buffer),
          estado: 'procesando',
        })),
      },
    },
    select: { id: true },
  })
  guardarBuffer(sesion.id, 'cph', input.cph.buffer)
  guardarBuffer(sesion.id, 'ceetps', input.ceetps.buffer)
  return { sesionId: sesion.id }
}

// ─── Preview ───────────────────────────────────────────────────────────────────

interface Existentes { lista: ConcursoExistente[]; porId: Map<string, ConcursoExistente> }

async function cargarExistentes(): Promise<Existentes> {
  const rows = await prisma.dimConcurso.findMany({
    select: {
      id: true, tipo: true, efector: true, motivoOrigen: true, eeBaja: true, idSialRolBaja: true,
      eeConcurso: true, codigoCargo: true, codigoCargoMapeo: true, estado: true, etapa: true,
      tipoCargoid: true, especialidadId: true,
      cph: { select: { fechaBaja: true, subEstado: true, cambioEspecialidad: true, puestoSolicitado: true, especialidadSolicitada: true } },
      ceetps: { select: { fechaBaja: true, subEstado: true, cambioEspecialidad: true, puestoSolicitado: true } },
    },
  })
  const lista = rows.map((r: any): ConcursoExistente => {
    const h = (r.tipo === 'cph' ? r.cph : r.ceetps) ?? {}
    return {
      id: r.id,
      tipo: r.tipo,
      efector: r.efector,
      motivoOrigen: r.motivoOrigen ?? null,
      eeBaja: r.eeBaja ?? null,
      idSialRolBaja: r.idSialRolBaja ?? null,
      eeConcurso: r.eeConcurso ?? null,
      codigoCargo: r.codigoCargo ?? null,
      codigoCargoMapeo: r.codigoCargoMapeo ?? null,
      estado: r.estado ?? null,
      etapa: r.etapa ?? null,
      tipoCargoId: r.tipoCargoid ?? null,
      especialidadId: r.especialidadId ?? null,
      fechaBaja: h.fechaBaja ?? null,
      subEstado: h.subEstado ?? null,
      cambioEspecialidad: h.cambioEspecialidad ?? null,
      puestoSolicitado: h.puestoSolicitado ?? null,
      especialidadSolicitada: h.especialidadSolicitada ?? null,
    }
  })
  return { lista, porId: new Map(lista.map((c) => [c.id, c])) }
}

/**
 * Arma el contexto de resolverCargoBaja con consultas por lote: ocupantes abiertos de los cargos resueltos y
 * situación de revista de la persona de la baja en el padrón de la última carga (para detectar retención).
 */
async function cargarContextoCargoBaja(
  idsSial: string[],
  base: { puestoPorRol: Map<string, PuestoPrevio>; mapeoPorId: Map<string, string>; actividadPorId: Map<string, string>; catalogos: ContextoCargoBaja['catalogos'] },
): Promise<ContextoCargoBaja> {
  const ocupantesPorCargo = new Map<string, OcupanteCargo[]>()
  const padronPorRol = new Map<string, { situacionRevista: string | null; cuil: string | null }>()
  const cargosAbiertosPorCuil = new Map<string, string[]>()
  const cargos = [...new Set([...base.actividadPorId.values(), ...base.mapeoPorId.values()])]
  for (const lote of trozos(cargos, 5000)) {
    const abiertas = await prisma.dimActividadHechos.findMany({
      where: { codigoCargo: { in: lote }, fechaHasta: null },
      select: { idSialRol: true, cuil: true, codigoCargo: true },
    })
    for (const a of abiertas as any[]) {
      if (!a.codigoCargo) continue
      const l = ocupantesPorCargo.get(a.codigoCargo) ?? []
      l.push({ idSialRol: a.idSialRol, cuil: a.cuil ?? null })
      ocupantesPorCargo.set(a.codigoCargo, l)
    }
  }
  // Padrón de la última carga con snapshot (situación de revista de la persona de la baja).
  const ultima = idsSial.length
    ? await prisma.dimCargaSesion.findFirst({
      where: { snapshots: { some: {} } },
      orderBy: [{ fechaArchivo: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: { id: true },
    })
    : null
  if (ultima) {
    for (const lote of trozos(idsSial, 5000)) {
      const filas = await prisma.dimCargaPadronSnapshot.findMany({
        where: { sesionId: ultima.id, idSialRol: { in: lote } },
        select: { idSialRol: true, cuil: true, situacionRevista: true },
      })
      for (const f of filas as any[]) padronPorRol.set(f.idSialRol, { situacionRevista: f.situacionRevista ?? null, cuil: f.cuil ?? null })
    }
    // Solo quienes figuran con retención de cargo necesitan saber cuántos cargos abiertos tienen.
    const cuilsRetencion = [...new Set([...padronPorRol.values()]
      .filter((p) => p.cuil && esSituacionRetencion(p.situacionRevista)).map((p) => p.cuil as string))]
    for (const lote of trozos(cuilsRetencion, 5000)) {
      const abiertas = await prisma.dimActividadHechos.findMany({
        where: { cuil: { in: lote }, fechaHasta: null, codigoCargo: { not: null } },
        select: { cuil: true, codigoCargo: true },
      })
      for (const a of abiertas as any[]) {
        const l = cargosAbiertosPorCuil.get(a.cuil) ?? []
        l.push(a.codigoCargo)
        cargosAbiertosPorCuil.set(a.cuil, l)
      }
    }
  }
  return {
    cargoPorActividad: base.actividadPorId, cargoPorMapeo: base.mapeoPorId, puestoPorRol: base.puestoPorRol,
    ocupantesPorCargo, padronPorRol, cargosAbiertosPorCuil, catalogos: base.catalogos,
  }
}

/**
 * Lee los dos Excel (buffers de la sesión), los compara contra dim_concurso y guarda los ítems.
 * No escribe en dim_concurso* ni en sus hijos: solo en dim_actualizador_*.
 */
export async function generarPreview(sesionId: string): Promise<void> {
  try {
    const buffers = leerBuffers(sesionId)
    const bufCph = buffers.get('cph')
    const bufCeetps = buffers.get('ceetps')
    if (!bufCph || !bufCeetps) throw new Error('No se encontraron los archivos subidos (volvé a subirlos)')

    const archivos = await prisma.dimActualizadorArchivo.findMany({ where: { sesionId }, select: { id: true, origen: true } })
    const archivoId = new Map<string, string>(archivos.map((a: any) => [a.origen, a.id]))

    const filasPor: Record<OrigenArchivo, FilaConcursoNormalizada[]> = {
      cph: parsearCph(bufCph),
      ceetps: parsearCeetps(bufCeetps),
    }
    const todas = [...filasPor.cph, ...filasPor.ceetps]

    // Una sola carga de la BD para todo el preview.
    const [existentes, efectoresRows, tiposRows, espRows] = await Promise.all([
      cargarExistentes(),
      prisma.dimEfectores.findMany({ select: { sigla: true } }),
      prisma.dimTiposCargos.findMany({ select: { id: true, codigoRegistro: true, nombre: true } }),
      prisma.dimEspecialidades.findMany({ select: { id: true, tipoCargoid: true, nombre: true } }),
    ])
    const efectores = new Set<string>(efectoresRows.map((e: any) => String(e.sigla).toUpperCase()))
    const catalogos = crearCatalogos(tiposRows as any, espRows as any)

    const idsSial = [...new Set(todas.map((f) => f.idSialRolBaja).filter((x): x is string => !!x))]
    const bajasPorIdSialRol = new Map<string, BajaPuesto>()
    const mapeoPorId = new Map<string, string>()
    const actividadPorId = new Map<string, string>()
    const puestoPorRol = new Map<string, PuestoPrevio>()
    const rolesConBajaConfirmada = new Set<string>()
    for (const lote of trozos(idsSial, 5000)) {
      const [puestos, mapeo, actividad, bajasSial] = await Promise.all([
        prisma.dimPuestos.findMany({
          where: { idSialRol: { in: lote } },
          select: { idSialRol: true, puestoHasta: true, bajasExist: true, literalPuesto: true, especialidad: true, codigoRegistro: true, hospitalSigla: true },
        }),
        prisma.dimMapeoCargo.findMany({ where: { idSialRol: { in: lote } }, select: { idSialRol: true, codigoCargo: true } }),
        // Cargo del puesto de la baja: la actividad abierta y, si no hay, la última cerrada (la baja deja ese cargo).
        prisma.dimActividadHechos.findMany({
          where: { idSialRol: { in: lote }, codigoCargo: { not: null } },
          select: { idSialRol: true, codigoCargo: true },
          orderBy: [{ fechaHasta: { sort: 'desc', nulls: 'first' } }, { fechaDesde: 'desc' }],
        }),
        prisma.bajaSialRegistro.findMany({ where: { cargo: { in: lote } }, select: { cargo: true }, distinct: ['cargo'] }),
      ])
      for (const b of bajasSial as any[]) rolesConBajaConfirmada.add(b.cargo)
      for (const p of puestos as any[]) {
        if (p.bajasExist) rolesConBajaConfirmada.add(p.idSialRol)
        bajasPorIdSialRol.set(p.idSialRol, { puestoHasta: p.puestoHasta ?? null })
        puestoPorRol.set(p.idSialRol, {
          literalPuesto: p.literalPuesto ?? null, especialidad: p.especialidad ?? null,
          codigoRegistro: p.codigoRegistro ?? null, hospitalSigla: p.hospitalSigla ?? null,
        })
      }
      for (const m of mapeo as any[]) if (m.idSialRol && !mapeoPorId.has(m.idSialRol)) mapeoPorId.set(m.idSialRol, m.codigoCargo)
      for (const a of actividad as any[]) if (a.codigoCargo && !actividadPorId.has(a.idSialRol)) actividadPorId.set(a.idSialRol, a.codigoCargo)
    }

    const ctxCargo = await cargarContextoCargoBaja(idsSial, { puestoPorRol, mapeoPorId, actividadPorId, catalogos })
    ctxCargo.rolesConBajaConfirmada = rolesConBajaConfirmada
    // Cargos vacantes sin concurso abierto: un concurso de guardia sin persona de baja toma uno antes de proponer un cargo nuevo.
    // Quedan afuera los reemplazos (R-, -TTR): existen solo con ocupante o concurso.
    const libres = await prisma.$queryRaw<{ codigo_cargo: string; efector: string | null; tipo_cargo_id: number | null; especialidad_id: number | null }[]>(Prisma.sql`
      SELECT c.codigo_cargo, c.efector, c.tipo_cargo_id, c.especialidad_id FROM dim_cargos c
      WHERE c.estado <> 'No vigente' AND c.sub_estado = 'Vacante'
        AND c.codigo_cargo LIKE 'CPH-G-%' AND c.codigo_cargo NOT LIKE 'R-%' AND c.codigo_cargo NOT LIKE '%-TTR'
        AND NOT EXISTS (SELECT 1 FROM dim_concurso k WHERE k.codigo_cargo = c.codigo_cargo AND k.estado IN ('borrador','no_iniciado','autorizado','activo'))
      ORDER BY c.codigo_cargo`)
    const vacantesLibres = new Map<string, string[]>()
    for (const l of Array.isArray(libres) ? libres : []) {
      if (!l?.codigo_cargo) continue
      const k = claveVacante(l.efector, l.tipo_cargo_id, l.especialidad_id)
      vacantesLibres.set(k, [...(vacantesLibres.get(k) ?? []), l.codigo_cargo])
    }
    ctxCargo.vacantesLibres = vacantesLibres

    // Completa los campos que resuelve el service (el parseo no conoce la BD).
    for (const f of todas) {
      const cr = codigoRegistroDe(f.origen, f.escalafon, f.hoja)
      f.tipoCargoId = catalogos.resolverTipoCargoId(cr, f.puestoSolicitado ?? f.puestoBaja)
      f.especialidadId = catalogos.resolverEspecialidadId(f.tipoCargoId, f.especialidadSolicitada ?? f.especialidadBaja)
      f.codigoCargoMapeo = f.idSialRolBaja
        ? (mapeoPorId.get(f.idSialRolBaja) ?? actividadPorId.get(f.idSialRolBaja) ?? null)
        : null
      // Cargo del concurso nuevo: el de la persona de la baja (o su R-); si no se resuelve, queda en propuesta.
      f.resolucionCargo = resolverCargoBaja(f, ctxCargo)
      f.cargoDestino = f.resolucionCargo.tipo === 'propuesta' ? null : f.resolucionCargo.codigoCargo
    }

    // Carrera de los cargos a los que van los concursos nuevos (el concurso toma la del cargo).
    const carreraDeCargo = new Map<string, string>()
    {
      const destinos = [...new Set(todas.map((f) => f.cargoDestino).filter((c): c is string => !!c))]
      for (const lote of trozos(destinos, 1000)) {
        const cargos = (await prisma.dimCargos.findMany({ where: { codigoCargo: { in: lote } }, select: { codigoCargo: true, codigoRegistro: true } })) ?? []
        for (const c of cargos) if (c.codigoRegistro) carreraDeCargo.set(c.codigoCargo, c.codigoRegistro.replace(/^0+(?=\d)/, ''))
      }
    }
    const informe: Record<string, any> = {
      porArchivo: {}, totales: Object.fromEntries(CATEGORIAS.map((c) => [c, 0])),
      cargos: { vinculados: 0, retenciones: 0, propuestas: 0, rACrear: [] as string[] },
    }
    const items: any[] = []
    const propuestas: any[] = []

    for (const origen of ORIGENES) {
      const filas = filasPor[origen]
      const matches = resolverFilas(filas, existentes.lista)
      const conteo: Record<string, number> = Object.fromEntries(CATEGORIAS.map((c) => [c, 0]))
      const aid = archivoId.get(origen)!
      filas.forEach((fila, i) => {
        const match = matches[i]
        const existente = match.concursoId ? (existentes.porId.get(match.concursoId) ?? null) : null
        const cl = clasificarFila(fila, match, existente, { efectores, bajasPorIdSialRol })
        conteo[cl.categoria]++
        const res = cl.categoria === 'nuevo' ? fila.resolucionCargo : undefined
        const esDescartada = res?.tipo === 'propuesta' && !!res.descartada
        const esAutomatica = res?.tipo === 'propuesta' && !!res.automatica && !esDescartada
        const esPropuesta = res?.tipo === 'propuesta' && !esAutomatica
        // Una propuesta de cargo nuevo no se aplica hasta que el usuario la acepte (salvo las automáticas: baja confirmada en SIAL).
        const aplicar = (cl.categoria === 'nuevo' && !esPropuesta) || cl.categoria === 'modificado'
        const itemId = randomUUID()
        if (res) {
          if (res.tipo === 'vinculado') informe.cargos.vinculados++
          else if (res.tipo === 'retencion') {
            informe.cargos.retenciones++
            if (!informe.cargos.rACrear.includes(res.codigoCargo)) informe.cargos.rACrear.push(res.codigoCargo)
          } else {
            if (esDescartada) informe.cargos.descartadas = (informe.cargos.descartadas ?? 0) + 1
            else informe.cargos.propuestas++
            propuestas.push({
              sesionId, itemId, motivo: res.motivo, detalle: res.detalle, prefijo: res.prefijo, datos: aJson(res.datos),
              ...(esDescartada ? { estado: 'rechazada', resueltoAt: new Date() } : res.automatica ? { estado: 'aceptada', resueltoAt: new Date() } : {}),
            })
          }
        }
        items.push({
          id: itemId,
          sesionId,
          archivoId: aid,
          categoria: cl.categoria,
          clave: cortar(match.clave, 200),
          concursoId: match.concursoId,
          filaOrigen: fila.filaOrigen,
          motivo: cortar(esDescartada ? `Cargo no creado: ${(res as any).detalle}` : esPropuesta ? `Cargo nuevo propuesto: ${(res as any).detalle}` : esAutomatica ? `Cargo nuevo automático: ${(res as any).detalle}` : cl.motivo, 200),
          payload: aJson({
            ...fila,
            // La carrera del concurso es la de su cargo; sin cargo, la de la hoja del archivo.
            codigoRegistro: carreraDeCargo.get(fila.cargoDestino ?? '') ?? codigoRegistroDe(fila.origen, fila.escalafon, fila.hoja),
            // Concurso nuevo: solo el cargo resuelto (vinculado o R-); sin cargo resuelto queda null hasta aceptar la propuesta.
            codigoCargo: res ? (fila.cargoDestino ?? null) : (fila.codigoCargoMapeo ?? fila.codigoSeguimiento ?? null),
          }),
          cambios: cl.cambios.length ? aJson(cl.cambios) : undefined,
          aplicar,
        })
      })
      for (const c of soloSistema(existentes.lista, matches, origen)) {
        conteo.solo_sistema++
        items.push({
          sesionId, archivoId: aid, categoria: 'solo_sistema', clave: null, concursoId: c.id,
          filaOrigen: null, motivo: 'no figura en el archivo', payload: aJson({ eeConcurso: c.eeConcurso, eeBaja: c.eeBaja, estado: c.estado, efector: c.efector }),
          aplicar: false,
        })
      }
      informe.porArchivo[origen] = { filas: filas.length, ...conteo }
      for (const c of CATEGORIAS) informe.totales[c] += conteo[c]
      await prisma.dimActualizadorArchivo.update({ where: { id: aid }, data: { filas: filas.length, estado: 'procesado' } })
    }

    for (const lote of trozos(items, LOTE)) {
      await prisma.dimActualizadorItem.createMany({ data: lote })
    }
    for (const lote of trozos(propuestas, LOTE)) {
      await prisma.dimActualizadorPropuestaCargo.createMany({ data: lote })
    }
    await prisma.dimActualizadorSesion.update({
      where: { id: sesionId },
      data: { estado: 'pendiente_confirmacion', informe: aJson(informe) },
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await prisma.dimActualizadorSesion.update({
      where: { id: sesionId },
      data: { estado: 'error', errorMsg: msg, finalizadoAt: new Date() },
    }).catch(() => undefined)
  }
}

// ─── Consultas ─────────────────────────────────────────────────────────────────

/** Un análisis que sigue en "procesando" después de este tiempo se cortó (la API se reinició, p. ej. por un deploy). */
export const MINUTOS_ANALISIS_HUERFANO = 30
export function esAnalisisHuerfano(sesion: { estado: string; createdAt: Date | string }, ahora = Date.now()): boolean {
  return sesion.estado === 'procesando' && ahora - new Date(sesion.createdAt).getTime() > MINUTOS_ANALISIS_HUERFANO * 60_000
}
/** Pasa a "error" los análisis huérfanos, con un mensaje que indica volver a subir los archivos. */
async function marcarAnalisisHuerfanos(): Promise<void> {
  const limite = new Date(Date.now() - MINUTOS_ANALISIS_HUERFANO * 60_000)
  await prisma.dimActualizadorSesion.updateMany({
    where: { estado: 'procesando', createdAt: { lt: limite } },
    data: {
      estado: 'error',
      errorMsg: 'El análisis se interrumpió (la API se reinició). Descartá esta sesión y volvé a subir los archivos.',
      informe: aJson({ analisisInterrumpido: true }),
      finalizadoAt: new Date(),
    },
  })
}
export async function listarSesiones(q: { estado?: string; limit: number; offset: number }) {
  await marcarAnalisisHuerfanos()
  const where = { tipo: 'concursos', ...(q.estado ? { estado: q.estado } : {}) }
  const [total, data] = await Promise.all([
    prisma.dimActualizadorSesion.count({ where }),
    prisma.dimActualizadorSesion.findMany({
      where, orderBy: { createdAt: 'desc' }, take: q.limit, skip: q.offset,
      include: { archivos: { select: { id: true, origen: true, filename: true, filas: true, estado: true } } },
    }),
  ])
  return { total, data }
}

export async function getSesion(id: string) {
  await marcarAnalisisHuerfanos()
  const sesion = await prisma.dimActualizadorSesion.findUnique({
    where: { id },
    include: { archivos: { select: { id: true, origen: true, filename: true, sha256: true, filas: true, estado: true } } },
  })
  if (!sesion) throw AppError.notFound('Sesión no encontrada')
  const grupos = await prisma.dimActualizadorItem.groupBy({
    by: ['archivoId', 'categoria'],
    where: { sesionId: id },
    _count: { _all: true },
  })
  const conteos: Record<string, Record<string, number>> = {}
  for (const g of grupos as any[]) {
    const origen = (sesion as any).archivos.find((a: any) => a.id === g.archivoId)?.origen ?? g.archivoId
    ;(conteos[origen] ??= {})[g.categoria] = g._count._all
  }
  return { ...sesion, conteos, propuestas: await conteoPropuestas(id) }
}

// ─── Propuestas de cargo nuevo ─────────────────────────────────────────────────

const ESTADOS_PROPUESTA = ['pendiente', 'aceptada', 'rechazada', 'creada'] as const
type EstadoPropuesta = (typeof ESTADOS_PROPUESTA)[number]

async function conteoPropuestas(sesionId: string): Promise<Record<EstadoPropuesta, number>> {
  const grupos = await prisma.dimActualizadorPropuestaCargo.groupBy({ by: ['estado'], where: { sesionId }, _count: { _all: true } })
  const out = Object.fromEntries(ESTADOS_PROPUESTA.map((e) => [e, 0])) as Record<EstadoPropuesta, number>
  for (const g of grupos as any[]) if (g.estado in out) out[g.estado as EstadoPropuesta] = g._count._all
  return out
}

export async function listarPropuestas(sesionId: string, q: { estado?: EstadoPropuesta; limit: number; offset: number }) {
  const where: Record<string, unknown> = { sesionId }
  if (q.estado) where.estado = q.estado
  const limit = Math.min(q.limit, 500)
  const [total, data] = await Promise.all([
    prisma.dimActualizadorPropuestaCargo.count({ where }),
    prisma.dimActualizadorPropuestaCargo.findMany({
      where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit, skip: q.offset,
      include: { item: { select: { filaOrigen: true, payload: true, archivo: { select: { origen: true } } } } },
    }),
  ])
  return { total, data }
}

async function exigirSesionPendiente(sesionId: string): Promise<void> {
  const sesion = await prisma.dimActualizadorSesion.findUnique({ where: { id: sesionId }, select: { estado: true } })
  if (!sesion) throw AppError.notFound('Sesión no encontrada')
  if (sesion.estado !== 'pendiente_confirmacion') {
    throw AppError.badRequest('Las propuestas solo se pueden resolver mientras la sesión está pendiente de confirmación')
  }
}

/** Acepta (el ítem se aplica y el cargo se crea al confirmar) o rechaza (el concurso no se carga). Reversible mientras la sesión esté pendiente. */
export async function resolverPropuesta(sesionId: string, propuestaId: string, accion: 'aceptar' | 'rechazar') {
  await exigirSesionPendiente(sesionId)
  const propuesta = await prisma.dimActualizadorPropuestaCargo.findFirst({ where: { id: propuestaId, sesionId } })
  if (!propuesta) throw AppError.notFound('Propuesta no encontrada')
  if (propuesta.estado === 'creada') throw AppError.conflict('El cargo de esta propuesta ya se creó')
  if (accion === 'aceptar' && !propuesta.prefijo) {
    throw AppError.badRequest('No hay regla de código de cargo para esta carrera: no se puede aceptar')
  }
  const aceptar = accion === 'aceptar'
  return prisma.$transaction(async (tx: any) => {
    const r = await tx.dimActualizadorPropuestaCargo.update({
      where: { id: propuestaId }, data: { estado: aceptar ? 'aceptada' : 'rechazada', resueltoAt: new Date() },
    })
    await tx.dimActualizadorItem.update({ where: { id: propuesta.itemId }, data: { aplicar: aceptar } })
    return r
  })
}

/** Acepta todas las propuestas pendientes que tienen regla de código (las rechazadas a mano no se tocan). */
export async function aceptarTodasPropuestas(sesionId: string): Promise<{ aceptadas: number }> {
  await exigirSesionPendiente(sesionId)
  const pendientes: { id: string; itemId: string }[] = await prisma.dimActualizadorPropuestaCargo.findMany({
    where: { sesionId, estado: 'pendiente', prefijo: { not: null } }, select: { id: true, itemId: true },
  })
  if (!pendientes.length) return { aceptadas: 0 }
  await prisma.$transaction(async (tx: any) => {
    await tx.dimActualizadorPropuestaCargo.updateMany({
      where: { id: { in: pendientes.map((p) => p.id) } }, data: { estado: 'aceptada', resueltoAt: new Date() },
    })
    await tx.dimActualizadorItem.updateMany({ where: { id: { in: pendientes.map((p) => p.itemId) } }, data: { aplicar: true } })
  })
  return { aceptadas: pendientes.length }
}

export async function listarItems(
  sesionId: string,
  q: { archivo?: OrigenArchivo; categoria?: CategoriaItem; limit: number; offset: number },
) {
  const where: Record<string, unknown> = { sesionId }
  if (q.categoria) where.categoria = q.categoria
  if (q.archivo) where.archivo = { origen: q.archivo }
  const limit = Math.min(q.limit, 500)
  const [total, data] = await Promise.all([
    prisma.dimActualizadorItem.count({ where }),
    prisma.dimActualizadorItem.findMany({
      where, orderBy: [{ archivoId: 'asc' }, { filaOrigen: 'asc' }], take: limit, skip: q.offset,
      include: { archivo: { select: { origen: true } } },
    }),
  ])
  return { total, data }
}

export async function descartarSesion(id: string): Promise<void> {
  const sesion = await prisma.dimActualizadorSesion.findUnique({ where: { id }, select: { id: true, estado: true, informe: true } })
  if (!sesion) throw AppError.notFound('Sesión no encontrada')
  if (sesion.estado === 'confirmando' && !esConfirmacionHuerfana(sesion)) throw AppError.conflict('La sesión se está confirmando')
  // Items y archivos caen por ON DELETE CASCADE.
  await prisma.dimActualizadorSesion.delete({ where: { id } })
  limpiarBuffers(id)
}

// ─── Confirmar ─────────────────────────────────────────────────────────────────

const CAMPO_PADRE: Record<string, string> = {
  motivo_origen: 'motivoOrigen',
  ee_baja: 'eeBaja',
  id_sial_rol_baja: 'idSialRolBaja',
  ee_concurso: 'eeConcurso',
  estado: 'estado',
  tipo_cargo_id: 'tipoCargoid',
  especialidad_id: 'especialidadId',
  etapa: 'etapa',
  codigo_cargo_mapeo: 'codigoCargoMapeo',
}
const CAMPO_HIJO: Record<string, string> = {
  fecha_baja: 'fechaBaja',
  sub_estado: 'subEstado',
  cambio_especialidad: 'cambioEspecialidad',
  puesto_solicitado: 'puestoSolicitado',
  especialidad_solicitada: 'especialidadSolicitada',
}

const aFecha = (v: unknown): Date | null => (v ? new Date(v as string) : null)

/** Separa item.cambios en datos del padre y del hijo. Solo toca los campos informados. */
export function datosDeCambios(origen: OrigenArchivo, cambios: CambioCampo[]): { padre: Record<string, unknown>; hijo: Record<string, unknown> } {
  const padre: Record<string, unknown> = {}
  const hijo: Record<string, unknown> = {}
  for (const c of cambios) {
    if (CAMPO_PADRE[c.campo]) padre[CAMPO_PADRE[c.campo]] = c.nuevo
    else if (CAMPO_HIJO[c.campo]) {
      if (c.campo === 'especialidad_solicitada' && origen === 'ceetps') continue // el hijo CEETPS no tiene esa columna
      hijo[CAMPO_HIJO[c.campo]] = c.campo === 'fecha_baja' ? aFecha(c.nuevo) : c.nuevo
    } else throw new Error(`Campo no actualizable: ${c.campo}`)
  }
  return { padre, hijo }
}

/** ¿La sesión quedó en 'confirmando' sin un proceso vivo? (sin marca de inicio o con más de 15 min). */
export function esConfirmacionHuerfana(sesion: { estado: string; informe?: unknown }, ahora = Date.now()): boolean {
  if (sesion.estado !== 'confirmando') return false
  const desde = (sesion.informe as { confirmandoDesde?: string } | null)?.confirmandoDesde
  if (!desde) return true
  return ahora - new Date(desde).getTime() > CONFIRMANDO_HUERFANA_MS
}

/**
 * Aplica un archivo de forma reanudable: altas en una transacción y updates en tandas de LOTE_UPDATES,
 * cada tanda en su propia transacción. Cada ítem aplicado queda con aplicar=false EN LA MISMA transacción,
 * así un reintento solo aplica lo que faltó (sin duplicar altas).
 */
export interface ResultadoAplicarArchivo {
  altas: number
  modificados: number
  etiquetas: number
  /** Cargos de reemplazo R- creados (o reactivados) por retención: se listan en el informe. */
  rCreados: string[]
  /** Cargos nuevos creados a partir de propuestas aceptadas. */
  cargosCreados: { filaOrigen: number | null; codigoCargo: string }[]
  /** Altas que no se cargaron (propuesta sin aceptar, cargo ya con concurso abierto, etc.) con su motivo. */
  omitidos: { filaOrigen: number | null; motivo: string }[]
}

/**
 * Cargo de reemplazo R-<cargo retenido>: se deriva de un cargo existente, así que se crea solo (o se reactiva si quedó
 * sin uso). Mismos datos que retenciones.service#registrarRetencionTx. Devuelve ok=false (con motivo) si no se puede usar.
 */
async function asegurarCargoReemplazoTx(tx: any, cargoRetenido: string, codigoCargo: string): Promise<{ ok: true; creado: boolean } | { ok: false; motivo: string }> {
  const previo = await tx.dimCargos.findUnique({ where: { codigoCargo } })
  if (previo) {
    const ocupado = await tx.dimActividadHechos.findFirst({ where: { codigoCargo, fechaHasta: null }, select: { id: true } })
    if (ocupado) return { ok: false, motivo: `El cargo de reemplazo ${codigoCargo} ya está ocupado` }
    if (previo.estado === DIM_CARGO_ESTADO.VIGENTE) return { ok: true, creado: false }
    await tx.dimCargos.update({ where: { codigoCargo }, data: { estado: DIM_CARGO_ESTADO.VIGENTE, subEstado: DIM_CARGO_SUB_ESTADO.VACANTE } })
    return { ok: true, creado: true }
  }
  const base = await tx.dimCargos.findUnique({ where: { codigoCargo: cargoRetenido } })
  if (!base) return { ok: false, motivo: `No existe el cargo retenido ${cargoRetenido}` }
  await tx.dimCargos.create({
    data: {
      codigoCargo,
      codigoRegistro: base.codigoRegistro,
      tipoCargoid: base.tipoCargoid,
      especialidadId: base.especialidadId,
      efector: base.efector,
      modalidad: base.modalidad,
      jornadaEnfermeria: base.jornadaEnfermeria,
      literalPuestoLegacy: base.literalPuestoLegacy,
      especialidadLegacy: base.especialidadLegacy,
      estado: DIM_CARGO_ESTADO.VIGENTE,
      subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
      tipoOrigen: tipoOrigenReemplazo(base.codigoCargo),
      cargoRetenidoCodigo: base.codigoCargo,
      cargoBaseCodigo: base.cargoBaseCodigo ?? base.codigoCargo,
    },
  })
  return { ok: true, creado: true }
}

async function aplicarArchivo(archivoId: string, origen: OrigenArchivo): Promise<ResultadoAplicarArchivo> {
  const items: any[] = await prisma.dimActualizadorItem.findMany({
    where: { archivoId, aplicar: true, categoria: { in: ['nuevo', 'modificado'] } },
    orderBy: { filaOrigen: 'asc' },
  })
  const nuevos = items.filter((i) => i.categoria === 'nuevo')
  const modificados = items.filter((i) => i.categoria === 'modificado')
  let etiquetasAsignadas = 0
  let rCreados: string[] = []
  let cargosCreados: ResultadoAplicarArchivo['cargosCreados'] = []
  let omitidos: ResultadoAplicarArchivo['omitidos'] = []
  let altasAplicadas = 0

  // Fase 1: altas
  if (nuevos.length) {
    await prisma.$transaction(async (tx: any) => {
      // La transacción puede reintentarse desde cero: los acumuladores se reinician.
      rCreados = []; cargosCreados = []; omitidos = []
      const padres: any[] = []
      const hijos: any[] = []
      const aplicados: any[] = []
      const usados = new Set<string>()
      const hayPropuestas = nuevos.some((i) => i.payload?.resolucionCargo?.tipo === 'propuesta')
      const propuestaPorItem = new Map<string, any>(hayPropuestas
        ? (await tx.dimActualizadorPropuestaCargo.findMany({ where: { itemId: { in: nuevos.map((i) => i.id) } } })).map((x: any) => [x.itemId, x])
        : [])
      for (const it of nuevos) {
        const p = it.payload
        const res = p.resolucionCargo as ResolucionCargo | undefined
        const omitir = (motivo: string) => { omitidos.push({ filaOrigen: it.filaOrigen ?? null, motivo }) }
        let codigoCargo = cortar(p.codigoCargo, 30)
        let propuesta: any = null
        if (res?.tipo === 'propuesta') {
          propuesta = propuestaPorItem.get(it.id)
          if (!propuesta || propuesta.estado !== 'aceptada') { omitir('Cargo nuevo propuesto sin aceptar'); continue }
          if (!propuesta.prefijo) { omitir(propuesta.detalle ?? 'Sin regla de código de cargo'); continue }
          codigoCargo = null
        } else {
          // Un solo concurso abierto por cargo (dim_concurso_cargo_abierto_uk): se revisa antes de insertar.
          if (codigoCargo && (usados.has(codigoCargo) || await concursoAbiertoDeCargo(tx, codigoCargo))) {
            omitir(`El cargo ${codigoCargo} ya tiene un concurso abierto`); continue
          }
          if (res?.tipo === 'retencion') {
            const r = await asegurarCargoReemplazoTx(tx, res.cargoRetenido, res.codigoCargo)
            if (!r.ok) { omitir(r.motivo); continue }
            if (r.creado) rCreados.push(res.codigoCargo)
          }
          // Vacante de guardia tomada para la baja de una persona que no tenía cargo: el rol queda mapeado a ese cargo.
          if (res?.tipo === 'vinculado' && res.mapearRol && codigoCargo) {
            const ya = await tx.dimMapeoCargo.findFirst({ where: { idSialRol: res.mapearRol, codigoCargo }, select: { id: true } })
            if (!ya) {
              await tx.dimMapeoCargo.create({
                data: { codigoCargo, idSialRol: res.mapearRol, expediente: cortar(p.eeBajaCompleto ?? p.eeBaja, 150) ?? null, fuente: 'actualizador_baja' },
              })
            }
            await tx.dimActividadHechos.updateMany({
              where: { idSialRol: res.mapearRol, codigoCargo: null, fechaHasta: { not: null } },
              data: { codigoCargo },
            })
          }
        }
        if (propuesta) {
          const d = propuesta.datos as DatosPropuestaCargo
          codigoCargo = await siguienteCodigoCargoDim(propuesta.prefijo, tx)
          await tx.dimCargos.create({
            data: {
              codigoCargo,
              codigoRegistro: d.codigoRegistro,
              tipoCargoid: d.tipoCargoId ?? null,
              especialidadId: d.especialidadId ?? null,
              efector: d.efector ? String(d.efector).toUpperCase() : null,
              estado: DIM_CARGO_ESTADO.VIGENTE,
              subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
              literalPuestoLegacy: cortar(d.literalPuesto, 150),
              especialidadLegacy: d.especialidad ?? null,
            },
          })
          // Persona de la baja sin cargo previo: el cargo nuevo queda mapeado a su rol y en su actividad cerrada.
          const rolBaja = p.idSialRolBaja ? String(p.idSialRolBaja) : null
          if (propuesta.motivo === 'sin_cargo' && rolBaja) {
            await tx.dimMapeoCargo.create({
              data: { codigoCargo, idSialRol: rolBaja, expediente: cortar(p.eeBajaCompleto ?? p.eeBaja, 150) ?? null, fuente: 'actualizador_baja' },
            })
            await tx.dimActividadHechos.updateMany({
              where: { idSialRol: rolBaja, codigoCargo: null, fechaHasta: { not: null } },
              data: { codigoCargo },
            })
          }
          await tx.dimActualizadorPropuestaCargo.update({
            where: { id: propuesta.id }, data: { estado: 'creada', codigoCargoCreado: codigoCargo, resueltoAt: new Date() },
          })
          cargosCreados.push({ filaOrigen: it.filaOrigen ?? null, codigoCargo })
        }
        if (codigoCargo) usados.add(codigoCargo)
        aplicados.push(it)
        const id = randomUUID()
        padres.push({
          id,
          tipo: origen,
          motivoOrigen: p.motivoOrigen,
          efector: String(p.sigla).toUpperCase(),
          codigoRegistro: p.codigoRegistro,
          tipoCargoid: p.tipoCargoId ?? null,
          especialidadId: p.especialidadId ?? null,
          codigoCargo,
          estado: p.estado,
          etapa: p.etapa ?? null,
          eeBaja: cortar(p.eeBajaCompleto ?? p.eeBaja, 150) ?? null,
          eeConcurso: cortar(p.eeConcursoCompleto ?? p.eeConcurso, 150) ?? null,
          idSialRolBaja: p.idSialRolBaja ?? null,
          codigoCargoMapeo: p.codigoCargoMapeo ?? null,
          // sesionId queda null: no pertenece a una sesión de carga semanal
        })
        const h: Record<string, unknown> = {
          concursoId: id,
          fechaBaja: aFecha(p.fechaBaja),
          subEstado: p.subEstado ?? null,
          puestoSolicitado: p.puestoSolicitado ?? null,
          ...(p.cambioEspecialidad !== null && p.cambioEspecialidad !== undefined ? { cambioEspecialidad: p.cambioEspecialidad } : {}),
        }
        if (origen === 'cph') h.especialidadSolicitada = p.especialidadSolicitada ?? null
        hijos.push(h)
      }
      for (const lote of trozos(padres, LOTE)) await tx.dimConcurso.createMany({ data: lote })
      const modeloHijo = origen === 'cph' ? tx.dimConcursoCph : tx.dimConcursoCeetps
      for (const lote of trozos(hijos, LOTE)) await modeloHijo.createMany({ data: lote })
      // CEETPS: el sub-estado se calcula con los datos cargados (no viene en el Excel).
      if (origen === 'ceetps') await recalcularSubEstadoCeetpsTx(tx, padres.map((p) => p.id as string))
      altasAplicadas = padres.length
      etiquetasAsignadas += await asignarEtiquetasTx(tx, aplicados.map((it, i) => ({ concursoId: padres[i].id, tipificadores: it.payload?.tipificadores })))
      await tx.dimActualizadorItem.updateMany({ where: { id: { in: nuevos.map((i) => i.id) } }, data: { aplicar: false } })
    }, { timeout: TIMEOUT_TX_MS, maxWait: 10_000 })
  }

  // Fase 2: updates por tandas, solo con los campos de item.cambios
  for (const tanda of trozos(modificados, LOTE_UPDATES)) {
    await prisma.$transaction(async (tx: any) => {
      const modeloHijo = origen === 'cph' ? tx.dimConcursoCph : tx.dimConcursoCeetps
      for (const it of tanda) {
        if (!it.concursoId) throw new Error(`Ítem sin concurso (fila ${it.filaOrigen})`)
        const { padre, hijo } = datosDeCambios(origen, (it.cambios ?? []) as CambioCampo[])
        await tx.dimConcurso.update({ where: { id: it.concursoId }, data: { ...padre, updatedAt: new Date() } })
        if (Object.keys(hijo).length) {
          // Un concurso creado en el sistema (p. ej. borrador del alta por baja) puede no tener la fila hija: se crea.
          const n = await modeloHijo.updateMany({ where: { concursoId: it.concursoId }, data: { ...hijo, updatedAt: new Date() } })
          if (n.count === 0) await modeloHijo.create({ data: { concursoId: it.concursoId, ...hijo } })
        }
      }
      if (origen === 'ceetps') await recalcularSubEstadoCeetpsTx(tx, tanda.map((i) => i.concursoId as string))
      await tx.dimActualizadorItem.updateMany({ where: { id: { in: tanda.map((i) => i.id) } }, data: { aplicar: false } })
    }, { timeout: TIMEOUT_TX_MS, maxWait: 10_000 })
  }
  // Fase 3: tipificadores → etiquetas en los concursos que ya existían (modificados y sin cambios).
  // Idempotente: solo agrega; las etiquetas que ya tiene el concurso (o que se cargaron a mano) quedan.
  const existentesConTip: any[] = await prisma.dimActualizadorItem.findMany({
    where: { archivoId, categoria: { in: ['modificado', 'sin_cambios'] }, concursoId: { not: null } },
    select: { concursoId: true, payload: true },
  })
  // Fase 3a: expedientes con el formato completo del Excel en los concursos existentes (mismo expediente,
  // distinto formato: la comparación ya los consideró iguales). Solo cambia el texto guardado.
  for (const tanda of trozos(existentesConTip, LOTE_UPDATES * 5)) {
    await actualizarFormatoExpedientes(tanda)
  }
  const conTipificadores = existentesConTip.filter((it) => Array.isArray(it.payload?.tipificadores) && it.payload.tipificadores.length)
  for (const tanda of trozos(conTipificadores, LOTE_UPDATES * 5)) {
    etiquetasAsignadas += await prisma.$transaction(
      (tx: any) => asignarEtiquetasTx(tx, tanda.map((it) => ({ concursoId: it.concursoId, tipificadores: it.payload?.tipificadores }))),
      { timeout: TIMEOUT_TX_MS, maxWait: 10_000 },
    )
  }
  // Fase 4: un concurso suspendido (p-suspendido) es un concurso cancelado: su cargo vacante pasa a No vigente.
  // Un cargo con una persona activa no se toca. Idempotente.
  if (origen === 'cph') await cargosDeSuspendidosANoVigente()
  return { altas: altasAplicadas, modificados: modificados.length, etiquetas: etiquetasAsignadas, rCreados, cargosCreados, omitidos }
}

async function cargosDeSuspendidosANoVigente(): Promise<void> {
  await prisma.$executeRaw(Prisma.sql`
    UPDATE dim_cargos c SET estado = 'No vigente', sub_estado = NULL
    FROM dim_concurso k JOIN dim_concurso_cph p ON p.concurso_id = k.id
    WHERE k.codigo_cargo = c.codigo_cargo AND k.estado = 'suspendido' AND p.sub_estado = 'p-suspendido'
      AND c.estado IN ('Vigente', 'En validación') AND c.sub_estado = 'Vacante'
      AND NOT EXISTS (SELECT 1 FROM dim_actividad_hechos a WHERE a.codigo_cargo = c.codigo_cargo AND a.fecha_hasta IS NULL)`)
}

/** Guarda ee_baja / ee_concurso con el texto completo del Excel cuando es el mismo expediente que el guardado. */
async function actualizarFormatoExpedientes(items: { concursoId: string; payload: any }[]): Promise<void> {
  const ids: string[] = []
  const bajas: (string | null)[] = []
  const concursos: (string | null)[] = []
  for (const it of items) {
    const p = it.payload ?? {}
    const eb = p.eeBajaCompleto && normExpediente(p.eeBajaCompleto) === p.eeBaja ? cortar(p.eeBajaCompleto, 150) : null
    const ec = p.eeConcursoCompleto && normExpediente(p.eeConcursoCompleto) === p.eeConcurso ? cortar(p.eeConcursoCompleto, 150) : null
    if (!eb && !ec) continue
    ids.push(it.concursoId); bajas.push(eb ?? null); concursos.push(ec ?? null)
  }
  if (!ids.length) return
  await prisma.$executeRaw(Prisma.sql`
    UPDATE dim_concurso d SET
      ee_baja     = coalesce(v.eb, d.ee_baja),
      ee_concurso = coalesce(v.ec, d.ee_concurso),
      updated_at  = now()
    FROM (SELECT unnest(${ids}::uuid[]) AS id, unnest(${bajas}::text[]) AS eb, unnest(${concursos}::text[]) AS ec) v
    WHERE d.id = v.id
      AND (d.ee_baja IS DISTINCT FROM coalesce(v.eb, d.ee_baja) OR d.ee_concurso IS DISTINCT FROM coalesce(v.ec, d.ee_concurso))`)
}

/**
 * Asigna como etiquetas los tipificadores de cada concurso. Reutiliza la etiqueta si ya existe (se compara
 * sin acentos ni mayúsculas) y si no la crea. Devuelve cuántas asignaciones nuevas hizo.
 */
export async function asignarEtiquetasTx(
  tx: any,
  pares: { concursoId: string; tipificadores?: unknown }[],
): Promise<number> {
  const validos = pares
    .map((p) => ({ concursoId: p.concursoId, nombres: Array.isArray(p.tipificadores) ? (p.tipificadores as unknown[]).filter((t): t is string => typeof t === 'string' && t.trim() !== '') : [] }))
    .filter((p) => p.concursoId && p.nombres.length)
  if (!validos.length) return 0
  const clave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  const catalogo: { id: string; nombre: string }[] = await tx.etiqueta.findMany({ select: { id: true, nombre: true } })
  const porClave = new Map(catalogo.map((e) => [clave(e.nombre), e.id]))
  const faltan = new Map<string, string>()
  for (const p of validos) for (const n of p.nombres) if (!porClave.has(clave(n)) && !faltan.has(clave(n))) faltan.set(clave(n), n.trim())
  if (faltan.size) {
    await tx.etiqueta.createMany({ data: [...faltan.values()].map((nombre) => ({ nombre })), skipDuplicates: true })
    const nuevas: { id: string; nombre: string }[] = await tx.etiqueta.findMany({ where: { nombre: { in: [...faltan.values()] } }, select: { id: true, nombre: true } })
    for (const e of nuevas) porClave.set(clave(e.nombre), e.id)
  }
  const filas: { etiquetaId: string; concursoId: string }[] = []
  for (const p of validos) {
    const ids = new Set<string>()
    for (const n of p.nombres) { const id = porClave.get(clave(n)); if (id) ids.add(id) }
    for (const etiquetaId of ids) filas.push({ etiquetaId, concursoId: p.concursoId })
  }
  let creadas = 0
  for (const lote of trozos(filas, LOTE)) {
    const r = await tx.dimEtiquetaConcurso.createMany({ data: lote, skipDuplicates: true })
    creadas += r?.count ?? 0
  }
  return creadas
}

/** Aplica la sesión: una transacción por archivo, altas primero y luego updates. */
export async function confirmarSesion(sesionId: string, _usuarioId?: string) {
  const sesion = await prisma.dimActualizadorSesion.findUnique({
    where: { id: sesionId },
    include: { archivos: { select: { id: true, origen: true, estado: true } } },
  })
  if (!sesion) throw AppError.notFound('Sesión no encontrada')
  // Se puede confirmar una sesión pendiente, reintentar una que terminó en error (solo aplica lo que
  // falta) o retomar una confirmación huérfana (la API se reinició a mitad).
  if ((sesion.informe as Record<string, unknown> | null)?.analisisInterrumpido) {
    throw AppError.badRequest('El análisis de esta sesión se interrumpió: descartala y volvé a subir los archivos')
  }
  const reintentable = sesion.estado === 'pendiente_confirmacion' || sesion.estado === 'error' || esConfirmacionHuerfana(sesion)
  if (!reintentable) {
    throw AppError.badRequest(`La sesión no se puede confirmar (estado: ${sesion.estado})`)
  }
  const informePrevio = (sesion.informe as Record<string, any> | null) ?? {}
  // Reserva atómica: dos confirmaciones simultáneas no aplican dos veces.
  const reserva = await prisma.dimActualizadorSesion.updateMany({
    where: { id: sesionId, estado: sesion.estado },
    data: { estado: 'confirmando', informe: aJson({ ...informePrevio, confirmandoDesde: new Date().toISOString() }) },
  })
  if (reserva.count === 0) throw AppError.badRequest('La sesión ya se está confirmando o fue confirmada')

  const informe: Record<string, any> = { ...informePrevio, aplicado: { ...(informePrevio.aplicado ?? {}) } }
  delete informe.confirmandoDesde
  let hayError = false
  for (const origen of ORIGENES) {
    const archivo = (sesion as any).archivos.find((a: any) => a.origen === origen)
    if (!archivo) continue
    if (archivo.estado === 'aplicado') continue // reintento: ese archivo ya quedó aplicado
    try {
      const r = await aplicarArchivo(archivo.id, origen)
      informe.aplicado[origen] = { ok: true, ...r }
      await prisma.dimActualizadorArchivo.update({ where: { id: archivo.id }, data: { estado: 'aplicado' } })
    } catch (e) {
      hayError = true
      informe.aplicado[origen] = { ok: false, error: e instanceof Error ? e.message : String(e) }
      await prisma.dimActualizadorArchivo.update({ where: { id: archivo.id }, data: { estado: 'error' } })
    }
  }
  // Propuestas de cargo nuevo: las pendientes y rechazadas no se cargaron (el concurso queda sin aplicar).
  informe.propuestas = await conteoPropuestas(sesionId)
  await prisma.dimActualizadorSesion.update({
    where: { id: sesionId },
    data: {
      estado: hayError ? 'error' : 'completado',
      informe: aJson(informe),
      errorMsg: hayError ? 'Algún archivo no se pudo aplicar (ver informe)' : null,
      finalizadoAt: new Date(),
    },
  })
  limpiarBuffers(sesionId)
  return { estado: hayError ? 'error' : 'completado', informe: informe.aplicado }
}
