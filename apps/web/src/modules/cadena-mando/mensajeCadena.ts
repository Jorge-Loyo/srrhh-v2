/** Un 404 no es una falla: la API explica por qué no puede armar la cadena (p. ej. repartición fuera del organigrama). */
export function mensajeCadena(error: unknown): string {
  const r = (error as { response?: { status?: number; data?: { error?: { message?: string }; message?: string } } })?.response
  const motivo = r?.status === 404 ? r.data?.error?.message ?? r.data?.message : undefined
  return motivo ?? 'No se pudo cargar la cadena de mando.'
}
