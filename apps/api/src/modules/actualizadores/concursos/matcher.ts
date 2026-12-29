// Matching puro entre filas del Excel y concursos ya cargados de la BD.
import { normExpediente, normTexto } from '../../../dominio/actualizadores/normalizar.js'
import type { ConcursoExistente, FilaConcursoNormalizada, ResultadoMatch } from '../../../dominio/actualizadores/tipos.js'

/**
 * Expediente que sirve para identificar: forma AAAA-número. Textos como "CARGO POU" o "EX A APROBACION"
 * que se cargaron en las columnas de expediente no identifican nada y se tratan como vacíos.
 */
function eeReal(v: unknown): string | null {
  const e = normExpediente(v)
  // Expedientes (AAAA-número) y resoluciones (RESOL/953/SSGRH/2026) tienen números; los textos de relleno no.
  return e && /\d{3,}/.test(e) ? e : null
}

function agregar(m: Map<string, ConcursoExistente[]>, k: string | null, c: ConcursoExistente): void {
  if (k === null) return
  const l = m.get(k)
  if (l) l.push(c)
  else m.set(k, [c])
}

const claveBaja = (idSial: unknown, eeBaja: unknown): string | null => {
  const id = normTexto(idSial)
  const ee = eeReal(eeBaja)
  return id && ee ? `${id}|${ee}` : null
}
const clavePar = (eeBaja: unknown, eeConcurso: unknown): string | null => {
  const b = eeReal(eeBaja)
  const c = eeReal(eeConcurso)
  return b || c ? `${b ?? ''}|${c ?? ''}` : null
}

/** Clave (en el archivo) con la que se detectan repetidos y se busca en la BD. */
export function claveFila(f: FilaConcursoNormalizada): string | null {
  if (f.origen === 'ceetps') return clavePar(f.eeBaja, f.eeConcurso)
  if (eeReal(f.eeConcurso)) return `ee:${eeReal(f.eeConcurso)}`
  const b = claveBaja(f.idSialRolBaja, f.eeBaja)
  if (b) return `baja:${b}`
  const cod = normTexto(f.codigoSeguimiento)
  return cod ? `cod:${cod.toUpperCase()}` : null
}

function unico(l: ConcursoExistente[] | undefined, clave: string): ResultadoMatch | null {
  if (!l || l.length === 0) return null
  if (l.length > 1) return { estado: 'ambiguo', concursoId: null, clave, motivo: 'varias coincidencias en la base' }
  return { estado: 'existente', concursoId: l[0].id, clave }
}

/**
 * Resuelve cada fila (misma posición que `filas`) contra los concursos existentes del mismo origen.
 * - CPH: EE concurso; si no hay coincidencia, (CARGO BAJA + EE BAJA) y luego código CPH-G/P contra
 *   codigo_cargo, ambos solo contra concursos de la BD sin EE concurso.
 * - CEETPS: par (EX BAJA, EXPEDIENTE CONCURSO); si la BD tiene el par con EE concurso vacío, se
 *   completa por EX BAJA.
 * - Ambos, último recurso: el código de cargo de la fila (seguimiento o mapeo/actividad) contra un concurso
 *   abierto de la BD sin EE concurso real. No puede haber dos concursos abiertos con el mismo cargo.
 * - Textos que no son expedientes ("CARGO POU", "EX A APROBACION") no identifican: se tratan como vacíos.
 * - Clave repetida en el archivo o varias coincidencias en la BD => 'ambiguo' (no se aplica).
 */
export function resolverFilas(filas: FilaConcursoNormalizada[], existentes: ConcursoExistente[]): ResultadoMatch[] {
  const porEe = new Map<string, ConcursoExistente[]>()
  const porBaja = new Map<string, ConcursoExistente[]>()
  const porCodigo = new Map<string, ConcursoExistente[]>()
  const porPar = new Map<string, ConcursoExistente[]>()
  const porEeBajaSinConcurso = new Map<string, ConcursoExistente[]>()
  const abiertoPorCodigo = new Map<string, ConcursoExistente[]>()
  for (const c of existentes) {
    const ee = eeReal(c.eeConcurso)
    if (c.tipo === 'cph') {
      agregar(porEe, ee ? `cph:${ee}` : null, c)
      if (!ee) agregar(porBaja, claveBaja(c.idSialRolBaja, c.eeBaja), c)
    } else {
      agregar(porPar, clavePar(c.eeBaja, c.eeConcurso), c)
      const b = eeReal(c.eeBaja)
      if (!ee && b) agregar(porEeBajaSinConcurso, b, c)
    }
    // Último recurso (CPH y CEETPS): concurso abierto sin EE concurso real, por su código de cargo.
    // No puede haber dos concursos abiertos con el mismo cargo.
    const cod = normTexto(c.codigoCargo)
    if (cod && c.estado !== 'finalizado') {
      if (!ee) agregar(porCodigo, `${c.tipo}:${cod.toUpperCase()}`, c)
      agregar(abiertoPorCodigo, cod.toUpperCase(), c)
    }
  }

  const claves = filas.map(claveFila)
  const repeticiones = new Map<string, number>()
  filas.forEach((f, i) => {
    const k = claves[i]
    if (k !== null) repeticiones.set(`${f.origen}:${k}`, (repeticiones.get(`${f.origen}:${k}`) ?? 0) + 1)
  })

  // Código de cargo de la fila: el de seguimiento del Excel o el resuelto por mapeo / actividad.
  const codigosFila = (f: FilaConcursoNormalizada): string[] =>
    [...new Set([normTexto(f.codigoSeguimiento), normTexto(f.cargoDestino), normTexto(f.codigoCargoMapeo)].filter((x): x is string => !!x).map((x) => x.toUpperCase()))]
  const porCodigoFila = (f: FilaConcursoNormalizada): ResultadoMatch | null => {
    for (const cod of codigosFila(f)) {
      const r = unico(porCodigo.get(`${f.origen}:${cod}`), `cod:${cod}`)
      if (r) return r
    }
    return null
  }
  // Una fila nueva no puede abrir un segundo concurso sobre un cargo que ya tiene uno abierto (en la BD ni en el archivo).
  const destinosNuevos = new Set<string>()
  const nuevoOCargoOcupado = (f: FilaConcursoNormalizada, clave: string): ResultadoMatch => {
    const destino = normTexto(f.cargoDestino)?.toUpperCase() ?? null
    const cod = destino ?? normTexto(f.codigoCargoMapeo)?.toUpperCase() ?? normTexto(f.codigoSeguimiento)?.toUpperCase()
    if (cod && abiertoPorCodigo.has(cod)) {
      return { estado: 'ambiguo', concursoId: null, clave, motivo: `el cargo ${cod} ya tiene un concurso abierto con otro expediente` }
    }
    if (destino) {
      if (destinosNuevos.has(destino)) {
        return { estado: 'ambiguo', concursoId: null, clave, motivo: `el cargo ${destino} ya recibe otro concurso nuevo en este archivo` }
      }
      destinosNuevos.add(destino)
    }
    return { estado: 'nuevo', concursoId: null, clave }
  }
  return filas.map((f, i): ResultadoMatch => {
    const clave = claves[i]
    if (clave === null) return { estado: 'ambiguo', concursoId: null, clave: null, motivo: 'sin expediente ni cargo para identificar el concurso' }
    if ((repeticiones.get(`${f.origen}:${clave}`) ?? 0) > 1) {
      return { estado: 'ambiguo', concursoId: null, clave, motivo: 'clave repetida en el archivo' }
    }
    if (f.origen === 'cph') {
      if (eeReal(f.eeConcurso)) {
        const r = unico(porEe.get(`cph:${eeReal(f.eeConcurso)}`), clave)
        if (r) return r
      }
      const b = claveBaja(f.idSialRolBaja, f.eeBaja)
      const rb = b ? unico(porBaja.get(b), clave) : null
      if (rb) return rb
      const rc = porCodigoFila(f)
      if (rc) return rc
      return nuevoOCargoOcupado(f, clave)
    }
    const rp = unico(porPar.get(clave), clave)
    if (rp) return rp
    const b = eeReal(f.eeBaja)
    const rv = b && eeReal(f.eeConcurso) ? unico(porEeBajaSinConcurso.get(b), clave) : null
    if (rv) return rv
    const rc = porCodigoFila(f)
    if (rc) return rc
    return nuevoOCargoOcupado(f, clave)
  })
}
