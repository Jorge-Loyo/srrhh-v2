import { normalizarTexto } from '@srrhh/normalizacion'

// ── G-J2: validación POU antes de un alta ───────────────────────────────────
// El POU (dim_pou_ocupacion, reemplazado por la carga semanal "ocupacion_pou")
// solo cubre cargos de guardia y jefaturas de unidad/sección. Para esos cargos
// el alta exige una fila POU vigente (sigla + perfil + especialidad); para el
// resto el POU no aplica y no se bloquea. Mismo mapeo literal -> perfil que
// CASE_PERFIL / CASE_ESPECIALIDAD de la comparación.
export const PERFIL_ESPECIALIDAD_GUARDIA: Record<string, { perfil: string; especialidad: string | null }> =
  {
    'especialista en la guardia medico': {
      perfil: 'especialista en la guardia medico',
      especialidad: null,
    },
    'profesional guardia medico': {
      perfil: 'profesional de la guardia medico',
      especialidad: 'sin especialidad',
    },
    'kinesiologo de guardia': { perfil: 'profesional de la salud', especialidad: 'kinesiologo/a' },
    'bioquimico de guardia': { perfil: 'profesional de la salud', especialidad: 'bioquimico/a' },
    'farmaceutico de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'farmaceutico/a',
    },
    'obstetrica de guardia': { perfil: 'profesional de la salud', especialidad: 'obstetrica' },
    'psicologo de guardia': { perfil: 'profesional de la salud', especialidad: 'psicologo/a' },
    'asistente social de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'trabajador/a social',
    },
    'trabajador social de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'trabajador/a social',
    },
    'odontologo de guardia': { perfil: 'profesional de la salud', especialidad: 'odontologo/a' },
    'bacteriologo de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'bacteriologo/a',
    },
    'fonoaudiologo de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'fonoaudiologia',
    },
    'terapista ocupacional de guardia': {
      perfil: 'profesional de la salud',
      especialidad: 'terapia ocupacional',
    },
  }

/** Perfil/especialidad POU de un cargo, o null si el cargo no es de guardia/jefatura (POU no aplica). */
export function perfilEspecialidadPou(
  literalPuesto: string | null | undefined,
  especialidad: string | null | undefined,
): { perfil: string; especialidad: string } | null {
  const lit = normalizarTexto(literalPuesto ?? '')
  if (!lit) return null
  const guardia = PERFIL_ESPECIALIDAD_GUARDIA[lit]
  if (guardia) {
    return {
      perfil: guardia.perfil,
      especialidad: guardia.especialidad ?? (normalizarTexto(especialidad ?? '') || ''),
    }
  }
  if (/^jefe.*unidad/.test(lit)) return { perfil: 'jefe de unidad', especialidad: 'jefe de unidad' }
  if (/^jefe.*seccion/.test(lit))
    return { perfil: 'jefe de seccion', especialidad: 'jefe de seccion' }
  return null
}

