// A qué entidad se le pone la etiqueta según la lista. La usan la fila y "Etiquetar varios".
export function entidadEtiqueta(esDim: boolean, esCeetps: boolean): 'dim_concurso' | 'concurso_ceetps' | 'concurso_cph' {
  return esDim ? 'dim_concurso' : esCeetps ? 'concurso_ceetps' : 'concurso_cph'
}
