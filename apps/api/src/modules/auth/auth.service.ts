import bcrypt from 'bcrypt'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../shared/prisma.js'
import { AppError } from '../../shared/errors/AppError.js'
import { getPermisosEfectivos } from '../permisos/permisos.service.js'
import { esAdmin } from '../../shared/esAdmin.js'
import type { LoginBody } from './auth.schema.js'

// refresh_tokens fue dropeada (D4). El refresh se reimplementará cuando corresponda.
// Por ahora el login devuelve solo accessToken; el cliente debe re-autenticar al expirar.

function buildUserPayload(usuario: {
  id: string
  username: string
  roleId: string
  role: { slug: string }
  hospitalId: string | null
}) {
  return {
    id: usuario.id,
    username: usuario.username,
    roleId: usuario.roleId,
    rolSlug: usuario.role.slug,
    hospitalId: usuario.hospitalId,
  }
}

// Función PURA de precedencia de la resolución del identificador de login.
// username SIEMPRE tiene precedencia sobre cuil/email.
export function resolverUsuarioLogin<T>(porUsername: T | null, porCuilOEmail: T | null): T | null {
  return porUsername ?? porCuilOEmail ?? null
}

export async function loginService(body: LoginBody, signToken: (payload: object) => string) {
  const id = body.identificador

  const porUsername = await prisma.usuario.findUnique({
    where: { username: id },
    include: { role: true },
  })

  const porCuilOEmail = porUsername
    ? null
    : await prisma.usuario.findFirst({
        where: {
          OR: [
            { cuil: id },
            { email: { equals: id, mode: 'insensitive' } },
          ],
        },
        orderBy: { createdAt: 'asc' },
        include: { role: true },
      })

  const usuario = resolverUsuarioLogin(porUsername, porCuilOEmail)

  const hashToCompare = usuario?.passwordHash ?? '$2b$12$invalidhashpaddingtomatch.cost'
  const valid = await bcrypt.compare(body.password, hashToCompare)

  if (!usuario || !usuario.activo || !valid) throw AppError.unauthorized('Credenciales inválidas')

  return armarSesion(usuario, signToken)
}

/** Renovación de sesión: el usuario debe seguir existiendo y activo (así se corta una sesión al desactivarlo). */
// Corre en cada recarga de página y frena todo lo demás: usuario, rol y permisos se piden juntos por el id
// del usuario (con include eran 4 consultas en fila, ~0,7–1,9 s contra Neon).
export async function refreshService(userId: string, signToken: (payload: object) => string) {
  const [usuario, role, permisosDelRol] = await Promise.all([
    prisma.usuario.findUnique({ where: { id: userId } }),
    prisma.role.findFirst({ where: { usuarios: { some: { id: userId } } } }),
    prisma.permiso.findMany({
      where: { roles: { some: { role: { usuarios: { some: { id: userId } } } } } },
      select: { modulo: true, accion: true },
    }),
  ])
  if (!usuario || !usuario.activo || !role) throw AppError.unauthorized('Sesión inválida')
  // La regla del admin (todo el catálogo) vive solo en getPermisosEfectivos; para el resto ya están cargados.
  const permisos = esAdmin(role.slug) ? await getPermisosEfectivos(role.id, role.slug) : permisosDelRol
  return armarSesion({ ...usuario, role }, signToken, permisos)
}

// Token de acceso + datos del usuario con permisos al día: misma respuesta para login y refresh.
async function armarSesion(
  usuario: Prisma.UsuarioGetPayload<{ include: { role: true } }>,
  signToken: (payload: object) => string,
  permisosYaCargados?: { modulo: string; accion: string }[],
) {
  const accessToken = signToken(buildUserPayload(usuario))
  const permisos = permisosYaCargados ?? (await getPermisosEfectivos(usuario.roleId, usuario.role.slug))

  return {
    accessToken,
    user: {
      id: usuario.id,
      username: usuario.username,
      email: usuario.email,
      cuil: usuario.cuil,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      rol: usuario.role.nombre,
      rolSlug: usuario.role.slug,
      roleId: usuario.roleId,
      hospitalId: usuario.hospitalId,
      permisos,
    },
  }
}
