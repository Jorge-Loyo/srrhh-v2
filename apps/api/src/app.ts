import './config/env.js' // Valida variables al arrancar
import Fastify from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { env } from './config/env.js'
import { prisma } from './shared/prisma.js'
import { errorHandler } from './shared/errors/error.handler.js'
import { authRoutes } from './modules/auth/auth.routes.js'
import { perfilRoutes } from './modules/perfil/perfil.routes.js'
import { auditLog } from './shared/middleware/audit.middleware.js'
import { personasRoutes } from './modules/personas/personas.routes.js'
import { cargosRoutes } from './modules/cargos/cargos.routes.js'
import { padronRoutes } from './modules/padron/padron.routes.js'
import { concursosRoutes } from './modules/concursos/concursos.routes.js'
import { concursosCphRoutes } from './modules/concursos-cph/concursos-cph.routes.js'
import { concursosCeetpsRoutes } from './modules/concursos-ceetps/concursos-ceetps.routes.js'
import { hospitalesRoutes } from './modules/hospitales/hospitales.routes.js'
import { codigosRegistroRoutes } from './modules/codigos-registro/codigos-registro.routes.js'
import { escalafonesRoutes } from './modules/escalafones/escalafones.routes.js'
import { puestosRoutes } from './modules/puestos/puestos.routes.js'
import { usuariosRoutes } from './modules/usuarios/usuarios.routes.js'
import { kpisRoutes } from './modules/kpis/kpis.routes.js'
import { bajasRoutes } from './modules/bajas/bajas.routes.js'
import { bajasSialRoutes } from './modules/bajas-sial/bajas-sial.routes.js'
import { puestosCargoRoutes } from './modules/puestos-cargo/puestos-cargo.routes.js'
import { rolesRoutes } from './modules/roles/roles.routes.js'
import { permisosRoutes } from './modules/permisos/permisos.routes.js'
import { notificacionesRoutes } from './modules/notificaciones/notificaciones.routes.js'
import { tareasRoutes } from './modules/tareas/tareas.routes.js'
import { autorizacionesRoutes } from './modules/autorizaciones/autorizaciones.routes.js'
import { solicitudesAltaRoutes } from './modules/solicitudes-alta/solicitudes-alta.routes.js'
import { etiquetasRoutes } from './modules/etiquetas/etiquetas.routes.js'
import { ordenesMeritoRoutes } from './modules/ordenes-merito/ordenes-merito.routes.js'
import { referenciasRoutes } from './modules/referencias/referencias.routes.js'
import { organigramaRoutes } from './modules/organigrama/organigrama.routes.js'
import { pouRoutes } from './modules/pou/pou.routes.js'
import { dotacionRoutes } from './modules/dotacion/dotacion.routes.js'
import { tokensRoutes } from './modules/tokens/tokens.routes.js'
import { auditoriaRoutes } from './modules/auditoria/auditoria.routes.js'
import { cadenaMandoRoutes } from './modules/cadena-mando/cadena-mando.routes.js'
import { retencionesRoutes } from './modules/retenciones/retenciones.routes.js'
import { comisionesRoutes } from './modules/comisiones/comisiones.routes.js'
import { jornadasSorteoRoutes } from './modules/jornadas-sorteo/jornadas-sorteo.routes.js'
import { areasProgramaticasRoutes } from './modules/areas-programaticas/areas-programaticas.routes.js'
import { cesacsRoutes } from './modules/areas-programaticas/cesacs.routes.js'
import { unidadesFijasRoutes } from './modules/areas-programaticas/unidades-fijas.routes.js'
import { incidenciasRoutes } from './modules/incidencias/incidencias.routes.js'
import { cargaSemanalRoutes } from './modules/carga-semanal/carga-semanal.routes.js'
import { actualizadoresRoutes } from './modules/actualizadores/actualizadores.routes.js'
import { dimDotacionRoutes } from './modules/dim-dotacion/dim-dotacion.routes.js'
import { dimIncidenciasRoutes } from './modules/dim-incidencias/dim-incidencias.routes.js'
import { transferenciasRoutes } from './modules/transferencias/transferencias.routes.js'
import { dimConcursosCphRoutes } from './modules/dim-concursos-cph/dim-concursos-cph.routes.js'
import { dimConcursosCeetpsRoutes } from './modules/dim-concursos-ceetps/dim-concursos-ceetps.routes.js'
import { dimKanbanRoutes } from './modules/dim-kanban/dim-kanban.routes.js'

const app = Fastify({
  logger: {
    level: env.LOG_LEVEL,
    ...(env.NODE_ENV === 'development' && {
      transport: { target: 'pino-pretty', options: { colorize: true } },
    }),
  },
})

// Plugins de seguridad
await app.register(helmet)
await app.register(cookie)
await app.register(rateLimit, { max: 200, timeWindow: '1 minute' })
await app.register(cors, {
  origin: env.CORS_ORIGINS.split(','),
  credentials: true,
})
await app.register(jwt, {
  secret: env.JWT_SECRET,
  sign: { expiresIn: env.JWT_ACCESS_EXPIRES },
})

// Error handler global
app.setErrorHandler(errorHandler)

// Audit log en todas las rutas autenticadas.
// Va como onResponse, NO preHandler: este hook está registrado en el
// root de la app, así que como preHandler corría ANTES que el
// `authenticate` de cada plugin de rutas (que es quien popula
// request.user vía jwtVerify) — el audit log nunca veía un usuario y
// nunca escribía nada. Fastify garantiza que todos los preHandler (los
// del root y los de cada plugin anidado) terminan antes de cualquier
// onResponse, así que acá request.user ya está seteado si la request
// pasó la autenticación.
app.addHook('onSend', auditLog)

// Health check (público) — monitoreo general
app.get('/health', async () => ({
  status: 'ok',
  service: 'srrhh-api',
  timestamp: new Date().toISOString(),
}))

// Liveness (Anexo IV ASI ES0901): ¿el proceso está vivo? Debe ser simple y no
// tocar dependencias externas. Si falla, la plataforma reinicia el contenedor.
app.get('/health/liveness', async () => ({ status: 'ok' }))

// Readiness (Anexo IV ASI ES0901): ¿la app está lista para recibir tráfico?
// Valida el recurso crítico (la conexión a Postgres). Si falla, responde 503
// para que el balanceador deje de rutearle solicitudes hasta que se recupere.
// No expone datos sensibles (solo el estado de la dependencia).
app.get('/health/readiness', async (_req, reply) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return { status: 'ok', checks: { database: 'ok' } }
  } catch {
    return reply.code(503).send({ status: 'error', checks: { database: 'error' } })
  }
})

// Rutas
await app.register(authRoutes, { prefix: '/api/v1/auth' })
await app.register(perfilRoutes, { prefix: '/api/v1/perfil' })
await app.register(personasRoutes, { prefix: '/api/v1/personas' })
await app.register(cargosRoutes, { prefix: '/api/v1/cargos' })
await app.register(padronRoutes, { prefix: '/api/v1/padron' })
await app.register(concursosRoutes, { prefix: '/api/v1/concursos' })
await app.register(concursosCphRoutes, { prefix: '/api/v1/concursos-cph' })
await app.register(concursosCeetpsRoutes, { prefix: '/api/v1/concursos-ceetps' })
await app.register(hospitalesRoutes, { prefix: '/api/v1/hospitales' })
await app.register(codigosRegistroRoutes, { prefix: '/api/v1/codigos-registro' })
await app.register(escalafonesRoutes, { prefix: '/api/v1/escalafones' })
await app.register(puestosRoutes, { prefix: '/api/v1/puestos' })
await app.register(usuariosRoutes, { prefix: '/api/v1/usuarios' })
await app.register(kpisRoutes, { prefix: '/api/v1/kpis' })
await app.register(bajasRoutes, { prefix: '/api/v1/bajas' })
await app.register(bajasSialRoutes, { prefix: '/api/v1/bajas-sial' })
await app.register(puestosCargoRoutes, { prefix: '/api/v1/puestos-cargo' })
await app.register(rolesRoutes, { prefix: '/api/v1/roles' })
await app.register(permisosRoutes, { prefix: '/api/v1/permisos' })
await app.register(notificacionesRoutes, { prefix: '/api/v1/notificaciones' })
await app.register(tareasRoutes,            { prefix: '/api/v1/tareas' })
await app.register(autorizacionesRoutes,   { prefix: '/api/v1/autorizaciones' })
await app.register(solicitudesAltaRoutes,  { prefix: '/api/v1/solicitudes-alta' })
await app.register(etiquetasRoutes,        { prefix: '/api/v1/etiquetas' })
await app.register(ordenesMeritoRoutes,    { prefix: '/api/v1/ordenes-merito' })
await app.register(referenciasRoutes,      { prefix: '/api/v1/referencias' })
await app.register(organigramaRoutes,      { prefix: '/api/v1/organigrama' })
await app.register(pouRoutes,              { prefix: '/api/v1/pou' })
await app.register(dotacionRoutes,         { prefix: '/api/v1/dotacion' })
await app.register(tokensRoutes,           { prefix: '/api/v1/tokens' })
await app.register(auditoriaRoutes,        { prefix: '/api/v1/auditoria' })
await app.register(cadenaMandoRoutes,      { prefix: '/api/v1/cadena-mando' })
await app.register(retencionesRoutes,      { prefix: '/api/v1/retenciones' })
await app.register(comisionesRoutes,       { prefix: '/api/v1/comisiones' })
await app.register(jornadasSorteoRoutes,   { prefix: '/api/v1/jornadas-sorteo' })
await app.register(areasProgramaticasRoutes, { prefix: '/api/v1/areas-programaticas' })
await app.register(cesacsRoutes,           { prefix: '/api/v1/cesacs' })
await app.register(unidadesFijasRoutes,    { prefix: '/api/v1/unidades-fijas' })
await app.register(incidenciasRoutes,      { prefix: '/api/v1/incidencias' })
await app.register(cargaSemanalRoutes,     { prefix: '/api/v1/carga-semanal' })
await app.register(actualizadoresRoutes,    { prefix: '/api/v1/actualizadores' })
await app.register(dimDotacionRoutes,      { prefix: '/api/v1/dim-dotacion' })
await app.register(dimIncidenciasRoutes,   { prefix: '/api/v1/dim-incidencias' })
await app.register(transferenciasRoutes,    { prefix: '/api/v1/transferencias' })
await app.register(dimConcursosCphRoutes,   { prefix: '/api/v1/dim-concursos-cph' })
await app.register(dimConcursosCeetpsRoutes, { prefix: '/api/v1/dim-concursos-ceetps' })
await app.register(dimKanbanRoutes,        { prefix: '/api/v1/dim-kanban' })

// Start
try {
  await app.listen({ port: env.PORT, host: env.HOST })
  console.log(`🚀 SRRHH API corriendo en http://${env.HOST}:${env.PORT}`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
