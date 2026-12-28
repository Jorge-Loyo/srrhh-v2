// Estructura del Anexo I de la norma POU, igual al IF-2026-35805870-GCABA-DGAYDRH:
// grupos de hospitales → «DOTACIONES DIARIAS» (hospitales sin semanal) y «DOTACIONES DIARIAS Y SEMANALES»
// → una tabla por hospital (PERFIL · ESPECIALIDAD · Dotación Diaria [· Dotación Semanal]) con su total.

export const TITULO_ANEXO = 'ANEXO - PLANTAS ORGANICAS DE URGENCIA (POU) - Hospitales -'

export const ORDEN_GRUPOS = [
  'HOSPITALES GENERALES DE AGUDOS',
  'HOSPITALES GENERALES DE NIÑOS',
  'HOSPITALES DE SALUD MENTAL',
  'HOSPITALES MONOVALENTES',
]

export interface FilaAnexo {
  sigla: string
  grupo: string
  nombreHospital: string
  ordenHospital: number
  perfil: string
  especialidad: string
  dotacionDiaria: number
  dotacionSemanal: number
  orden: number
}

export interface HospitalAnexo {
  sigla: string
  nombre: string
  filas: FilaAnexo[]
  totalDiaria: number
  totalSemanal: number
}

export interface SeccionAnexo {
  titulo: 'DOTACIONES DIARIAS' | 'DOTACIONES DIARIAS Y SEMANALES'
  conSemanal: boolean
  hospitales: HospitalAnexo[]
}

export interface GrupoAnexo {
  grupo: string
  secciones: SeccionAnexo[]
}

export function armarAnexo(filas: FilaAnexo[]): GrupoAnexo[] {
  const porHospital = new Map<string, FilaAnexo[]>()
  for (const f of filas) {
    if (f.dotacionDiaria === 0 && f.dotacionSemanal === 0) continue
    porHospital.set(f.sigla, [...(porHospital.get(f.sigla) ?? []), f])
  }
  const hospitales = [...porHospital.values()]
    .map((fs) => fs.sort((a, b) => a.orden - b.orden))
    .sort((a, b) => a[0]!.ordenHospital - b[0]!.ordenHospital)
    .map((fs): HospitalAnexo & { grupo: string } => ({
      sigla: fs[0]!.sigla, nombre: fs[0]!.nombreHospital, grupo: fs[0]!.grupo, filas: fs,
      totalDiaria: fs.reduce((s, f) => s + f.dotacionDiaria, 0),
      totalSemanal: fs.reduce((s, f) => s + f.dotacionSemanal, 0),
    }))
  const grupos = [...new Set(hospitales.map((h) => h.grupo))]
    .sort((a, b) => (ORDEN_GRUPOS.indexOf(a) + 1 || 99) - (ORDEN_GRUPOS.indexOf(b) + 1 || 99))
  return grupos.map((grupo) => {
    const delGrupo: HospitalAnexo[] = hospitales.filter((h) => h.grupo === grupo).map(({ grupo: _g, ...h }) => h)
    const secciones: SeccionAnexo[] = [
      { titulo: 'DOTACIONES DIARIAS' as const, conSemanal: false, hospitales: delGrupo.filter((h) => h.totalSemanal === 0) },
      { titulo: 'DOTACIONES DIARIAS Y SEMANALES' as const, conSemanal: true, hospitales: delGrupo.filter((h) => h.totalSemanal > 0) },
    ].filter((s) => s.hospitales.length > 0)
    return { grupo, secciones }
  })
}

/** Nombre de archivo del anexo de una versión. */
export function nombreArchivoAnexo(version: { numero: number; anexoIf: string | null; resolucion: string | null }, ext: 'xlsx' | 'pdf') {
  const ref = version.anexoIf ?? version.resolucion ?? `version_${version.numero}`
  return `Anexo_I_POU_${ref.replace(/[^\w-]+/g, '_')}.${ext}`
}
