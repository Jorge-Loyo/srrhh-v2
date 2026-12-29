# SRRHH v2 — Sistema de Recursos Humanos (GCBA)

Sistema para la gestión de la dotación de recursos humanos del sector salud del Gobierno de la Ciudad de Buenos Aires. Administra el **padrón** de personal, los **cargos** y su ocupación, los **concursos** de cobertura de vacantes y las **bajas, altas y autorizaciones** asociadas.

Reemplaza el sistema legado y se mantiene en un monorepo.

---

## Qué hace

| Área | Qué resuelve |
| --- | --- |
| **Padrón y personas** | Procesa la planilla semanal de dotación, detecta altas, bajas y cambios, y mantiene el historial de ocupación de cada cargo. |
| **Cargos y organigrama** | Catálogo de cargos (POF y POU), organigrama, áreas programáticas, cadena de mando y códigos de registro. |
| **Concursos** | Flujo completo de concursos para cargos de la Carrera Profesional Hospitalaria (CPH) y del régimen CEETPS: etapas, sub-estados, designación y desierto. |
| **Bajas, altas y autorizaciones** | Alta de cargos, bajas (incluidas las de SGRASV), retenciones de cargos y panel de autorizaciones con jerarquía de roles. |
| **Incidencias** | Monitoreo del ciclo de vida de los cargos: diferencias entre SIAL, el padrón y los concursos. |
| **Indicadores y reportes** | KPIs de dotación, evolución histórica por carrera y especialidad, cobertura. |
| **Administración** | Usuarios, roles y permisos por pestaña, auditoría de acciones, notificaciones, tareas y tokens de acceso. |

---

## Arquitectura

Monorepo con **pnpm** y **Turborepo**.

```
SRRHH-Legacy/
├── apps/
│   ├── api/             ← Backend: Fastify 5 + Prisma 5 + PostgreSQL
│   └── web/             ← Frontend: React 18 + Vite 5 + Tailwind 3 + TanStack Query
├── packages/
│   ├── types/           ← DTOs y enums compartidos
│   ├── utils/           ← Utilidades compartidas
│   └── normalizacion/   ← Normalización de textos y códigos
├── prisma/              ← Esquema, migraciones y seed de la base
├── scripts/             ← Scripts operativos (SQL de datos, backfills, smoke test)
├── Doc/                 ← Documentación (ver Doc/README.md)
└── docker-compose*.yml  ← Entornos de desarrollo y producción
```

### Backend (`apps/api`)

Organizado por **módulos de negocio** en `src/modules/` (44 módulos: `cargos`, `concursos-cph`, `concursos-ceetps`, `padron`, `autorizaciones`, `kpis`, etc.). Cada módulo agrupa sus rutas (Fastify), esquemas de validación (Zod) y servicios.

Las reglas de negocio que varios módulos necesitan viven en `src/dominio/` (subcarpetas `cargos`, `concursos`, `autorizaciones`, `notificaciones`, `gestiones`, `solicitudes`, `padron`, `pou`, `tareas`, etc.). Reglas de capas, verificadas por `src/__tests__/arquitectura.unit.test.ts`:

- `dominio/` no importa de `modules/` ni de los archivos `.routes.ts`: si un módulo necesita una regla, la regla se mueve a `dominio/`, no se importa el módulo al revés.
- `src/shared/` es la capa más baja (auth, errores, prisma, utilidades): no importa de `modules/` ni de `dominio/`.
- El grafo de módulos no tiene ciclos (comprobado con un análisis de componentes fuertemente conexas al cerrar la modularización).

El código transversal (autenticación, permisos, auditoría, errores) está en `src/shared/`.

Los mensajes y logs de negocio están en español.

### Frontend (`apps/web`)

Organizado por **módulos** en `src/modules/` (29 módulos), con páginas, componentes, hooks y helpers por módulo. El código compartido (cliente HTTP, componentes base, tokens de diseño) está en `src/shared/`.

La sesión usa un **token de acceso en memoria** y un **refresh token en cookie `httpOnly`**: el front no guarda tokens en `localStorage` (solo los datos básicos del usuario, para reconstruir la sesión al recargar).

### Stack

| Capa | Tecnología |
| --- | --- |
| Runtime | Node.js 22 |
| Backend | Fastify 5, Prisma 5.22, Zod 3, `@fastify/jwt`, Pino |
| Base de datos | PostgreSQL (Neon en desarrollo y producción) |
| Frontend | React 18, Vite 5, Tailwind 3.4, TanStack Query 5, React Router 7, React Hook Form |
| Tests | Vitest 2 (unitarios y de integración HTTP) |
| Build y tareas | pnpm 9, Turborepo 2, TypeScript 5.9 |

---

## Requisitos

- **Node.js 22** (el `engines` del proyecto lo exige)
- **pnpm 9**
- Acceso a una base PostgreSQL (ver [Base de datos](#base-de-datos))
- Docker y Docker Compose (opcional, para levantar la API en contenedor)

---

## Arranque local

### 1. Instalar dependencias

```bash
pnpm install
```

### 2. Configurar variables de entorno

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Completar `apps/api/.env` con los valores reales. **Nunca versionar archivos `.env`**: están ignorados por git. Los valores (por ejemplo `DATABASE_URL`) se piden al equipo.

Variables principales de la API:

| Variable | Para qué |
| --- | --- |
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `JWT_SECRET` | Firma de tokens (mínimo 32 caracteres). |
| `CORS_ORIGINS` | Orígenes del front permitidos (por ejemplo `http://localhost:5173`). |
| `NOMENCLATURA_CODIGO_CARGO` | `legacy` (por defecto) o `msgc`. Ver `Doc/Desarrollo/DEPLOY_PRODUCCION.md` §8. |
| `SEED_ADMIN_PASSWORD` | Contraseña del usuario `admin` que crea el seed (mínimo 8 caracteres). |

La lista completa está en `apps/api/.env.example` y `apps/web/.env.example`.

### 3. Base de datos

Migrar el esquema y cargar los datos iniciales (catálogos, escalafones, hospitales y el usuario `admin`):

```bash
pnpm db:migrate    # aplica las migraciones pendientes (prisma migrate dev)
pnpm db:seed       # requiere SEED_ADMIN_PASSWORD en apps/api/.env
```

En un entorno ya existente usar `prisma migrate deploy` en lugar de `db:migrate`.

### 4. Levantar la aplicación

```bash
pnpm dev           # API y web en paralelo (turbo run dev)
```

| Servicio | URL |
| --- | --- |
| API | http://localhost:3000 |
| Health | http://localhost:3000/health |
| Web | http://localhost:5173 (Vite, puerto por defecto) |

Alternativa con Docker, solo para la API:

```bash
docker compose up -d api
```

El compose de desarrollo toma `DATABASE_URL` del `.env` raíz mediante `docker-compose.override.yml`, que no está versionado.

---

## Base de datos

- El esquema está en `prisma/schema.prisma` y las migraciones en `prisma/migrations/`. Cada migración tiene un nombre con fecha y orden.
- Algunas migraciones requieren pasos manuales antes o después del deploy: documentados en `Doc/Desarrollo/DEPLOY_PRODUCCION.md` (sección 7).
- Los scripts de datos (backfills, correcciones puntuales, sincronización de cargos con el MSGC) están en `scripts/` y `apps/api/scripts/`. Ejecutarlos siempre con un `--dry-run` previo cuando el script lo soporte.
- El modelo de datos completo está en `Doc/Contratos/Contrato_Datos.md`.

---

## Tests y calidad

```bash
pnpm test                                  # todos los paquetes (unitarios)
pnpm --filter @srrhh/api test              # solo API, unitarios (sin base ni servidor)
pnpm --filter @srrhh/web test              # solo web
pnpm --filter @srrhh/api test:http         # integración HTTP: requiere API levantada y TEST_ADMIN_PASS
pnpm --filter @srrhh/api exec tsc --noEmit # typecheck de la API
pnpm --filter @srrhh/web exec tsc --noEmit # typecheck del front
pnpm format:check                          # verifica formato con Prettier
```

Los tests de integración (`*.http.test.ts`) usan `TEST_ADMIN_USER` y `TEST_ADMIN_PASS` del entorno.

---

## Build y despliegue

| Componente | Destino | Configuración |
| --- | --- | --- |
| Web | Vercel | `vercel.json` (build de `@srrhh/web`, SPA con rewrites) |
| API | Render | `render.yaml` (`srrhh-api`): aplica migraciones con `start.sh` y luego arranca el servidor |
| Stack completo en servidor propio | Docker Compose | `docker-compose.prod.yml`: Caddy (TLS), API, web y PostgreSQL |

Pasos detallados, variables de producción y trampas conocidas: `Doc/Desarrollo/DEPLOY_PRODUCCION.md`.

---

## Documentación

La documentación completa está en [`Doc/`](Doc/README.md):

- **Contratos** (`Doc/Contratos/`): diseño técnico y de dominio de cada parte del sistema.
- **Desarrollo** (`Doc/Desarrollo/`): arranque local, deploy y guías operativas.
- **Planificación** (`Doc/Planificacion/`): plan SCRUM y sprints.
- **Referencias** (`Doc/Referencias/`): análisis y consultas de negocio.

Además:

- [`CHANGELOG.md`](CHANGELOG.md): cambios funcionales por versión (formato Keep a Changelog, estándar ASI ES0901).
- [`UPGRADE.md`](UPGRADE.md): pasos para actualizar entre versiones.
- [`ACCEPTANCE.md`](ACCEPTANCE.md): criterios de aceptación de cambios recientes.

La gestión de tareas se lleva en Notion: [SRRHH v2](https://app.notion.com/p/42d483af08924aef9d4fcb102fc72756?v=7f5beedb27ed4251a8c790a1d20c6841&source=copy_link).

---

## Convenciones

- **Ramas:** trabajo en ramas de funcionalidad; `main` es la rama de release.
- **Commits:** en español, con prefijo de tipo (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`).
- **Versionado:** SemVer. Los tags siguen el sufijo del estándar ASI: `-BETA`, `-RC` o `-HOTFIX`.
- **Seguridad:** las credenciales no van en el repositorio. Ver la sección "Arranque local" para las variables de entorno.
