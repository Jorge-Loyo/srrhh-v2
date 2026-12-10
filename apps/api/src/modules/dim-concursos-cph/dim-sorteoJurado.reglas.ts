// Reglas del sorteo de jurado CPH sobre dim_* (Etapa 2).
// Port de las reglas de concursos-cph/sorteoJurado.service.ts (módulo legacy, que no se importa ni se toca).
//
// El candidato debe tener la MISMA PROFESIÓN (escalafón) que el cargo a concursar y CARGO ACTIVO.
// Director y Subdirector quedan excluidos de cualquier jurado.
//   Descentralizado, cargo POF (planta):
//     R1 mismo hospital + conducción + especialidad | R2 mismo hospital + antigüedad | R3 sistema + conducción + especialidad
//   Descentralizado, cargo POU (guardia):
//     R1 hospital + jefe de guardia + esp. | R2 hospital + jefe de planta + esp. | R3 hospital + antigüedad + esp. | R4 sistema + antigüedad + esp.
//   Centralizado o cargo a concursar de conducción: regla única, conducción + especialidad en todo el sistema.
// El sorteo es aleatorio con semilla (reproducible/auditable).
import { prisma } from '../../shared/prisma.js'

// ── RNG determinista (mulberry32) sembrado con un hash de la semilla ─────────
// No usamos Math.random() para que el sorteo sea reproducible dado la semilla
// guardada en el acta (requisito de auditoría).
export function hashSemilla(seed: string): number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Fisher–Yates con RNG sembrado
export function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Normaliza especialidades para comparar (sin acentos, minúsculas, trim). Se
// descarta lo que está entre paréntesis: los cargos legacy guardan la
// especialidad como "Clinica Medica (Medicina Interna)" mientras el padrón de
// personas usa la forma base "Clínica Médica"; comparamos por la base para que
// hagan match. No se modifican los datos, solo la comparación.
export function norm(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '') // quita "(...)" (subespecialidad/aclaración)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// codigoJefaturas no nulo/vacío/'0' ⇒ cargo de conducción (misma convención
// que organigrama.service.ts y cadena-mando.service.ts).
export function esConduccion(codigoJefaturas: string | null): boolean {
  return !!codigoJefaturas && codigoJefaturas.trim() !== '' && codigoJefaturas.trim() !== '0'
}

export function aniosDesde(fecha: Date | null, hoy: Date): number | null {
  if (!fecha) return null
  const ms = hoy.getTime() - fecha.getTime()
  if (ms < 0) return 0
  return Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000))
}

// Modalidad del cargo (guardia = POU, planta = POF), determinada por
// el literal del puesto — mismo criterio que codigoCargo.ts.
export type ModalidadCargo = 'pou' | 'pof'

export function modalidadDeCargo(literalPuesto: string | null): ModalidadCargo {
  const u = norm(literalPuesto)
  return u.includes('pou') || u.includes('guardia') ? 'pou' : 'pof'
}

// Reglas de elegibilidad en orden de prioridad (cascada), distintas según la
// modalidad del cargo a concursar (ver comentario de cabecera). Todas exigen
// la MISMA PROFESIÓN (escalafón) y CARGO ACTIVO — eso ya lo garantiza la
// query. Se acumula por regla hasta juntar al menos N candidatos (total de
// jurados); si una regla ya alcanza N, no se baja a la siguiente.
export type ReglaJurado = 1 | 2 | 3 | 4
export const REGLAS_POF: ReglaJurado[] = [1, 2, 3]
export const REGLAS_POU: ReglaJurado[] = [1, 2, 3, 4]
// Concurso centralizado: una sola regla, sin cascada — ver comentario de
// cabecera del archivo.
export const REGLAS_CENTRALIZADO: ReglaJurado[] = [1]

// Candidato normalizado a jurado (una persona con su ocupación activa relevante).
export interface Candidato {
  personaId: string
  apellidoNombre: string
  cuil: string
  hospitalId: string | null
  hospitalNombre: string | null
  puesto: string | null
  reparticion: string | null
  especialidad: string | null
  esMismoHospital: boolean
  cumpleEspecialidad: boolean
  esConduccion: boolean
  antiguedadAnios: number | null
  // Regla de mayor prioridad que cumple (null = no cumple ninguna → descartado).
  regla: ReglaJurado | null
}

export interface MiembroElegido extends Candidato {
  rol: 'titular' | 'suplente'
  orden: number
  ambito: 'hospital' | 'sistema'
  reglaAplicada: ReglaJurado
}

// Trae los candidatos elegibles: personas con ocupación activa (hasta=null) en
// un cargo del MISMO escalafón que el cargo a concursar. Excluye a la persona
// que se está por designar / que salió de baja en este concurso (si aplica).
export async function obtenerCandidatos(params: {
  escalafonId: string
  hospitalIdConcurso: string
  // null cuando el concurso es centralizado — ahí no aplica la distinción
  // POF/POU, hay una sola regla (ver clasificar()).
  modalidadConcurso: ModalidadCargo | null
  // Especialidad del concurso + hasta 2 adicionales que también cuentan como
  // "cumple especialidad" — amplía el pool de jurados elegibles.
  especialidadesConcurso: (string | null)[]
  antiguedadMinimaAnios: number
  excluirPersonaIds: string[]
}): Promise<Candidato[]> {
  const hoy = new Date()
  const especNormSet = new Set(
    params.especialidadesConcurso.map((e) => norm(e)).filter((e) => e !== ''),
  )

  // Determina la regla de mayor prioridad que cumple un candidato (o null).
  // La especialidad es obligatoria en TODAS las reglas salvo Regla 2 de un
  // cargo POF (mismo hospital + antigüedad, especialidad opcional ahí).
  const clasificar = (
    esMismoHospital: boolean,
    conduccion: boolean,
    esGuardiaCandidato: boolean,
    cumpleAntiguedad: boolean,
    cumpleEsp: boolean,
  ): ReglaJurado | null => {
    // Concurso centralizado: regla única, sin prioridad de hospital — el
    // pool es directamente todo el sistema de salud.
    if (params.modalidadConcurso === null) {
      if (conduccion && cumpleEsp) return 1 // conducción + especialidad, cualquier hospital
      return null
    }
    if (params.modalidadConcurso === 'pof') {
      if (esMismoHospital && conduccion && cumpleEsp) return 1 // hospital + conducción + especialidad
      if (esMismoHospital && cumpleAntiguedad) return 2 // hospital + antigüedad (especialidad opcional)
      if (conduccion && cumpleEsp) return 3 // sistema + conducción + especialidad
      return null
    }
    // Cargo POU (guardia)
    if (esMismoHospital && conduccion && esGuardiaCandidato && cumpleEsp) return 1 // jefe de guardia (POU), mismo hospital
    if (esMismoHospital && conduccion && !esGuardiaCandidato && cumpleEsp) return 2 // jefe de planta (POF), mismo hospital
    if (esMismoHospital && cumpleAntiguedad && cumpleEsp) return 3 // antigüedad, mismo hospital
    if (cumpleAntiguedad && cumpleEsp) return 4 // antigüedad, cualquier hospital (sistema)
    return null
  }

  // Ocupaciones activas cuyo cargo pertenece al escalafón requerido.
  const ocupaciones = await prisma.ocupacion.findMany({
    where: {
      hasta: null,
      cargo: { escalafonId: params.escalafonId },
      persona: {
        activo: true,
        ...(params.excluirPersonaIds.length ? { id: { notIn: params.excluirPersonaIds } } : {}),
      },
    },
    select: {
      codigoJefaturas: true,
      persona: {
        select: {
          id: true,
          apellidoNombre: true,
          cuil: true,
          antiguedadDesde: true,
          especialidadCph: true,
        },
      },
      cargo: {
        select: {
          hospitalId: true,
          literalPuesto: true,
          descripcionRepa: true,
          hospital: { select: { nombre: true, sigla: true } },
        },
      },
    },
  })

  // Una persona puede tener más de una ocupación activa — nos quedamos con la
  // "mejor" para el jurado: preferimos misma unidad organizativa y conducción.
  const porPersona = new Map<string, Candidato>()

  for (const o of ocupaciones) {
    // Director y Subdirector no pueden integrar ningún jurado — se descarta
    // esta ocupación como fuente de candidato aunque la persona sí sea
    // elegible por otro cargo activo que tenga (caso poco común pero posible).
    if (norm(o.cargo.literalPuesto).includes('director')) continue

    const p = o.persona
    // S21-6: la especialidad del candidato al jurado es la especialidad PROPIA de
    // la persona (especialidadCph, canónica y resincronizada cada snapshot), no la
    // del cargo actual. Se eliminó el fallback a especialidadPrincipal (columna
    // write-once/stale que se está deprecando — ver S21-5).
    const especialidadPersona = p.especialidadCph
    const conduccion = esConduccion(o.codigoJefaturas)
    const esGuardiaCandidato = modalidadDeCargo(o.cargo.literalPuesto) === 'pou'
    const antiguedad = aniosDesde(p.antiguedadDesde, hoy)
    const cumpleAntiguedad = antiguedad != null && antiguedad >= params.antiguedadMinimaAnios
    const esMismoHospital = o.cargo.hospitalId === params.hospitalIdConcurso
    const cumpleEspecialidad = especNormSet.size > 0 && especNormSet.has(norm(especialidadPersona))

    const cand: Candidato = {
      personaId: p.id,
      apellidoNombre: p.apellidoNombre,
      cuil: p.cuil,
      hospitalId: o.cargo.hospitalId,
      hospitalNombre: o.cargo.hospital?.nombre ?? o.cargo.hospital?.sigla ?? null,
      puesto: o.cargo.literalPuesto,
      reparticion: o.cargo.descripcionRepa,
      especialidad: especialidadPersona,
      esMismoHospital,
      cumpleEspecialidad,
      esConduccion: conduccion,
      antiguedadAnios: antiguedad,
      regla: clasificar(
        esMismoHospital,
        conduccion,
        esGuardiaCandidato,
        cumpleAntiguedad,
        cumpleEspecialidad,
      ),
    }

    const previo = porPersona.get(p.id)
    if (!previo) {
      porPersona.set(p.id, cand)
      continue
    }
    // Una persona puede tener varias ocupaciones activas — nos quedamos con la
    // que la ubique en la regla de MAYOR prioridad (número de regla más bajo).
    const rank = (c: Candidato) => c.regla ?? 99
    if (rank(cand) < rank(previo)) porPersona.set(p.id, cand)
  }

  // Solo los que cumplen alguna regla (la profesión ya está garantizada por el
  // filtro de escalafón).
  return [...porPersona.values()].filter(
    (c): c is Candidato & { regla: ReglaJurado } => c.regla != null,
  )
}

// Arma el pool de sorteo aplicando la CASCADA de reglas (el orden depende de
// la modalidad del cargo — ver REGLAS_POF/REGLAS_POU): acumula candidatos de
// la primera regla; si no llega a `total`, agrega la siguiente, y así. En
// cuanto una regla completa `total`, corta (no baja a la siguiente). Devuelve
// el pool acumulado y la última regla utilizada.
export function armarPoolCascada(
  candidatos: Candidato[],
  total: number,
  reglasOrden: ReglaJurado[],
): { pool: Candidato[]; reglaUsada: ReglaJurado; porRegla: Record<ReglaJurado, number> } {
  const porRegla = Object.fromEntries(
    reglasOrden.map((r) => [r, candidatos.filter((c) => c.regla === r).length]),
  ) as Record<ReglaJurado, number>
  const pool: Candidato[] = []
  let reglaUsada: ReglaJurado = reglasOrden[0]!
  for (const regla of reglasOrden) {
    reglaUsada = regla
    // Se agrega el nivel COMPLETO (no se corta a mitad de regla) para que la
    // priorización por especialidad dentro de cada regla — que hace
    // sortearJurado — tenga todos los candidatos del nivel disponibles.
    pool.push(...candidatos.filter((c) => c.regla === regla))
    if (pool.length >= total) break
  }
  return { pool, reglaUsada, porRegla }
}

// Sortea `total` miembros del pool RESPETANDO LA PRIORIDAD por regla: primero
// se llena con candidatos de la primera regla de `reglasOrden`, luego la
// siguiente, etc.; solo se baja de regla para completar los cupos faltantes.
// Dentro de cada regla se prioriza a los que cumplen la especialidad del
// concurso, y entre iguales el orden es aleatorio (sembrado, auditable). Los
// primeros `cantTitulares` son titulares.
export function sortearJurado(
  pool: Candidato[],
  cantTitulares: number,
  cantSuplentes: number,
  rng: () => number,
  reglasOrden: ReglaJurado[],
  // Solo conducción: intentar que el 1er titular y el 1er suplente sean del
  // mismo hospital del cargo a concursar, si hay candidatos de ese hospital.
  preferirHospital = false,
): MiembroElegido[] {
  const total = cantTitulares + cantSuplentes
  // Orden de selección: por regla (según `reglasOrden`); dentro de la regla,
  // especialidad primero; entre los que empatan, aleatorio sembrado.
  const priorizado: Candidato[] = []
  for (const regla of reglasOrden) {
    const delNivel = pool.filter((c) => c.regla === regla)
    const conEsp = shuffle(
      delNivel.filter((c) => c.cumpleEspecialidad),
      rng,
    )
    const sinEsp = shuffle(
      delNivel.filter((c) => !c.cumpleEspecialidad),
      rng,
    )
    priorizado.push(...conEsp, ...sinEsp)
  }

  // Preferencia de hospital (conducción): reserva el primer cupo de titular y
  // el primero de suplente para candidatos del mismo hospital, si existen. El
  // resto conserva el orden priorizado. Si no hay del hospital, no bloquea:
  // los cupos se llenan con el sistema como siempre.
  let sorteados: Candidato[]
  if (preferirHospital) {
    const delHospital = priorizado.filter((c) => c.esMismoHospital)
    const restoOrdenado = [...priorizado] // mismo orden priorizado
    const usados = new Set<string>()

    const titularHospital = delHospital[0]
    if (titularHospital) usados.add(titularHospital.personaId)
    const suplenteHospital = delHospital.find((c) => !usados.has(c.personaId))
    if (suplenteHospital) usados.add(suplenteHospital.personaId)

    const relleno = restoOrdenado.filter((c) => !usados.has(c.personaId))

    // Titulares: 1° el del hospital (si hay) + relleno hasta cantTitulares.
    const titulares: Candidato[] = []
    if (titularHospital) titulares.push(titularHospital)
    while (titulares.length < cantTitulares && relleno.length) titulares.push(relleno.shift()!)

    // Suplentes: 1° el del hospital (si hay) + relleno hasta cantSuplentes.
    const suplentes: Candidato[] = []
    if (suplenteHospital) suplentes.push(suplenteHospital)
    while (suplentes.length < cantSuplentes && relleno.length) suplentes.push(relleno.shift()!)

    sorteados = [...titulares, ...suplentes]
  } else {
    sorteados = priorizado.slice(0, total)
  }
  return sorteados.map((c, i) => {
    const esTitular = i < cantTitulares
    const rol: 'titular' | 'suplente' = esTitular ? 'titular' : 'suplente'
    const orden = esTitular ? i + 1 : i - cantTitulares + 1
    return {
      ...c,
      rol,
      orden,
      ambito: c.esMismoHospital ? 'hospital' : 'sistema',
      reglaAplicada: (c.regla ?? reglasOrden[reglasOrden.length - 1]!) as ReglaJurado,
    }
  })
}

