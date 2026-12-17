import { PrismaClient } from '@prisma/client'
import pino from 'pino'
import { crearReintento } from './reintentoConexion.js'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }
const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  })

// Reintento ante cortes de conexión de Neon (P1001) y pool agotado (P2024); reglas en reintentoConexion.ts.
// ponytail: $use está marcado como obsoleto en Prisma 5; el camino a futuro es $extends (query.$allOperations),
// que cambia el tipo del cliente exportado. Se usa $use para no tocar los tipos del resto de la API.
// Solo se registra una vez (el cliente se reutiliza entre recargas en desarrollo).
const reintento = crearReintento({
  log: (datos, msg) => logger.warn(datos, msg),
})
const marca = prisma as unknown as { __reintentoConexion?: boolean }
if (!marca.__reintentoConexion) {
  marca.__reintentoConexion = true
  prisma.$use((params, next) => reintento(() => next(params), !!params.runInTransaction))
}

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
