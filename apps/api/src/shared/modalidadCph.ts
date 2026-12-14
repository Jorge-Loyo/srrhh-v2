// Modalidad (POF / POU) de los cargos CPH, que la dice el código (Jorge, 14/12/2026). Coincide con el padrón: los
// puestos POU traen día y fecha de POU. En las demás carreras la modalidad no aplica.
//   CPH-G-*      (guardia)            → POU
//   CPH-J-POU-*  (jefatura de guardia) → POU
//   CPH-* resto  (planta, jefaturas de planta, direcciones) → POF
import { Prisma } from '@prisma/client'

export function modalidadPorCodigo(codigoCargo: string | null | undefined): 'POF' | 'POU' | null {
  const c = (codigoCargo ?? '').trim().toUpperCase()
  if (!c.startsWith('CPH-')) return null
  return /^CPH-(G|J-POU)-/.test(c) ? 'POU' : 'POF'
}

/** Misma regla en SQL, para alinear en lote los cargos CPH. */
export const MODALIDAD_CPH_SQL = Prisma.sql`CASE WHEN codigo_cargo ~ '^CPH-(G|J-POU)-' THEN 'POU' ELSE 'POF' END`
