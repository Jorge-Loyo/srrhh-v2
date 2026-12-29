// Renovación de sesión sin tabla (opción A, aprobada por Jorge 21/12/2026): el token de renovación es un JWT firmado
// con el mismo secreto, marcado con tipo 'refresh' y entregado en una cookie httpOnly. No se puede revocar una sesión
// individual: se corta al desactivar al usuario (el refresh lo vuelve a comprobar). Reglas puras, sin Fastify.

// Nombre de la cookie httpOnly que transporta el token de renovación (login, refresh y logout).
export const REFRESH_COOKIE = 'srrhh_rt'

export function payloadRefresh(userId: string): { id: string; tipo: 'refresh' } {
  return { id: userId, tipo: 'refresh' }
}

/** El token de renovación NO sirve como token de acceso: `authenticate` lo rechaza con esta marca. */
export function esTokenDeRefresh(payload: unknown): boolean {
  return typeof payload === 'object' && payload !== null && (payload as { tipo?: unknown }).tipo === 'refresh'
}

// httpOnly impide leerla desde JS (mitiga XSS). Path acotado a /api/v1/auth para que el navegador solo la envíe ahí.
// En producción el front (Vercel) y la API (Render) son sitios distintos: hace falta SameSite=None (con Secure);
// en local (localhost, mismo sitio) alcanza Lax.
// ponytail: Safari y otros bloquean cookies de terceros; ahí el F5 seguirá pidiendo login. Camino: servir la API
// bajo el mismo dominio que el front (proxy de Vercel) y volver a Lax.
export function cookieRefreshOpts(maxAgeSeconds: number, isProduction: boolean) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as 'none' | 'lax',
    path: '/api/v1/auth',
    maxAge: maxAgeSeconds,
  }
}
