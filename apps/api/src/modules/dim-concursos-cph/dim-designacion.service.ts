// Etapa 5 (designación) del wizard CPH dim: validación contra el padrón y persona designada.
// Port de getDesignacionEstadoService / getPersonaDesignadaService del legacy (concursos-cph.service.ts)
// sobre dim_concurso_cph; el legacy no se importa.
import type { Prisma } from '@prisma/client'
import type { EstadoValidacionDesignacion } from '@srrhh/types'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { crearNotificacion } from '../notificaciones/notificaciones.service.js'
import { especialidadSialReal } from '../padron/resolverPuestoCargo.js'
const normEsp = (s: string | null | undefined): string =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
// ¿El concurso EXIGE una especialidad concreta? Reutiliza el helper canónico
// `especialidadSialReal`, que descarta los placeholders de "sin dato" ("SIN
// ESPECIALIDAD", "(sin especificar)", "s/e"…) y los valores vacíos/null,
// tratándolos EXACTAMENTE igual que vacío (misma decisión de negocio que el
// import del padrón). Si devuelve null, la especialidad NO se usa como criterio
// de bloqueo: alcanza con que coincida la carrera.
export function especialidadConcursoExigida(espConcurso: string | null | undefined): boolean {
  return especialidadSialReal(espConcurso ?? null) != null
}
// Lógica pura de coincidencia de especialidad entre el concurso y un rol del
// padrón. Extraída para poder testearla aislada (ver concursos-cph.validacion.test.ts):
//  - Si el concurso NO exige especialidad concreta (null/vacío/placeholder "sin
//    especialidad") → true: no bloquea por especialidad.
//  - Si SÍ exige una especialidad concreta → se mantiene EXACTAMENTE el
//    comportamiento previo: match (normEsp) contra la especialidad del rol o
//    contra especialidadCph de la persona.
export function especialidadCoincide(
  espConcurso: string | null | undefined,
  espOcupacion: string | null | undefined,
  espPersonaCph: string | null | undefined,
): boolean {
  if (!especialidadConcursoExigida(espConcurso)) return true
  const eNorm = normEsp(espConcurso)
  return (
    (!!espOcupacion && normEsp(espOcupacion) === eNorm) ||
    (!!espPersonaCph && normEsp(espPersonaCph) === eNorm)
  )
}
export async function getDimDesignacionEstadoService(id: string) {
  const concurso = await prisma.dimConcursoCph.findUnique({
    where: { concursoId: id },
    select: {
      concursoId: true,
      personaDesignadaId: true,
      inscriptoReservadoId: true,
      especialidadSolicitada: true,
      cargoSial: true,
      validado: true,
      // Escalafón del concurso: preferimos el solicitado; fallback al del cargo (P7).
      codigoRegistroSolicitado: { select: { escalafon: { select: { id: true, nombre: true } } } },
      concurso: { select: { codigoCargo: true } },
      inscriptoReservado: { select: { cuil: true, apellido: true, nombre: true } },
    },
  })
  if (!concurso) throw AppError.notFound('Concurso CPH no encontrado')
  let escalafonConcurso = concurso.codigoRegistroSolicitado?.escalafon ?? null
  if (!escalafonConcurso && concurso.concurso.codigoCargo) {
    const cargo = await prisma.cargo.findFirst({
      where: { codigo: concurso.concurso.codigoCargo },
      select: { escalafon: { select: { id: true, nombre: true } } },
    })
    escalafonConcurso = cargo?.escalafon ?? null
  }
  const espConcurso = concurso.especialidadSolicitada
  const concursoInfo = {
    escalafonId: escalafonConcurso?.id ?? null,
    escalafonNombre: escalafonConcurso?.nombre ?? null,
    especialidadSolicitada: espConcurso ?? null,
  }
  // 1) Resolver CUIL y fuente. personaDesignadaId (Etapa 5) tiene prioridad;
  //    si no, el inscripto reservado (Etapa 4).
  const selPersona = {
    id: true,
    cuil: true,
    apellidoNombre: true,
    numeroDoc: true,
    tipoDoc: true,
    fechaNacimiento: true,
    sexo: true,
    especialidadCph: true,
    telefono: true,
    mailLaboral: true,
    mailPersonal: true,
    domicilio: true,
    localidad: true,
    provincia: true,
    antiguedadDesde: true,
    activo: true,
  } as const
  type PersonaRow = Prisma.PersonaGetPayload<{ select: typeof selPersona }>
  let fuente: 'persona_designada' | 'inscripto_reservado' | null = null
  let cuil: string | null = null
  let personaRow: PersonaRow | null = null
  if (concurso.personaDesignadaId) {
    fuente = 'persona_designada'
    personaRow = await prisma.persona.findUnique({
      where: { id: concurso.personaDesignadaId },
      select: selPersona,
    })
    cuil = personaRow?.cuil ?? null
  } else if (concurso.inscriptoReservado?.cuil) {
    fuente = 'inscripto_reservado'
    // El CUIL del inscripto puede venir con guiones; normalizamos a dígitos
    // (personas.cuil son 11 dígitos sin guiones).
    cuil = concurso.inscriptoReservado.cuil.replace(/\D/g, '')
    personaRow = await prisma.persona.findFirst({ where: { cuil }, select: selPersona })
  }
  const persona = personaRow
    ? {
        id: personaRow.id,
        cuil: personaRow.cuil,
        apellidoNombre: personaRow.apellidoNombre,
        numeroDoc: personaRow.numeroDoc,
        tipoDoc: personaRow.tipoDoc,
        fechaNacimiento: personaRow.fechaNacimiento?.toISOString() ?? null,
        sexo: personaRow.sexo,
        // S21-5: especialidad_principal se eliminó como columna. Se completa más
        // abajo (especialidadPrincipalDerivada) con la especialidad del cargo
        // vigente, una vez calculadas las ocupaciones.
        especialidadPrincipal: null as string | null,
        especialidadCph: personaRow.especialidadCph,
        telefono: personaRow.telefono,
        mailLaboral: personaRow.mailLaboral,
        mailPersonal: personaRow.mailPersonal,
        domicilio: personaRow.domicilio,
        localidad: personaRow.localidad,
        provincia: personaRow.provincia,
        antiguedadDesde: personaRow.antiguedadDesde?.toISOString() ?? null,
        activo: personaRow.activo,
      }
    : null
  const existeEnPadron = !!persona
  // 2) Traer ocupaciones de la persona (todas), para determinar vigente/última
  //    y para la validación de carrera+especialidad.
  type OcupRow = {
    idSialRol: string
    situacionRevista: string | null
    fechaBloqueo: Date | null
    desde: Date | null
    hasta: Date | null
    cargoCodigo: string | null
    cargoIdSial: string
    literalPuesto: string | null
    escalafonId: string
    escalafonNombre: string | null
    // especialidad resuelta del catálogo (especialidades_puesto.nombre) con
    // fallback al snapshot especialidad_legacy. especialidadLegacy se conserva
    // aparte solo para auditoría/compatibilidad.
    especialidad: string | null
    especialidadLegacy: string | null
    cargoEstado: string
    hospitalSigla: string | null
  }
  let ocupaciones: OcupRow[] = []
  if (persona) {
    ocupaciones = await prisma.$queryRaw<OcupRow[]>`
      SELECT
        o.id_sial_rol       AS "idSialRol",
        o.situacion_revista AS "situacionRevista",
        o.fecha_bloqueo     AS "fechaBloqueo",
        o.desde,
        o.hasta,
        c.codigo            AS "cargoCodigo",
        c.id_sial           AS "cargoIdSial",
        c.literal_puesto    AS "literalPuesto",
        c.escalafon_id      AS "escalafonId",
        e.nombre            AS "escalafonNombre",
        COALESCE(ep.nombre, c.especialidad_legacy) AS "especialidad",
        c.especialidad_legacy AS "especialidadLegacy",
        c.estado::text      AS "cargoEstado",
        h.sigla             AS "hospitalSigla"
      FROM ocupaciones o
      JOIN cargos c      ON c.id = o.cargo_id
      LEFT JOIN escalafones e ON e.id = c.escalafon_id
      LEFT JOIN especialidades_puesto ep ON ep.id = c.especialidad_puesto_id
      LEFT JOIN hospitales h  ON h.id = c.hospital_id
      WHERE o.persona_id = ${persona.id}::uuid
      ORDER BY (o.hasta IS NULL) DESC, o.desde DESC NULLS LAST, o.hasta DESC NULLS LAST
    `
  }
  const especialidadCoincideOcup = (o: OcupRow): boolean =>
    especialidadCoincide(espConcurso, o.especialidad, persona?.especialidadCph)
  const carreraCoincideOcup = (o: OcupRow): boolean =>
    !!concursoInfo.escalafonId && o.escalafonId === concursoInfo.escalafonId
  const toResumen = (o: OcupRow) => ({
    idSialRol: o.idSialRol,
    cargoCodigo: o.cargoCodigo,
    cargoIdSial: o.cargoIdSial,
    literalPuesto: o.literalPuesto,
    escalafonId: o.escalafonId,
    escalafonNombre: o.escalafonNombre,
    // Valor resuelto del catálogo (con fallback a legacy) + el legacy crudo.
    especialidad: o.especialidad,
    especialidadLegacy: o.especialidadLegacy,
    situacionRevista: o.situacionRevista,
    fechaBloqueo: o.fechaBloqueo ? o.fechaBloqueo.toISOString().slice(0, 10) : null,
    cargoEstado: o.cargoEstado,
    hospitalSigla: o.hospitalSigla,
    desde: o.desde?.toISOString() ?? null,
    hasta: o.hasta?.toISOString() ?? null,
    carreraCoincide: carreraCoincideOcup(o),
    especialidadCoincide: especialidadCoincideOcup(o),
  })
  const vigentes = ocupaciones.filter((o) => o.hasta === null)
  const cerradas = ocupaciones.filter((o) => o.hasta !== null)
  const ocupacionVigente = vigentes[0] ? toResumen(vigentes[0]) : null
  const ultimaOcupacion = !ocupacionVigente && cerradas[0] ? toResumen(cerradas[0]) : null
  // S21-5: completar la "especialidad principal" (del cargo actual) derivándola
  // del cargo vigente —o la última ocupación si no hay vigente— en vez de la
  // columna especialidad_principal eliminada. Mantiene el valor en el shape que
  // consumen los documentos de concurso.
  if (persona) {
    persona.especialidadPrincipal =
      vigentes[0]?.especialidad ?? cerradas[0]?.especialidad ?? null
  }
  // 3) Validación / triangulación. El "Cargo SIAL (alta)" que cargó el usuario
  //    (concurso.cargoSial) es el valor esperado del padrón: no es obligatorio
  //    y puede tener errores, pero si el padrón trae un rol cuyo cargo tiene ese
  //    id SIAL, es la coincidencia exacta (triangulación).
  const cargoSialEsperado = (concurso.cargoSial ?? '').trim()
  const cargoSialCoincideOcup = (o: OcupRow): boolean =>
    !!cargoSialEsperado &&
    (o.cargoIdSial.trim() === cargoSialEsperado ||
      // el id SIAL del rol suele ser "<idSialCargo>-<cuil>-<rol>"
      o.idSialRol.trim().startsWith(`${cargoSialEsperado}-`))
  // Se valida cuando hay un rol vigente que coincide en carrera Y especialidad.
  // Si el usuario cargó el Cargo SIAL esperado, se prioriza el rol cuyo cargo
  // coincide con ese id (triangulación exacta).
  const candidatos = vigentes.filter((o) => carreraCoincideOcup(o) && especialidadCoincideOcup(o))
  const rolValidado =
    candidatos.find((o) => cargoSialCoincideOcup(o)) ?? candidatos[0] ?? undefined
  let estado: EstadoValidacionDesignacion
  let mensaje: string
  if (!persona) {
    estado = 'sin_persona'
    mensaje = 'La persona todavía no aparece en el padrón. A la espera del archivo semanal.'
  } else if (rolValidado) {
    estado = 'validado'
    const matcheaCargo = cargoSialCoincideOcup(rolValidado)
    mensaje = matcheaCargo
      ? `Triangulado con el padrón — el rol ${rolValidado.idSialRol} coincide con el Cargo SIAL esperado, la carrera y la especialidad del concurso.`
      : cargoSialEsperado
        ? `Asignación validada por carrera y especialidad (rol ${rolValidado.idSialRol}). Ojo: el padrón trajo un id SIAL distinto al Cargo SIAL cargado (${cargoSialEsperado}).`
        : `Asignación validada — el rol ${rolValidado.idSialRol} coincide con la carrera y la especialidad del concurso.`
  } else if (vigentes.length > 0) {
    estado = 'rol_no_coincide'
    mensaje =
      'La persona tiene rol(es) en el padrón pero ninguno coincide con la carrera y la especialidad del concurso.'
  } else {
    estado = 'esperando_padron'
    mensaje = 'La persona está en el padrón pero sin un rol que coincida con el concurso todavía.'
  }
  // 4) Persistir validado + notificar (idempotente): solo si recién ahora
  //    quedó validado. `validado` es un flag INDEPENDIENTE del sub-estado del
  //    flujo (un concurso puede estar validado con pasos de Etapa 5 pendientes),
  //    así que NO se recalcula ni se toca subEstado acá.
  if (estado === 'validado' && !concurso.validado) {
    if (!persona) throw new Error('invariante: estado validado requiere persona')
    // updateMany condicionado a validado=false: si dos lecturas concurrentes llegan acá, solo una notifica.
    const { count } = await prisma.dimConcursoCph.updateMany({
      where: { concursoId: id, validado: false },
      data: {
        validado: true,
        validadoAt: new Date(),
        validadoIdSialRol: rolValidado!.idSialRol,
      },
    })
    const cargoCodigo = ocupacionVigente?.cargoCodigo ?? persona.apellidoNombre
    if (count > 0) await crearNotificacion({
      tipo: 'autorizacion_resuelta',
      rolSlug: 'concursales_cph',
      titulo: `Concurso validado — ${cargoCodigo}`,
      mensaje: `${persona.apellidoNombre} aparece en el padrón con el rol ${rolValidado!.idSialRol}, que coincide con la carrera y especialidad del concurso. La asignación quedó validada.`,
      origenTipo: 'dim_concurso',
      origenId: id,
      origenKey: `dim_cph_validado:${id}`,
    })
  }
  const inscripto = concurso.inscriptoReservado
    ? {
        apellido: concurso.inscriptoReservado.apellido,
        nombre: concurso.inscriptoReservado.nombre,
        cuil: concurso.inscriptoReservado.cuil,
      }
    : null
  return {
    fuente,
    cuil,
    existeEnPadron,
    inscripto,
    persona,
    ocupacionVigente,
    ultimaOcupacion,
    concurso: concursoInfo,
    validacion: {
      estado,
      idSialRolValidado: rolValidado?.idSialRol ?? null,
      mensaje,
    },
  }
}
// ─── Persona designada ───────────────────────────────────────────────────────
// Orden: 1) personaDesignadaId (FK directa)
//        2) cargoSial → Cargo.idSial → Ocupacion → Persona  (237 concursos legacy)
//        3) OrdenMeritoIntegrante.designado = true
export async function getDimPersonaDesignadaService(id: string) {
  const concurso = await prisma.dimConcursoCph.findUnique({
    where: { concursoId: id },
    select: { personaDesignadaId: true, cargoSial: true },
  })
  if (!concurso) throw AppError.notFound('Concurso CPH no encontrado')
  const sel = {
    id: true,
    cuil: true,
    apellidoNombre: true,
    numeroDoc: true,
    telefono: true,
    mailLaboral: true,
  } as const
  // 1. FK directa
  if (concurso.personaDesignadaId) {
    const persona = await prisma.persona.findUnique({
      where: { id: concurso.personaDesignadaId },
      select: sel,
    })
    if (persona) return { fuente: 'persona' as const, persona, cargo: null, integrante: null }
  }
  // 2. cargoSial → Cargo.idSial → Ocupacion → Persona
  if (concurso.cargoSial) {
    const cargoNuevo = await prisma.cargo.findFirst({
      where: { idSial: concurso.cargoSial },
      select: {
        id: true,
        idSial: true,
        codigo: true,
        ocupaciones: {
          select: { personaId: true, situacionRevista: true, fechaBloqueo: true },
          orderBy: { desde: 'desc' },
          take: 1,
        },
      },
    })
    const ocup = cargoNuevo?.ocupaciones[0]
    if (ocup?.personaId) {
      const persona = await prisma.persona.findUnique({
        where: { id: ocup.personaId },
        select: sel,
      })
      if (persona)
        return {
          fuente: 'cargo_sial' as const,
          persona,
          cargo: {
            codigo: cargoNuevo!.codigo,
            idSial: cargoNuevo!.idSial,
            situacionRevista: ocup.situacionRevista,
          },
          integrante: null,
        }
    }
  }
  // 3. OrdenMeritoIntegrante designado
  const integrante = await prisma.dimOrdenMeritoIntegranteCph.findFirst({
    where: { concursoDesignadoId: id, designado: true },
    include: {
      persona: { select: sel },
      ordenMerito: { select: { id: true, especialidad: true, fechaPublicacion: true } },
    },
    orderBy: { posicion: 'asc' },
  })
  if (integrante)
    return { fuente: 'orden_merito' as const, persona: integrante.persona, cargo: null, integrante }
  throw AppError.notFound(
    concurso.cargoSial
      ? `El cargo SIAL ${concurso.cargoSial} no tiene persona asignada en el sistema`
      : 'Este concurso no tiene persona designada asignada en el sistema',
  )
}
