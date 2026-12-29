# Sprint 39 — Adecuación prioritaria al Estándar ASI (ES0901)

> **Responsable:** Agustín
> **Origen:** revisión contra ES0901 v6.3 (documento completo) y catálogo tecnológico **v7.1 (nov 2026, vigente)**
> **Prioridad:** Alta. Son las brechas que se pueden cerrar sin decisiones de arquitectura.
> **Regla:** no se cambian gestor de paquetes, ORM, autenticación ni almacenamiento en este sprint. Eso requiere decisión con la ASI y se deja como relevamiento (bloque C).
>
> **Fecha:** 2026-12-29

---

## Contexto

- Vigente: **v7.1 (nov 2026)**. Lo que tenemos de la v7.1 es solo el catálogo de tecnologías (versión recomendada y mínima soportada), copiado de la página oficial. Frente a la v7.0 solo cambian el mínimo de .NET (10) y de WordPress (7.1), que no afectan a este proyecto. Los principios, entregables y anexos siguen tomándose de la v6.3 hasta tener el documento completo. Regla nueva: la versión mínima debe tener soporte oficial y parches de seguridad vigentes.
- No se pudieron leer ES0902 (seguridad) ni el estándar de API: las páginas de `Paginas.md` solo devuelven el formulario de feedback.
- Pendiente de la revisión: Keycloak/OIDC, S3 para archivos, NPM en lugar de pnpm, ORM y librerías no homologadas, Obelisco V2, ESB. Quedan fuera de este sprint.

---

## Bloque A — Base normativa (hacer primero)

| #   | Tarea                                                                                                                                                                                                                                                                                                         | Criterio de aceptación                                                                  | Riesgo |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------ |
| A1  | **Obtener el ES0901 v7.1 completo (hoy solo tenemos el catálogo), ES0902 y el estándar de API** (descarga del JSON oficial o pedido a `estandares.DGISIS@buenosaires.gob.ar`). Guardarlos en `Doc/Desarrollo/ASI/`.                                                                                           | Los 3 documentos están en la carpeta y `Paginas.md` indica versión y fecha de cada uno. | Bajo   |
| A2  | **Matriz de cumplimiento** `Doc/Desarrollo/ASI/MATRIZ_CUMPLIMIENTO.md`: una fila por regla (O1..O4, C1..C4, G1..G2, D1..D8, P1..P7, C1..C4, M1..M3, secciones 6, 8, 11, anexos I a V) con estado Cumple / Parcial / No cumple / No aplica, evidencia (archivo) y responsable. Partir de la revisión ya hecha. | Todas las reglas del estándar tienen estado y evidencia.                                | Bajo   |

---

## Bloque B — Correcciones directas (código y configuración)

| #   | Tarea                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Criterio de aceptación                                                                                                                                                                                              | Riesgo |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| B1  | **Bloqueante de promoción (Prioridad 1):** `apps/api/Dockerfile`, `apps/api/Dockerfile.prod` y `apps/web/Dockerfile.prod` usan `node:20-alpine`. La v7.1 exige Node 22 como mínimo (recomendado 24 para instalaciones nuevas). Pasar las tres a Node 22 y probar el build y los tests con Node 24 para decidir el salto. Fijar `engines` y agregar `.nvmrc`.                                                                                          | Los tres Dockerfile en Node 22 o superior. `docker compose -f docker-compose.prod.yml build` termina bien y la API responde 200 en `/health/readiness`. `pnpm test` y `pnpm build` en verde con la versión elegida. | Medio  |
| B1b | **Imágenes base sobre Red Hat UBI9 (Health Index A o B):** hoy se usan `node:20-alpine`, `nginx:1.27-alpine`, `postgres:16-alpine`, `caddy:2-alpine` y `python:3.11-slim`. Averiguar con la ASI si el despliegue final usa sus propias imágenes UBI9 o si hay que construir sobre ellas. Si hay que construir, proponer los Dockerfile con base UBI9 (`registry.access.redhat.com/ubi9/nodejs-22` o equivalente) sin reemplazar todavía los actuales. | Respuesta de la ASI por escrito. Si corresponde, un Dockerfile de prueba con UBI9 que construya la API.                                                                                                             | Medio  |
| B8  | **Python (Dotaneitor):** `services/dotaneitor/Dockerfile` usa `python:3.11-slim`, que es el mínimo soportado (la versión recomendada es 3.14). Evaluar subir a 3.12 o superior, verificando que `pandas`, `numpy`, `pyarrow` y `psycopg2-binary` instalen y que `services/dotaneitor/tests` pasen. Revisar también que 3.11 siga con parches de seguridad (regla v7.1).                                                                               | Informe con la versión elegida y tests de Dotaneitor en verde.                                                                                                                                                      | Medio  |
| B9  | **Versiones con soporte y parches vigentes (regla v7.1):** correr `pnpm audit` en el monorepo y `pip-audit` en Dotaneitor. Listar vulnerabilidades altas y críticas, y actualizar las que sean de parche o menor sin riesgo (por ejemplo `xlsx`, `jspdf`, `axios`).                                                                                                                                                                                   | Informe de auditoría guardado en `Doc/Desarrollo/ASI/` y cero vulnerabilidades críticas abiertas sin ticket.                                                                                                        | Medio  |
| B2  | **Secreto fijo en `docker-compose.yml`:** quitar `JWT_SECRET: dev-secret-...` y leerlo de `.env` (con ejemplo en `.env.example`).                                                                                                                                                                                                                                                                                                                     | No queda ningún secreto literal en archivos versionados (`git grep -n "dev-secret"` vacío).                                                                                                                         | Bajo   |
| B3  | **Eliminar `console.log`** de `apps/api/src/app.ts` y de `modules/carga-semanal/**`; usar el logger pino (`shared/logger.ts` o `request.log`).                                                                                                                                                                                                                                                                                                        | `git grep -n "console\." apps/api/src` sin resultados fuera de tests.                                                                                                                                               | Bajo   |
| B4  | **Umbral de cobertura 80%** en `apps/api/vitest.config.ts` (`coverage.thresholds`) y en `apps/web/vitest.config.ts`. Medir primero con `pnpm test:coverage` y registrar el porcentaje actual en la matriz (A2). Si hoy está por debajo, dejar el umbral en el valor actual y abrir ticket con el plan para llegar a 80.                                                                                                                               | El comando de cobertura falla si baja del umbral definido. Porcentaje actual documentado.                                                                                                                           | Bajo   |
| B5  | **Timeouts de 30 s (sección 11):** configurar `connectionTimeout`/`requestTimeout` en Fastify y revisar endpoints de carga de Excel y reportes que puedan superar 30 s. Listar los que superan y proponer solución (proceso asíncrono).                                                                                                                                                                                                               | Lista de endpoints lentos en la matriz; timeouts explícitos en `app.ts`.                                                                                                                                            | Medio  |
| B6  | **Documentar probes de salud (Anexo IV):** agregar a `docker-compose.prod.yml` el `healthcheck` de la API contra `/health/readiness` y crear `Doc/Desarrollo/HEALTH_CHECKS.md` con método, path, `initialDelaySeconds`, `timeoutSeconds`, `periodSeconds`, `successThreshold`, `failureThreshold`.                                                                                                                                                    | Documento creado y healthcheck funcionando.                                                                                                                                                                         | Bajo   |
| B7  | **Revisar los 4 scripts SQL con `CREATE FUNCTION`/`TRIGGER`** (`scripts/fix_desdoblado_cargos.sql`, `fix_especialidad_residencias.sql`, `fix_especialidad_suplentes.sql`, `sql/crear_dim_incidencia_concurso.sql`). Confirmar si dejan lógica en la base (regla P7).                                                                                                                                                                                  | Informe corto: cuáles dejan objetos en la base y cuáles son temporales. Si dejan lógica, ticket para moverla a la API.                                                                                              | Bajo   |

---

## Bloque C — Documentación y versionado exigidos

| #   | Tarea                                                                                                                                                                                                                                                                                                                                             | Criterio de aceptación                                      | Riesgo |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------ |
| C1  | **`CHANGELOG.md` en el formato del Anexo I:** por cada versión, número de ticket, funcionalidades incluidas y sprint. Reescribir las últimas versiones con ese formato.                                                                                                                                                                           | Las últimas 5 entradas cumplen el formato.                  | Bajo   |
| C2  | **`UPGRADE.md`:** cada versión con fecha, migraciones a correr, variables nuevas y volúmenes.                                                                                                                                                                                                                                                     | Misma versión que C1, sin huecos.                           | Bajo   |
| C3  | **Versionado semántico:** acordar con Jorge una versión inicial y crear el primer tag `MAJOR.MINOR.PATCH` (`-BETA`, `-RC`, `-HOTFIX` según el Anexo I). Documentar la regla en `README.md`. **Los tags se crean solo con la aprobación de Jorge.**                                                                                                | Regla documentada. Tag creado y registrado en el changelog. | Bajo   |
| C4  | **Relevar el flujo de ramas** (`develop`/`master` que pide el estándar vs. `main`, `entrega` y ramas personales). Proponer el mapeo sin cambiar nada.                                                                                                                                                                                             | Propuesta de una página en el repo.                         | Bajo   |
| C5  | **Inventario de librerías no homologadas** `Doc/Desarrollo/ASI/LIBRERIAS_NO_HOMOLOGADAS.md`: para cada dependencia de `apps/api`, `apps/web`, `packages/*` y `services/dotaneitor/requirements.txt`, indicar si está en el Anexo II, versión instalada vs. homologada y alternativa. Con ese inventario se arma el pedido de evaluación a la ASI. | Tabla completa de todas las dependencias directas.          | Bajo   |
| C6  | **Inventario de documentos entregables (sección 5):** qué existe en `Doc/` y qué falta (arquitectura, manual de instalación, manual de operación, manual de usuario, plan de pruebas `.jmx`).                                                                                                                                                     | Lista con estado por entregable.                            | Bajo   |

---

## Bloque D — Relevamiento para decisión (solo informe, no implementar)

| #   | Tema                                                 | Resultado esperado                                                                                                                         |
| --- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Keycloak/OIDC en lugar del login propio              | Un informe con los puntos de acople actuales (`modules/auth`, `middleware/auth.middleware.ts`) y los pasos para integrarse.                |
| D2  | Almacenamiento S3/HCP en lugar de `tmpdir` y memoria | Lista de las rutas que guardan archivos (`actualizadores/buffers.ts`, `carga-semanal.routes.ts`) con tamaño típico de archivo y propuesta. |
| D3  | pnpm → NPM                                           | Cantidad de cambios necesarios en `package.json`, Docker y Turbo.                                                                          |
| D4  | Obelisco V2 (Bootstrap 5.3) vs. Tailwind actual      | Cantidad de pantallas y componentes afectados.                                                                                             |
| D5 | **Justificación formal de PostgreSQL** (la v7.1 solo lo admite con justificación: PostGIS, enlatados, varios esquemas, X-Road; los motores por defecto son Oracle y MariaDB) | Documento con los motivos técnicos del proyecto, cantidad de tablas y esfuerzo estimado de migrar a MariaDB. Se entrega a Jorge para enviar a DGISIS y DGINFRA. |
| D6 | **Frontend React + Vite frente a Angular, Next.js o Ionic** (únicos frameworks homologados) | Informe con cantidad de módulos, páginas y componentes, qué se reutilizaría con Next.js (el más cercano a React) y esfuerzo estimado. Alternativa: pedido de excepción a la ASI con justificación. |
| D7 | **Prisma y otras librerías de datos fuera del catálogo** (el estándar menciona TypeORM o Sequelize para Node) | Informe con cantidad de modelos y consultas Prisma y esfuerzo estimado de migración. |

---

## Orden de ejecución

```
A1 → A2
  ↓
B2, B3, B6 (rápidos, independientes)
  ↓
B1 (prioridad 1) → B1b, B8, B9
  ↓
B4, B5, B7
  ↓
C1, C2, C5, C6 → C3, C4
  ↓
D1..D7 (informes)
```

## Definición de terminado

- Matriz de cumplimiento completa y actualizada con la v7.1.
- Los bloques A, B y C cerrados, con evidencia en la matriz. B1 (Node 22 en las imágenes) es obligatorio para cerrar el sprint.
- Los 7 informes del bloque D entregados a Jorge para decisión.
- `pnpm test` y `pnpm build` en verde.
- Nada destructivo: sin drops, sin cambio de rama principal, sin tags sin aprobación.

---

## Resultado de la comparación con el catálogo v7.1

| Tecnología             | Proyecto                        | v7.1 mínima / recomendada                                              | Estado                                        |
| ---------------------- | ------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------- |
| Node.js                | 22 (`engines`), imágenes con 20 | 22 / 24                                                                | Imágenes **no cumplen**; código sí            |
| Fastify                | 5.12.1                          | 5.* / 5.12.*                                                           | Cumple                                        |
| PostgreSQL             | 16                              | 15 / 16 (solo con justificación, Oracle y MariaDB son los por defecto) | Requiere justificación formal                 |
| Frontend               | React 18 + Vite                 | solo Angular, Next.js, Ionic                                           | No homologado                                 |
| FastAPI (Dotaneitor)   | 0.141.1                         | 0.* / 0.141.*                                                          | Cumple                                        |
| Python (Dotaneitor) | 3.11-slim | 3.11 / 3.14 | Cumple el mínimo; confirmar parches de seguridad (B8) |
| Imágenes base | alpine y slim | Red Hat UBI9 | No cumple; consultar a la ASI (B1b) |
| Redis | no se usa | 7 | Sin impacto hoy; la sección 11 pide Redis para caché de datos |
| Prisma, pnpm, Tailwind | en uso                          | no figuran en el catálogo v7.1                                         | Tratarlos con el inventario C5                |
