// Carga de la resolución de una modificación de la norma POU: aplica las acciones sobre los cargos,
// deja la versión Vigente y la anterior Reemplazada.
//   alta          → crea cargos Vigente + Vacante con el modelo de un cargo de la misma fila (sin concurso:
//                   los concursos de guardia se vinculan a vacantes libres desde el Actualizador).
//   baja          → el cargo pasa a No vigente.
//   transferencia → mismo prefijo de código (p. ej. CPH-G → CPH-G): el cargo conserva su código y se va con
//                   su ocupante; si cambia el prefijo se da de baja y se crea uno nuevo con la actividad abierta.
//   pasaje_pof    → queda una solicitud de alta «Pasar POU a POF» pendiente: el usuario sigue su circuito.
// Diseño: Doc/Planificacion/Sprints/PLAN_MODIFICACION_NORMA_POU.md
import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { DIM_CARGO_ESTADO, DIM_CARGO_SUB_ESTADO } from '../../shared/dimCargoEstados.js'
import { siguienteCodigoCargoDim } from '../../shared/codigoCargoDim.js'
import { SQL_CARGOS_POU_DIM } from '../pou/pou.service.js'
import { darDeBajaTx, resolverCargoOrigen, validarPrecondicionesOperacion } from '../../dominio/solicitudes/operaciones-cargo.js'
import { createSolicitudesAltaBatchService } from '../solicitudes-alta/solicitudes-alta.service.js'
import type { CreateSolicitudAltaBody } from '../solicitudes-alta/solicitudes-alta.schema.js'
import { claveFila, normClave } from './pou-norma.calc.js'
import type { CargarResolucionBody } from './pou-norma.schema.js'

type Tx = Prisma.TransactionClient

interface Modelo {
  prefijo: string
  codigoRegistro: string | null
  tipoCargoid: number | null
  especialidadId: number | null
  literalPuestoLegacy: string | null
  especialidadLegacy: string | null
}

const prefijoDe = (codigo: string) => codigo.replace(/-\d{5}(-TTR)?$/, '')

/** Modelo para crear o mover cargos a una fila: un cargo de esa fila o, si no hay, de otro hospital con el mismo perfil y especialidad. */
async function modelosPorFila(db: Tx | typeof prisma, filas: { sigla: string; perfilPou: string; especialidadPou: string }[]) {
  const claves = new Set(filas.map((f) => claveFila(f.sigla, f.perfilPou, f.especialidadPou)))
  const pe = new Set(filas.map((f) => `${normClave(f.perfilPou)}|${normClave(f.especialidadPou)}`))
  if (claves.size === 0) return new Map<string, Modelo>()
  const rows = await db.$queryRawUnsafe<{ codigo: string; sigla: string; perfil: string; especialidad: string }[]>(
    `SELECT g.codigo, g.sigla, g.perfil, g.especialidad FROM (${SQL_CARGOS_POU_DIM}) g WHERE g.codigo !~ '-TTR$' ORDER BY g.codigo DESC`,
  )
  const elegidos = new Map<string, string>()
  const porPerfil = new Map<string, string>()
  for (const r of rows) {
    const k = claveFila(r.sigla, r.perfil, r.especialidad)
    const kp = `${normClave(r.perfil)}|${normClave(r.especialidad)}`
    if (claves.has(k) && !elegidos.has(k)) elegidos.set(k, r.codigo)
    if (pe.has(kp) && !porPerfil.has(kp)) porPerfil.set(kp, r.codigo)
  }
  const codigos = new Set<string>()
  const codigoDe = new Map<string, string>()
  for (const f of filas) {
    const k = claveFila(f.sigla, f.perfilPou, f.especialidadPou)
    const c = elegidos.get(k) ?? porPerfil.get(`${normClave(f.perfilPou)}|${normClave(f.especialidadPou)}`)
    if (c) { codigoDe.set(k, c); codigos.add(c) }
  }
  const cargos = await db.dimCargos.findMany({
    where: { codigoCargo: { in: [...codigos] } },
    select: { codigoCargo: true, codigoRegistro: true, tipoCargoid: true, especialidadId: true, literalPuestoLegacy: true, especialidadLegacy: true },
  })
  const porCodigo = new Map(cargos.map((c) => [c.codigoCargo, c]))
  const out = new Map<string, Modelo>()
  for (const [k, c] of codigoDe) {
    const m = porCodigo.get(c)
    if (m) out.set(k, { prefijo: prefijoDe(c), codigoRegistro: m.codigoRegistro, tipoCargoid: m.tipoCargoid, especialidadId: m.especialidadId, literalPuestoLegacy: m.literalPuestoLegacy, especialidadLegacy: m.especialidadLegacy })
  }
  return out
}

/** Fila de la norma semanal (dim_pou_ocupacion) para vincular el cargo (dim_cargos.pou_id). */
async function pouIdsPorFila(db: Tx | typeof prisma) {
  const filas = await db.dimPouOcupacion.findMany({ select: { id: true, sigla: true, perfil: true, especialidad: true } })
  return new Map(filas.map((f) => [claveFila(f.sigla, f.perfil, f.especialidad), f.id]))
}

/** Datos de catálogo de la solicitud «Pasar POU a POF» (mismo criterio que GET dim-incidencias/cargos?universo=pou). */
async function itemsPasajePof(codigos: string[], expediente: string | null): Promise<CreateSolicitudAltaBody[]> {
  if (codigos.length === 0) return []
  const cargos = await prisma.dimCargos.findMany({
    where: { codigoCargo: { in: codigos } },
    select: { codigoCargo: true, efector: true, codigoRegistro: true, literalPuestoLegacy: true, dimTipoCargo: { select: { nombre: true } } },
  })
  const [hospitales, crs] = await Promise.all([
    prisma.hospital.findMany({ where: { sigla: { in: cargos.map((c) => c.efector ?? '').filter(Boolean) } }, select: { id: true, sigla: true } }),
    prisma.codigoRegistro.findMany({ where: { codigo: { in: cargos.map((c) => c.codigoRegistro ?? '').filter(Boolean) } }, select: { id: true, codigo: true, escalafonId: true } }),
  ])
  const puestos = await prisma.puestoCargo.findMany({
    where: { escalafonId: { in: crs.map((c) => c.escalafonId) } },
    select: { id: true, escalafonId: true, nombre: true, modalidad: true },
  })
  const norm = (t: string | null | undefined) => (t ?? '').trim().toLowerCase()
  const faltan: string[] = []
  const items = cargos.map((c) => {
    const hospitalId = hospitales.find((h) => h.sigla.toUpperCase() === (c.efector ?? '').toUpperCase())?.id
    const cr = crs.find((x) => x.codigo === c.codigoRegistro)
    const nombre = c.dimTipoCargo?.nombre ?? c.literalPuestoLegacy
    const candidatos = cr ? puestos.filter((p) => p.escalafonId === cr.escalafonId && norm(p.nombre) === norm(nombre)) : []
    const puesto = candidatos.find((p) => p.modalidad === 'pou') ?? candidatos[0]
    if (!hospitalId || !cr || !puesto) { faltan.push(c.codigoCargo); return null }
    return {
      hospitalId, escalafonId: cr.escalafonId, codigoRegistroId: cr.id, puestoCargoId: puesto.id,
      expediente: expediente ?? undefined, cantidad: 1, observaciones: `pou_a_pof:${c.codigoCargo}`,
    } satisfies CreateSolicitudAltaBody
  })
  if (faltan.length) throw AppError.conflict(`No se puede armar la solicitud de pasaje a POF de: ${faltan.join(', ')} (hospital, carrera o puesto sin catálogo)`)
  return items.filter((i): i is NonNullable<typeof i> => !!i)
}

export interface ResultadoResolucion {
  version: { id: string; numero: number; estado: string; resolucion: string | null }
  cargosCreados: string[]
  cargosNoVigentes: string[]
  transferidos: { codigo: string; codigoFinal: string; conservaCodigo: boolean }[]
  solicitudesPof: number
  avisos: string[]
}

export async function cargarResolucionService(id: string, body: CargarResolucionBody, usuarioId: string): Promise<ResultadoResolucion> {
  const v = await prisma.dimPouNormaVersion.findUnique({ where: { id }, include: { acciones: true } })
  if (!v) throw AppError.notFound('Versión de la norma POU no encontrada')
  if (v.estado !== 'en_autorizacion') throw AppError.badRequest('Solo se carga la resolución de una modificación en proceso de autorización')
  const vigente = await prisma.dimPouNormaVersion.findFirst({ where: { estado: 'vigente' }, select: { id: true, numero: true } })
  if (!vigente || vigente.id !== v.baseVersionId) {
    throw AppError.conflict('La modificación se armó sobre otra versión de la norma: anulala y volvé a armarla sobre la vigente')
  }
  const pendientes = v.acciones.filter((a) => !a.aplicadoAt)

  // Los cargos elegidos tienen que seguir vigentes (pudieron cambiar desde que se guardó).
  const codigos = pendientes.flatMap((a) => (a.codigoCargo ? [a.codigoCargo] : []))
  const vivos = new Set((await prisma.dimCargos.findMany({
    where: { codigoCargo: { in: codigos }, estado: { not: DIM_CARGO_ESTADO.NO_VIGENTE } }, select: { codigoCargo: true },
  })).map((c) => c.codigoCargo))
  const muertos = codigos.filter((c) => !vivos.has(c))
  if (muertos.length) throw AppError.conflict(`Estos cargos ya no están vigentes: ${muertos.join(', ')}. Anulá la modificación y volvé a armarla.`)

  // Modelos de las filas destino (altas y transferencias) y solicitudes de pasaje a POF, antes de escribir.
  const destinos = pendientes.filter((a) => a.siglaDestino).map((a) => ({ sigla: a.siglaDestino!, perfilPou: a.perfilPouDestino!, especialidadPou: a.especialidadPouDestino! }))
  const modelos = await modelosPorFila(prisma, destinos)
  const sinModelo = [...new Set(destinos.filter((d) => !modelos.has(claveFila(d.sigla, d.perfilPou, d.especialidadPou)))
    .map((d) => `${d.sigla} · ${d.perfilPou} · ${d.especialidadPou}`))]
  if (sinModelo.length) {
    throw AppError.conflict(`No hay ningún cargo POU de referencia para crear o mover cargos en: ${sinModelo.join('; ')}`)
  }
  const pasajes = pendientes.filter((a) => a.tipo === 'pasaje_pof')
  const itemsPof = await itemsPasajePof(pasajes.map((a) => a.codigoCargo!), v.expediente)
  // Mismas precondiciones que validará la solicitud: si alguna falla no se escribe nada.
  for (const a of pasajes) {
    const origen = await resolverCargoOrigen(prisma, a.codigoCargo!)
    await validarPrecondicionesOperacion(prisma, { operacion: 'pou_a_pof' }, origen, { literalPuesto: origen.literalPuestoLegacy ?? '', especialidad: origen.especialidadLegacy })
  }

  const resultado: ResultadoResolucion = {
    version: { id: v.id, numero: v.numero, estado: 'vigente', resolucion: body.resolucion },
    cargosCreados: [], cargosNoVigentes: [], transferidos: [], solicitudesPof: 0, avisos: [],
  }

  await prisma.$transaction(async (tx) => {
    const pouIds = await pouIdsPorFila(tx)
    for (const a of pendientes) {
      const kDestino = a.siglaDestino ? claveFila(a.siglaDestino, a.perfilPouDestino!, a.especialidadPouDestino!) : null
      const modelo = kDestino ? modelos.get(kDestino)! : null
      const pouId = kDestino ? pouIds.get(kDestino) ?? null : null
      let codigosCreados: string[] = []

      if (a.tipo === 'alta') {
        for (let i = 0; i < a.cantidad; i++) {
          const codigoCargo = await siguienteCodigoCargoDim(modelo!.prefijo, tx)
          await tx.dimCargos.create({
            data: {
              codigoCargo, codigoRegistro: modelo!.codigoRegistro, efector: a.siglaDestino, modalidad: 'POU',
              estado: DIM_CARGO_ESTADO.VIGENTE, subEstado: DIM_CARGO_SUB_ESTADO.VACANTE,
              tipoCargoid: modelo!.tipoCargoid, especialidadId: modelo!.especialidadId,
              literalPuestoLegacy: modelo!.literalPuestoLegacy, especialidadLegacy: modelo!.especialidadLegacy, pouId,
            },
          })
          codigosCreados.push(codigoCargo)
        }
        resultado.cargosCreados.push(...codigosCreados)
      } else if (a.tipo === 'baja') {
        await darDeBajaTx(tx, a.codigoCargo!)
        resultado.cargosNoVigentes.push(a.codigoCargo!)
      } else if (a.tipo === 'transferencia') {
        const codigo = a.codigoCargo!
        const datosDestino = {
          efector: a.siglaDestino, tipoCargoid: modelo!.tipoCargoid, especialidadId: modelo!.especialidadId,
          literalPuestoLegacy: modelo!.literalPuestoLegacy, especialidadLegacy: modelo!.especialidadLegacy, pouId,
        }
        if (prefijoDe(codigo) === modelo!.prefijo) {
          await tx.dimCargos.update({ where: { codigoCargo: codigo }, data: datosDestino })
          resultado.transferidos.push({ codigo, codigoFinal: codigo, conservaCodigo: true })
        } else {
          const actual = await tx.dimCargos.findUniqueOrThrow({ where: { codigoCargo: codigo }, select: { subEstado: true } })
          const nuevo = await siguienteCodigoCargoDim(modelo!.prefijo, tx)
          await tx.dimCargos.create({
            data: { codigoCargo: nuevo, codigoRegistro: modelo!.codigoRegistro, modalidad: 'POU', estado: DIM_CARGO_ESTADO.VIGENTE, subEstado: actual.subEstado, ...datosDestino },
          })
          await tx.dimActividadHechos.updateMany({ where: { codigoCargo: codigo, fechaHasta: null }, data: { codigoCargo: nuevo } })
          await darDeBajaTx(tx, codigo)
          codigosCreados = [nuevo]
          resultado.transferidos.push({ codigo, codigoFinal: nuevo, conservaCodigo: false })
        }
      }
      if (a.tipo !== 'pasaje_pof') {
        await tx.dimPouNormaAccion.update({ where: { id: a.id }, data: { aplicadoAt: new Date(), codigosCreados } })
      }
    }
    await tx.dimPouNormaVersion.update({ where: { id: vigente.id }, data: { estado: 'reemplazada' } })
    await tx.dimPouNormaVersion.update({
      where: { id: v.id },
      data: {
        estado: 'vigente', resolucion: body.resolucion, resolucionGedo: body.resolucionGedo ?? null, anexoIf: body.anexoIf ?? null,
        fechaResolucion: new Date(body.fechaResolucion), vigenteDesde: new Date(body.vigenteDesde ?? body.fechaResolucion),
      },
    })
  }, { timeout: 180_000, maxWait: 20_000 })

  // Pasajes a POF: solicitud pendiente por cargo; siguen el circuito de autorización de Alta de cargos.
  if (itemsPof.length) {
    try {
      await createSolicitudesAltaBatchService({ items: itemsPof }, usuarioId)
      await prisma.dimPouNormaAccion.updateMany({ where: { id: { in: pasajes.map((a) => a.id) } }, data: { aplicadoAt: new Date() } })
      resultado.solicitudesPof = itemsPof.length
    } catch (e) {
      resultado.avisos.push(`La norma quedó vigente, pero no se pudieron crear las solicitudes de pasaje a POF: ${(e as Error).message}`)
    }
  }
  return resultado
}
