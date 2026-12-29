import pino from 'pino'
import { Prisma } from '@prisma/client'
import { AppError } from '../../shared/errors/AppError.js'
import { prisma } from '../../shared/prisma.js'
import { type SubEstadoTx, recalcularSubEstadoCargo } from '../cargos/subEstado.repo.js'
import { esAdmin } from '../../shared/esAdmin.js'

// ─── Helper: crear una autorización ─────────────────────────────────────────
// Se llama desde otros services (CPH, solicitudes-alta) dentro de su propia tx.
// tx puede ser prisma o un PrismaClient de transacción.
export async function crearAutorizacion(
  tx: typeof prisma,
  data: {
    tipo: 'concurso_cph' | 'concurso_ceetps' | 'alta_cargo' | 'baja_cargo'
    referenciaId: string
    referenciaTipo: string
    solicitadoPorId: string | undefined
    resolverPorRolSlug: string
  },
) {
  const autorizacion = await tx.dimAutorizacion.create({
    data: {
      tipo:               data.tipo,
      referenciaId:       data.referenciaId,
      referenciaTipo:     data.referenciaTipo,
      resolverPorRolSlug: data.resolverPorRolSlug,
      solicitadoPorId:    data.solicitadoPorId ?? null,
    },
  })

  // Sin notificación: la alerta de autorización pendiente ya avisa al rol que resuelve (decisión de Jorge, 10/12/2026).

  return autorizacion
}

// "nodo:<sigla>|<codigoReparticion>|<path legible>[|origen:<cargoId>]" (lo arma AltaCargosPage).
export function parsearNodoEstructura(observaciones: string | null | undefined): { sigla: string; codigoReparticion: string } | null {
  if (!observaciones?.startsWith('nodo:')) return null
  const partes = observaciones.slice(5).split('|')
  if (partes.length < 3 || !partes[0] || !partes[1]) return null
  return { sigla: partes[0], codigoReparticion: partes[1] }
}

