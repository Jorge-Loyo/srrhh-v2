/** Definición de un formulario de consulta que se responde por link público. */
export type Pregunta =
  | { id: string; tipo: 'corto' | 'parrafo'; texto: string; obligatoria?: boolean; ayuda?: string }
  | { id: string; tipo: 'opcion'; texto: string; opciones: string[]; otro?: boolean; obligatoria?: boolean; ayuda?: string }

export interface Seccion {
  titulo: string
  descripcion?: string
  preguntas: Pregunta[]
  /** La sección admite adjuntar un archivo (uno por respuesta). */
  archivo?: { texto: string }
}

export interface DefinicionFormulario {
  slug: string
  titulo: string
  descripcion: string
  secciones: Seccion[]
}

/** Prefijo con que se guarda el texto de "Otro" de una pregunta de opción. */
export const SUFIJO_OTRO = '__otro'
export const OPCION_OTRO = 'Otro'
