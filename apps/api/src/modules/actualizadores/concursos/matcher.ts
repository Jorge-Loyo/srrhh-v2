// Matching puro entre filas del Excel y concursos ya cargados de la BD.
import { normExpediente, normTexto } from './normalizar.js'
import type { ConcursoExistente, FilaConcursoNormalizada, ResultadoMatch } from './tipos.js'

function agregar(m: Map<string, ConcursoExistente[]>, k: string | null, c: ConcursoExistente): void {
  if (k === null) return
  const l = m.get(k)
  if (l) l.push(c)
  else m.set(k, [c])
}

const claveBaja = (idSial: unknown, eeBaja: unknown): string | null => {
  const id = normTexto(idSial)
  const ee = normExpediente(eeBaja)
  return id && ee ? `${id}|${ee}` : null
}
const clavePar = (eeBaja: unknown, eeConcurso: unknown): string | null => {
  const b = normExpediente(eeBaja)
  const c = normExpediente(eeConcurso)
  return b || c ? `${b ?? ''}|${c ?? ''}` : null
}

/** Clave (en el archivo) con la que se detectan repetidos y se busca en la BD. */
export function claveFila(f: FilaConcursoNormalizada): string | null {
  if (f.origen === 'ceetps') return clavePar(f.eeBaja, f.eeConcurso)
  if (f.eeConcurso) return `ee:${f.eeConcurso}`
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
 * - Clave repetida en el archivo o varias coincidencias en la BD => 'ambiguo' (no se aplica).
 */
export function resolverFilas(filas: FilaConcursoNormalizada[], existentes: ConcursoExistente[]): ResultadoMatch[] {
  const porEe = new Map<string, ConcursoExistente[]>()
  const porBaja = new Map<string, ConcursoExistente[]>()
  const porCodigo = new Map<string, ConcursoExistente[]>()
  const porPar = new Map<string, ConcursoExistente[]>()
  const porEeBajaSinConcurso = new Map<string, ConcursoExistente[]>()
  for (const c of existentes) {
    const ee = normExpediente(c.eeConcurso)
    if (c.tipo === 'cph') {
      agregar(porEe, ee ? `cph:${ee}` : null, c)
      if (!ee) {
        agregar(porBaja, claveBaja(c.idSialRolBaja, c.eeBaja), c)
        const cod = normTexto(c.codigoCargo)
        agregar(porCodigo, cod ? cod.toUpperCase() : null, c)
      }
    } else {
      agregar(porPar, clavePar(c.eeBaja, c.eeConcurso), c)
      const b = normExpediente(c.eeBaja)
      if (!ee && b) agregar(porEeBajaSinConcurso, b, c)
    }
  }

  const claves = filas.map(claveFila)
  const repeticiones = new Map<string, number>()
  filas.forEach((f, i) => {
    const k = claves[i]
    if (k !== null) repeticiones.set(`${f.origen}:${k}`, (repeticiones.get(`${f.origen}:${k}`) ?? 0) + 1)
  })

  return filas.map((f, i): ResultadoMatch => {
    const clave = claves[i]
    if (clave === null) return { estado: 'ambiguo', concursoId: null, clave: null, motivo: 'sin expediente ni cargo para identificar el concurso' }
    if ((repeticiones.get(`${f.origen}:${clave}`) ?? 0) > 1) {
      return { estado: 'ambiguo', concursoId: null, clave, motivo: 'clave repetida en el archivo' }
    }
    if (f.origen === 'cph') {
      if (f.eeConcurso) {
        const r = unico(porEe.get(`cph:${f.eeConcurso}`), clave)
        if (r) return r
      }
      const b = claveBaja(f.idSialRolBaja, f.eeBaja)
      const rb = b ? unico(porBaja.get(b), clave) : null
      if (rb) return rb
      const cod = normTexto(f.codigoSeguimiento)
      const rc = cod ? unico(porCodigo.get(cod.toUpperCase()), clave) : null
      if (rc) return rc
      return { estado: 'nuevo', concursoId: null, clave }
    }
    const rp = unico(porPar.get(clave), clave)
    if (rp) return rp
    const b = normExpediente(f.eeBaja)
    const rv = b && f.eeConcurso ? unico(porEeBajaSinConcurso.get(b), clave) : null
    if (rv) return rv
    return { estado: 'nuevo', concursoId: null, clave }
  })
}
