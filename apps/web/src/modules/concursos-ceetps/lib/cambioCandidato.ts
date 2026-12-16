// Etapa 4: "Cambiar candidato". Si ya hubo INSAL (hay fecha), el candidato fue notificado y
// no aceptó: se lo excluye (insalRechazados) y se limpia la fecha, como hace "No apto".
// Si todavía no hubo INSAL es una elección equivocada: solo se quita la reserva, sin excluirlo.
export function bodyCambiarCandidato(
  reservadoId: string,
  fechaInsal: string | null | undefined,
  rechazados: string[],
): Record<string, unknown> {
  if (!fechaInsal) return { inscriptoReservadoId: null, insalAceptado: null }
  return {
    inscriptoReservadoId: null,
    insalAceptado: null,
    fechaInsal: null,
    insalRechazados: [...new Set([...rechazados, reservadoId])],
  }
}
