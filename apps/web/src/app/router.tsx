import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, useParams } from 'react-router-dom'
import { AppShell } from '../shared/components/layout/AppShell'
import { LoginPage } from '../modules/auth/pages/LoginPage'
import { ProtectedRoute } from '../modules/auth/components/ProtectedRoute'
import { RequirePermiso } from '../modules/auth/components/RequirePermiso'
import { useAuth } from '../modules/auth/hooks/useAuth'
import { can } from '../shared/lib/can'
import { SuspenseFallback } from '../shared/components/SuspenseFallback'
import { PantallaError } from '../shared/components/PantallaError'

// Route-based lazy loading: cada página de módulo (y sus dependencias pesadas
// — @xyflow/react en el organigrama, jspdf/xlsx/docx en los exports, etc.) se
// carga solo cuando se navega a su ruta, no en el arranque. Esto saca ~3 MB del
// bundle inicial. El chrome base (AppShell, Login, ProtectedRoute,
// RequirePermiso) queda con import estático para no meter un flash de carga en
// el arranque; el <Suspense> que cubre estas páginas vive en AppShell, envolviendo
// el <Outlet/> del área de contenido.
//
// Las páginas se exportan con nombre (no default), así que el loader adapta
// `{ NombrePage }` a `{ default }`, que es lo que espera React.lazy.
const AdminUsuariosPage = lazy(() => import('../modules/usuarios/pages/AdminUsuariosPage').then((m) => ({ default: m.AdminUsuariosPage })))
const ConfiguracionPermisosPage = lazy(() => import('../modules/configuracion/pages/ConfiguracionPermisosPage').then((m) => ({ default: m.ConfiguracionPermisosPage })))
const ConfiguracionJerarquiaPage = lazy(() => import('../modules/configuracion/pages/ConfiguracionJerarquiaPage').then((m) => ({ default: m.ConfiguracionJerarquiaPage })))
const ConfiguracionReferenciasPage = lazy(() => import('../modules/configuracion/pages/ConfiguracionReferenciasPage').then((m) => ({ default: m.ConfiguracionReferenciasPage })))
const ConfiguracionLayout = lazy(() => import('../modules/configuracion/components/ConfiguracionLayout').then((m) => ({ default: m.ConfiguracionLayout })))
const ImportacionLayout = lazy(() => import('../modules/importacion/components/ImportacionLayout').then((m) => ({ default: m.ImportacionLayout })))
const OrganigramaHomePage = lazy(() => import('../modules/organigrama/pages/OrganigramaHomePage').then((m) => ({ default: m.OrganigramaHomePage })))
const OrganigramaDetallePage = lazy(() => import('../modules/organigrama/pages/OrganigramaDetallePage').then((m) => ({ default: m.OrganigramaDetallePage })))
const OrganigramaLayout = lazy(() => import('../modules/organigrama/components/OrganigramaLayout').then((m) => ({ default: m.OrganigramaLayout })))
const CargaSemanalPage = lazy(() => import('../modules/carga-semanal/pages/CargaSemanalPage').then((m) => ({ default: m.CargaSemanalPage })))
const ActualizadoresPage = lazy(() => import('../modules/actualizadores/pages/ActualizadoresPage').then((m) => ({ default: m.ActualizadoresPage })))
const ActualizadorSesionPage = lazy(() => import('../modules/actualizadores/pages/ActualizadorSesionPage').then((m) => ({ default: m.ActualizadorSesionPage })))
const CargosReportePage = lazy(() => import('../modules/actualizadores/pages/CargosReportePage').then((m) => ({ default: m.CargosReportePage })))
const CargaSesionRevisionPage = lazy(() => import('../modules/carga-semanal/pages/CargaSesionRevisionPage').then((m) => ({ default: m.CargaSesionRevisionPage })))
const PouHomePage = lazy(() => import('../modules/pou/pages/PouHomePage').then((m) => ({ default: m.PouHomePage })))
const PouDetallePage = lazy(() => import('../modules/pou/pages/PouDetallePage').then((m) => ({ default: m.PouDetallePage })))
const PouComparativaPage = lazy(() => import('../modules/pou/pages/PouComparativaPage').then((m) => ({ default: m.PouComparativaPage })))
const PouTriangulacionPage = lazy(() => import('../modules/pou/pages/PouTriangulacionPage').then((m) => ({ default: m.PouTriangulacionPage })))
const InicioPage = lazy(() => import('../modules/inicio/pages/InicioPage').then((m) => ({ default: m.InicioPage })))
const PersonasPage = lazy(() => import('../modules/personas/pages/PersonasPage').then((m) => ({ default: m.PersonasPage })))
const DotacionPage = lazy(() => import('../modules/dotacion/pages/DotacionPage').then((m) => ({ default: m.DotacionPage })))
const ReportesPage = lazy(() => import('../modules/reportes/pages/ReportesPage').then((m) => ({ default: m.ReportesPage })))
const TokensPage = lazy(() => import('../modules/tokens/pages/TokensPage').then((m) => ({ default: m.TokensPage })))
const AuditoriaPage = lazy(() => import('../modules/auditoria/pages/AuditoriaPage').then((m) => ({ default: m.AuditoriaPage })))
// /personas/:id → /personas?persona=:id (el detalle es un panel lateral del listado).
function PersonaRedirect() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={`/personas?persona=${encodeURIComponent(id ?? '')}`} replace />
}
// /cargos lee dim_cargos (CargosDimPage).
const CargosDimPage = lazy(() => import('../modules/cargos/pages/CargosDimPage').then((m) => ({ default: m.CargosDimPage })))
const CargoDetailPanel = lazy(() => import('../modules/cargos/pages/CargoDetailPanel').then((m) => ({ default: m.CargoDetailPanel })))
const CargosLayout = lazy(() => import('../modules/cargos/components/CargosLayout').then((m) => ({ default: m.CargosLayout })))
const AltaCargosPage = lazy(() => import('../modules/cargos/pages/AltaCargosPage').then((m) => ({ default: m.AltaCargosPage })))
const AltaPorBajaPage = lazy(() => import('../modules/cargos/pages/AltaPorBajaPage').then((m) => ({ default: m.AltaPorBajaPage })))
const BandejaConcursosPage = lazy(() => import('../modules/cargos/pages/BandejaConcursosPage').then((m) => ({ default: m.BandejaConcursosPage })))
const NuevosCargosPage = lazy(() => import('../modules/cargos/pages/NuevosCargosPage').then((m) => ({ default: m.NuevosCargosPage })))
const NuevaBajaPage = lazy(() => import('../modules/cargos/pages/NuevaBajaPage').then((m) => ({ default: m.NuevaBajaPage })))
const ConcursosCphPage = lazy(() => import('../modules/concursos-cph/pages/ConcursosCphPage').then((m) => ({ default: m.ConcursosCphPage })))
const ConcursoCphWizard = lazy(() => import('../modules/concursos-cph/pages/ConcursoCphWizard').then((m) => ({ default: m.ConcursoCphWizard })))
const ConcursoCphDimWizard = lazy(() => import('../modules/concursos-dim/pages/ConcursoDimWizard').then((m) => ({ default: m.ConcursoCphDimWizard })))
const ConcursoCeetpsWizard = lazy(() => import('../modules/concursos-ceetps/pages/ConcursoCeetpsWizard').then((m) => ({ default: m.ConcursoCeetpsWizard })))
const ConcursoGestionDimWizard = lazy(() => import('../modules/concursos-dim/pages/ConcursoDimWizard').then((m) => ({ default: m.ConcursoGestionDimWizard })))
const ConcursosCeetpsPage = lazy(() => import('../modules/concursos-ceetps/pages/ConcursosCeetpsPage').then((m) => ({ default: m.ConcursosCeetpsPage })))
const KpisPage = lazy(() => import('../modules/kpis/pages/KpisPage').then((m) => ({ default: m.KpisPage })))
const NotificacionesPage = lazy(() => import('../modules/notificaciones/pages/NotificacionesPage').then((m) => ({ default: m.NotificacionesPage })))
const AutorizacionesPage = lazy(() => import('../modules/autorizaciones/pages/AutorizacionesPage').then((m) => ({ default: m.AutorizacionesPage })))
const TareasPage = lazy(() => import('../modules/tareas/pages/TareasPage').then((m) => ({ default: m.TareasPage })))
const AreasProgramaticasPage = lazy(() => import('../modules/areas-programaticas/pages/AreasProgramaticasPage').then((m) => ({ default: m.AreasProgramaticasPage })))
const AreaProgramaticaDetailPage = lazy(() => import('../modules/areas-programaticas/pages/AreaProgramaticaDetailPage').then((m) => ({ default: m.AreaProgramaticaDetailPage })))
const CesacDetailPage = lazy(() => import('../modules/areas-programaticas/pages/CesacDetailPage').then((m) => ({ default: m.CesacDetailPage })))
const UnidadFijaDetailPage = lazy(() => import('../modules/areas-programaticas/pages/UnidadFijaDetailPage').then((m) => ({ default: m.UnidadFijaDetailPage })))
const DimIncidenciasPage = lazy(() => import('../modules/dim-incidencias/pages/DimIncidenciasPage').then((m) => ({ default: m.DimIncidenciasPage })))
const AnalisisCargaPage = lazy(() => import('../modules/dim-incidencias/pages/AnalisisCargaPage').then((m) => ({ default: m.AnalisisCargaPage })))
const KanbanDimSgrasvPage = lazy(() => import('../modules/dim-kanban/pages/KanbanDimSgrasvPage').then((m) => ({ default: m.KanbanDimSgrasvPage })))
const ConsultasPage = lazy(() => import('../modules/formularios/pages/ConsultasPage').then((m) => ({ default: m.ConsultasPage })))
const FormularioPublicoPage = lazy(() => import('../modules/formularios/pages/FormularioPublicoPage').then((m) => ({ default: m.FormularioPublicoPage })))
const PerfilPage = lazy(() => import('../modules/perfil/pages/PerfilPage').then((m) => ({ default: m.PerfilPage })))

// Sin permiso de inicio: el rol de solo lectura abre en Dotación; el resto, en el tablero de KPIs.
function RequireInicio() {
  const { user } = useAuth()
  if (!can(user, 'inicio', 'ver')) {
    return <Navigate to={user?.rolSlug === 'viewer' && can(user, 'dotacion', 'ver') ? '/dotacion' : '/kpis'} replace />
  }
  return <InicioPage />
}

export const router = createBrowserRouter([
  {
    element: <ProtectedRoute />,
    errorElement: <PantallaError />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          // Sin path: un error de cualquier pantalla se muestra acá, con el menú a la vista.
          {
            errorElement: <PantallaError />,
            children: [
          { index: true, element: <RequireInicio /> },
          // Perfil del propio usuario — sin RequirePermiso (cualquier
          // autenticado accede a su perfil, igual que Organigrama/POU).
          { path: 'perfil', element: <PerfilPage /> },
          // Importación — hoy solo Carga Semanal. Padrón Semanal, Bajas
          // Consolidadas, Árbol Organigrama y Carga POU se reemplazaron por los
          // procesadores de Carga Semanal (dim_*). Sus rutas viejas redirigen acá
          // para no romper enlaces guardados (ej. botón "Actualizar norma" de Alta).
          { path: 'padron', element: <Navigate to="/carga-semanal" replace /> },
          { path: 'bajas-consolidadas', element: <Navigate to="/carga-semanal" replace /> },
          { path: 'organigrama/arbol', element: <Navigate to="/carga-semanal" replace /> },
          { path: 'pou/carga', element: <Navigate to="/carga-semanal" replace /> },
          {
            element: <ImportacionLayout />,
            children: [
              {
                element: <RequirePermiso permiso={{ modulo: 'carga_semanal', accion: 'ver' }} />,
                children: [
                // La pantalla vieja de Incidencias (reconciliación de padrón legacy) se eliminó: la reemplaza Incidencias MSGC.
          { path: 'incidencias', element: <Navigate to="/dim-incidencias" replace /> },
          { path: 'carga-semanal', element: <CargaSemanalPage /> },
                { path: 'carga-semanal/:sesionId', element: <CargaSesionRevisionPage /> },
              ],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'actualizadores', accion: 'ver' }} />,
                children: [
                  { path: 'actualizadores', element: <ActualizadoresPage /> },
                  { path: 'actualizadores/concursos/:sesionId', element: <ActualizadorSesionPage /> },
                  { path: 'actualizadores/cargos/:sesionId', element: <CargosReportePage /> },
                  { path: 'consultas', element: <ConsultasPage /> },
                ],
              },
            ],
          },
          {
            element: <RequirePermiso permiso={{ modulo: 'reportes', accion: 'ver' }} />,
            children: [{ path: 'reportes', element: <ReportesPage /> }],
          },
          { path: 'personas', element: <PersonasPage /> },
          {
            element: <RequirePermiso permiso={{ modulo: 'dim_incidencias', accion: 'ver' }} />,
            children: [
              { path: 'dim-incidencias', element: <DimIncidenciasPage /> },
              { path: 'dim-incidencias/analisis', element: <AnalisisCargaPage /> },
            ],
          },
          {
            // Kanban de concursos: SGRASV y los roles de arriba (no los supervisores, que ven lo suyo en Tareas).
            element: <RequirePermiso permiso={{ modulo: 'dim_kanban', accion: 'ver' }} />,
            children: [{ path: 'dim-incidencias/kanban', element: <KanbanDimSgrasvPage /> }],
          },
          { path: 'personas/:id', element: <PersonaRedirect /> },
          {
            element: <RequirePermiso permiso={{ modulo: 'dotacion', accion: 'ver' }} />,
            children: [{ path: 'dotacion', element: <DotacionPage /> }],
          },
          // Organigrama con pestañas sincronizadas con la URL (OrganigramaLayout
          // + Outlet): Estructura / Área Programática. "Área Programática" era
          // un ítem de nav anidado aparte (S23-7) — ahora es una pestaña más
          // acá adentro. Las páginas de detalle (sección, hospital, AP/CeSAC/
          // unidad fija puntual) quedan fuera del layout, sin la barra de
          // pestañas — mismo patrón que CargoDetailPanel respecto de CargosLayout.
          {
            element: <OrganigramaLayout />,
            children: [
              // "Estructura" (vista /organigrama) — GATE NUEVO organigrama/ver.
              // Antes era acceso abierto por código; ahora la visibilidad es
              // asignable por rol. El permiso cosmético organigrama/tab:estructura
              // sigue existiendo en la grilla pero no gobierna la ruta.
              {
                element: <RequirePermiso permiso={{ modulo: 'organigrama', accion: 'ver' }} />,
                children: [{ path: 'organigrama', element: <OrganigramaHomePage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'organigrama', accion: 'tab:areas-programaticas' }} />,
                children: [{ path: 'organigrama/areas-programaticas', element: <AreasProgramaticasPage /> }],
              },
            ],
          },
          // Detalles de la VISTA de organigrama — mismo gate organigrama/ver.
          // NO incluye /organigrama/arbol (vive bajo Importación con su permiso
          // configuracion/tab:arbol-organigrama propio).
          {
            element: <RequirePermiso permiso={{ modulo: 'organigrama', accion: 'ver' }} />,
            children: [
              { path: 'organigrama/seccion/:seccion', element: <OrganigramaDetallePage /> },
              { path: 'organigrama/:code', element: <OrganigramaDetallePage /> },
            ],
          },
          {
            element: <RequirePermiso permiso={{ modulo: 'dotacion', accion: 'ver' }} />,
            children: [
              { path: 'organigrama/areas-programaticas/:id', element: <AreaProgramaticaDetailPage /> },
              { path: 'organigrama/cesacs/:id', element: <CesacDetailPage /> },
              { path: 'organigrama/unidades-fijas/:id', element: <UnidadFijaDetailPage /> },
            ],
          },
          // POU — vista (grupo Visualización). GATE NUEVO pou/ver sobre la vista
          // /pou y sus sub-rutas de visualización. NO incluye /pou/carga (vive
          // bajo Importación con su permiso configuracion/tab:carga-pou propio).
          {
            element: <RequirePermiso permiso={{ modulo: 'pou', accion: 'ver' }} />,
            children: [
              { path: 'pou', element: <PouHomePage /> },
              { path: 'pou/comparativa', element: <PouComparativaPage /> },
              { path: 'pou/triangulacion', element: <PouTriangulacionPage /> },
              { path: 'pou/:sigla', element: <PouDetallePage /> },
            ],
          },
          // Cargos con pestañas sincronizadas con la URL (CargosLayout + Outlet).
          // Las 4 acciones principales cuelgan del layout; el detalle y los
          // formularios de baja quedan fuera (no llevan la barra de pestañas).
          {
            element: <CargosLayout />,
            children: [
              {
                element: <RequirePermiso permiso={{ modulo: 'cargos', accion: 'tab:ver-cargos' }} />,
                children: [{ path: 'cargos', element: <CargosDimPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'cargos', accion: 'tab:alta-cargo' }} />,
                children: [{ path: 'cargos/alta', element: <AltaCargosPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'cargos', accion: 'tab:cobertura-vacantes' }} />,
                children: [
                  { path: 'cargos/alta-por-baja', element: <AltaPorBajaPage /> },
                ],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'cargos', accion: 'tab:concurso' }} />,
                children: [
                  { path: 'cargos/concurso', element: <BandejaConcursosPage /> },
                  // Caratulación (etapa 1) desde Gestión de Cargos; las etapas 2 a 5 se abren desde Concursos CPH / CEETPS.
                  { path: 'cargos/concurso/:tipo/:id', element: <ConcursoGestionDimWizard /> },
                ],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'cargos', accion: 'tab:nuevos-cargos' }} />,
                children: [{ path: 'cargos/nuevos-cargos', element: <NuevosCargosPage /> }],
              },
            ],
          },
          { path: 'cargos/:id', element: <CargoDetailPanel /> },
          { path: 'cargos/alta-por-baja/nueva', element: <NuevaBajaPage /> },
          // La pestaña Baja de cargo se eliminó (14/12): las bajas llegan del padrón y se gestionan en Incidencias MSGC.
          { path: 'cargos/baja', element: <Navigate to="/cargos/alta-por-baja" replace /> },
          { path: 'cargos/baja/*', element: <Navigate to="/cargos/alta-por-baja" replace /> },
          { path: 'concursos/cph', element: <ConcursosCphPage /> },
          // S13-A/S13-C: unificado en /autorizaciones — esta ruta pegaba directo a
          // POST /concursos-cph/:id/autorizar, que nunca tocaba la tabla `autorizaciones`
          // y dejaba filas huérfanas en "pendiente" para siempre. Redirect por si
          // alguien la tiene guardada en favoritos.
          { path: 'concursos/cph/autorizaciones', element: <Navigate to="/autorizaciones" replace /> },
          { path: 'concursos/cph/nuevo/wizard', element: <ConcursoCphWizard /> },
          { path: 'concursos/cph/:id/wizard', element: <ConcursoCphDimWizard /> },
          { path: 'concursos/ceetps', element: <ConcursosCeetpsPage /> },
          // El detalle legacy leía concursos_ceetps (vacía): el id que llega es de dim_concurso y abre su wizard.
          { path: 'concursos/ceetps/:id', element: <Navigate to="wizard" replace /> },
          // Wizard del Sprint 27 sobre dim_* (CEETPS_MODULO_SOBRE_DIM.md): etapas 2 a 5; la etapa 1 es de Gestión de Cargos (D5).
          { path: 'concursos/ceetps/:id/wizard', element: <ConcursoCeetpsWizard desdeEtapa={2} /> },
          { path: 'concursos/ceetps/:id/etapas', element: <ConcursoCeetpsWizard desdeEtapa={2} /> },
          // Bajas y Retenciones viejas: reemplazadas por las pestañas de Incidencias (Bajas sin concurso,
          // Retenciones, Vencimientos). Las rutas guardadas redirigen.
          { path: 'bajas/*', element: <Navigate to="/dim-incidencias" replace /> },
          { path: 'bajas', element: <Navigate to="/dim-incidencias" replace /> },
          { path: 'retenciones/*', element: <Navigate to="/dim-incidencias" replace /> },
          { path: 'notificaciones', element: <NotificacionesPage /> },
          {
            element: <RequirePermiso permiso={{ modulo: 'autorizaciones', accion: 'ver' }} />,
            children: [{ path: 'autorizaciones', element: <AutorizacionesPage /> }],
          },
          // Tareas pendientes — sin RequirePermiso (abierto a todos).
          { path: 'tareas', element: <TareasPage /> },
          // "Gestión concursos" (kanban viejo) eliminado: lo reemplaza el Kanban de concursos (/dim-incidencias/kanban).
          { path: 'tareas/kanban-sgrasv', element: <Navigate to="/dim-incidencias/kanban" replace /> },
          // Mi kanban (viejo) eliminado: los supervisores ven Mis concursos en Tareas.
          { path: 'tareas/kanban-supervisor', element: <Navigate to="/tareas" replace /> },
          // Detalle de bajas consolidadas (fuera del layout de Importación).
          { path: 'kpis', element: <KpisPage /> },
          // Ruta vieja (pre-RBAC dinámico) — redirect por si alguien la tiene
          // guardada en favoritos; el destino real ya vive bajo /configuracion.
          { path: 'admin/usuarios', element: <Navigate to="/configuracion/usuarios" replace /> },
          // Configuración con pestañas sincronizadas con la URL (ConfiguracionLayout
          // + Outlet). Cada sección conserva su ruta y su guard de permiso propio.
          {
            element: <ConfiguracionLayout />,
            children: [
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:usuarios' }} />,
                children: [{ path: 'configuracion/usuarios', element: <AdminUsuariosPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:tokens' }} />,
                children: [{ path: 'configuracion/tokens', element: <TokensPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:jerarquia' }} />,
                children: [{ path: 'configuracion/jerarquia', element: <ConfiguracionJerarquiaPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:referencias' }} />,
                children: [{ path: 'configuracion/referencias', element: <ConfiguracionReferenciasPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:permisos' }} />,
                children: [{ path: 'configuracion/permisos', element: <ConfiguracionPermisosPage /> }],
              },
              {
                element: <RequirePermiso permiso={{ modulo: 'configuracion', accion: 'tab:auditoria' }} />,
                children: [{ path: 'configuracion/auditoria', element: <AuditoriaPage /> }],
              },
            ],
          },
            ],
          },
        ],
      },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  // Formularios de consulta: se entra con el link (slug + token), sin login.
  {
    path: '/f/:slug',
    errorElement: <PantallaError />,
    element: <Suspense fallback={<SuspenseFallback />}><FormularioPublicoPage /></Suspense>,
  },
])
