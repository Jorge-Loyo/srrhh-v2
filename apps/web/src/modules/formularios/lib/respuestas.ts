import { OPCION_OTRO, SUFIJO_OTRO, type DefinicionFormulario, type Pregunta } from '../definiciones/tipos'

export type Respuestas = Record<string, string>

/** Texto final de una pregunta: la opción elegida, o el texto de "Otro". */
export function valorRespuesta(p: Pregunta, r: Respuestas): string {
  const v = (r[p.id] ?? '').trim()
  if (p.tipo === 'opcion' && p.otro && v === OPCION_OTRO) {
    const otro = (r[p.id + SUFIJO_OTRO] ?? '').trim()
    return otro ? `Otro: ${otro}` : ''
  }
  return v
}

export interface Identificacion { nombre: string; fechaRespuesta: string }

/** Errores por id de campo; vacío si se puede enviar. */
export function validarFormulario(def: DefinicionFormulario, ident: Identificacion, r: Respuestas): Record<string, string> {
  const errores: Record<string, string> = {}
  if (ident.nombre.trim().length < 2) errores.nombre = 'Indicá nombre y apellido o equipo'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ident.fechaRespuesta)) errores.fechaRespuesta = 'Indicá la fecha de respuesta'
  for (const s of def.secciones) {
    for (const p of s.preguntas) {
      const v = (r[p.id] ?? '').trim()
      if (p.tipo === 'opcion' && p.otro && v === OPCION_OTRO && !(r[p.id + SUFIJO_OTRO] ?? '').trim()) {
        errores[p.id] = 'Completá el texto de "Otro"'
      } else if (p.obligatoria && !v) {
        errores[p.id] = 'Respuesta obligatoria'
      }
    }
  }
  return errores
}

/** Lo que se envía: solo las preguntas definidas, con "Otro" resuelto. */
export function respuestasParaEnviar(def: DefinicionFormulario, r: Respuestas): Respuestas {
  const out: Respuestas = {}
  for (const s of def.secciones) {
    for (const p of s.preguntas) {
      const v = valorRespuesta(p, r)
      if (v) out[p.id] = v
    }
  }
  return out
}
