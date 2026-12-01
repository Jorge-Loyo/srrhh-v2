import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'

type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>

// Siguiente código de cargo PREFIX-NNNNN (5 dígitos) sobre dim_cargos (no sobre
// la tabla legacy cargos). Debe llamarse dentro de la transacción que crea el
// cargo: el advisory lock por prefijo evita que dos altas tomen el mismo número.
export async function siguienteCodigoCargoDim(prefijo: string, tx: TxClient): Promise<string> {
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${prefijo}))`)
  const rows = await tx.$queryRaw<{ max_seq: number | null }[]>(
    Prisma.sql`
      SELECT MAX(CAST(SUBSTRING(codigo_cargo FROM '([0-9]{5})$') AS INTEGER)) AS max_seq
      FROM dim_cargos
      WHERE codigo_cargo ~ ${'^' + prefijo.replace(/-/g, '\\-') + '-[0-9]{5}$'}
    `,
  )
  const siguiente = (rows[0]?.max_seq ?? 0) + 1
  return `${prefijo}-${String(siguiente).padStart(5, '0')}`
}
