// Normaliza el COD_REG del Excel al formato de dim_carreras.codigo_registro.
// Excel a veces guarda la celda como número y se pierde el cero de adelante
// ("7" en vez de "07"): un código numérico de un dígito se completa a dos.
export function normalizarCodRegistro(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim().toUpperCase()
  if (s === '') return null
  return /^\d$/.test(s) ? `0${s}` : s
}
