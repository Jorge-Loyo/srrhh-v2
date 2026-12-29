// Mensaje final de "Etiquetar varios": solo es éxito si la etiqueta quedó en todos.
export function resultadoEtiquetado(nombre: string, aplicadas: number, total: number, status?: number) {
  if (aplicadas === total) return { ok: true, texto: `Etiqueta "${nombre}" aplicada a ${total} concurso(s)` }
  const motivo = status === 403 ? 'no tenés permiso para etiquetar' : `fallaron ${total - aplicadas}`
  const texto = aplicadas === 0
    ? `No se aplicó la etiqueta "${nombre}": ${motivo}`
    : `Etiqueta "${nombre}" aplicada a ${aplicadas} de ${total} concurso(s): ${motivo}`
  return { ok: false, texto }
}
