# Sprint 39 — Adecuación prioritaria al Estándar ASI (ES0901)
> **Responsable:** Agustín
> **Origen:** revisión del programa contra `Doc/Desarrollo/ASI/ES0901 - Estandar de Desarrollo ASI v6.3.pdf`
> **Prioridad:** Alta. Son las brechas que se pueden cerrar sin decisiones de arquitectura.
> **Regla:** no se cambian gestor de paquetes, ORM, autenticación ni almacenamiento en este sprint. Eso requiere decisión con la ASI y se deja como relevamiento (bloque C).
>
> **Fecha:** 2026-12-29
---
## Contexto
- El PDF de la carpeta es la **v6.3**. La página oficial indica que la **vigente es la 7.1 (nov 2026)**. Tarea A1 antes de todo.
- No se pudieron leer ES0902 (seguridad) ni el estándar de API: las páginas de `Paginas.md` solo devuelven el formulario de feedback.
- Pendiente de la revisión: Keycloak/OIDC, S3 para archivos, NPM en lugar de pnpm, ORM y librerías no homologadas, Obelisco V2, ESB. Quedan fuera de este sprint.
---
## Bloque A — Base normativa (hacer primero)
| # | Tarea | Criterio de aceptación | Riesgo |
|---|---|---|---|
| A1 | **Obtener ES0901 v7.1, ES0902 y el estándar de API** (descarga del JSON oficial o pedido a `estandares.DGISIS@buenosaires.gob.ar`). Guardarlos en `Doc/Desarrollo/ASI/`. | Los 3 documentos están en la carpeta y `Paginas.md` indica versión y fecha de cada uno. | Bajo |
| A2 | **Matriz de cumplimiento** `Doc/Desarrollo/ASI/MATRIZ_CUMPLIMIENTO.md`: una fila por regla (O1..O4, C1..C4, G1..G2, D1..D8, P1..P7, C1..C4, M1..M3, secciones 6, 8, 11, anexos I a V) con estado Cumple / Parcial / No cumple / No aplica, evidencia (archivo) y responsable. Partir de la revisión ya hecha. | Todas las reglas del estándar tienen estado y evidencia. | Bajo |
---
## Bloque B — Correcciones directas (código y configuración)
| # | Tarea | Criterio de aceptación | Riesgo |
|---|---|---|---|
| B1 | **Imagen base en `apps/api/Dockerfile.prod` y `apps/web/Dockerfile.prod`:** pasar de `node:20-alpine` a Node 22 (`engines` del proyecto ya lo exige). Si el estándar 7.1 confirma UBI9, usar una imagen Red Hat UBI9 con Node 22 o superior. | `docker compose -f docker-compose.prod.yml build` termina bien y la API arranca con `/health/readiness` en 200. | Medio |
| B2 | **Secreto fijo en `docker-compose.yml`:** quitar `JWT_SECRET: dev-secret-...` y leerlo de `.env` (con ejemplo en `.env.example`). | No queda ningún secreto literal en archivos versionados (`git grep -n "dev-secret"` vacío). | Bajo |
| B3 | **Eliminar `console.log`** de `apps/api/src/app.ts` y de `modules/carga-semanal/**`; usar el logger pino (`shared/logger.ts` o `request.log`). | `git grep -n "console\." apps/api/src` sin resultados fuera de tests. | Bajo |
| B4 | **Umbral de cobertura 80%** en `apps/api/vitest.config.ts` (`coverage.thresholds`) y en `apps/web/vitest.config.ts`. Medir primero con `pnpm test:coverage` y registrar el porcentaje actual en la matriz (A2). Si hoy está por debajo, dejar el umbral en el valor actual y abrir ticket con el plan para llegar a 80. | El comando de cobertura falla si baja del umbral definido. Porcentaje actual documentado. | Bajo |
| B5 | **Timeouts de 30 s (sección 11):** configurar `connectionTimeout`/`requestTimeout` en Fastify y revisar endpoints de carga de Excel y reportes que puedan superar 30 s. Listar los que superan y proponer solución (proceso asíncrono). | Lista de endpoints lentos en la matriz; timeouts explícitos en `app.ts`. | Medio |
| B6 | **Documentar probes de salud (Anexo IV):** agregar a `docker-compose.prod.yml` el `healthcheck` de la API contra `/health/readiness` y crear `Doc/Desarrollo/HEALTH_CHECKS.md` con método, path, `initialDelaySeconds`, `timeoutSeconds`, `periodSeconds`, `successThreshold`, `failureThreshold`. | Documento creado y healthcheck funcionando. | Bajo |
| B7 | **Revisar los 4 scripts SQL con `CREATE FUNCTION`/`TRIGGER`** (`scripts/fix_desdoblado_cargos.sql`, `fix_especialidad_residencias.sql`, `fix_especialidad_suplentes.sql`, `sql/crear_dim_incidencia_concurso.sql`). Confirmar si dejan lógica en la base (regla P7). | Informe corto: cuáles dejan objetos en la base y cuáles son temporales. Si dejan lógica, ticket para moverla a la API. | Bajo |
---
## Bloque C — Documentación y versionado exigidos
| # | Tarea | Criterio de aceptación | Riesgo |
|---|---|---|---|
| C1 | **`CHANGELOG.md` en el formato del Anexo I:** por cada versión, número de ticket, funcionalidades incluidas y sprint. Reescribir las últimas versiones con ese formato. | Las últimas 5 entradas cumplen el formato. | Bajo |
| C2 | **`UPGRADE.md`:** cada versión con fecha, migraciones a correr, variables nuevas y volúmenes. | Misma versión que C1, sin huecos. | Bajo |
| C3 | **Versionado semántico:** acordar con Jorge una versión inicial y crear el primer tag `MAJOR.MINOR.PATCH` (`-BETA`, `-RC`, `-HOTFIX` según el Anexo I). Documentar la regla en `README.md`. **Los tags se crean solo con la aprobación de Jorge.** | Regla documentada. Tag creado y registrado en el changelog. | Bajo |
| C4 | **Relevar el flujo de ramas** (`develop`/`master` que pide el estándar vs. `main`, `entrega` y ramas personales). Proponer el mapeo sin cambiar nada. | Propuesta de una página en el repo. | Bajo |
| C5 | **Inventario de librerías no homologadas** `Doc/Desarrollo/ASI/LIBRERIAS_NO_HOMOLOGADAS.md`: para cada dependencia de `apps/api`, `apps/web`, `packages/*` y `services/dotaneitor/requirements.txt`, indicar si está en el Anexo II, versión instalada vs. homologada y alternativa. Con ese inventario se arma el pedido de evaluación a la ASI. | Tabla completa de todas las dependencias directas. | Bajo |
| C6 | **Inventario de documentos entregables (sección 5):** qué existe en `Doc/` y qué falta (arquitectura, manual de instalación, manual de operación, manual de usuario, plan de pruebas `.jmx`). | Lista con estado por entregable. | Bajo |
---
## Bloque D — Relevamiento para decisión (solo informe, no implementar)
| # | Tema | Resultado esperado |
|---|---|---|
| D1 | Keycloak/OIDC en lugar del login propio | Un informe con los puntos de acople actuales (`modules/auth`, `middleware/auth.middleware.ts`) y los pasos para integrarse. |
| D2 | Almacenamiento S3/HCP en lugar de `tmpdir` y memoria | Lista de las rutas que guardan archivos (`actualizadores/buffers.ts`, `carga-semanal.routes.ts`) con tamaño típico de archivo y propuesta. |
| D3 | pnpm → NPM | Cantidad de cambios necesarios en `package.json`, Docker y Turbo. |
| D4 | Obelisco V2 (Bootstrap 5.3) vs. Tailwind actual | Cantidad de pantallas y componentes afectados. |
---
## Orden de ejecución
```
A1 → A2
  ↓
B2, B3, B6 (rápidos, independientes)
  ↓
B1, B4, B5, B7
  ↓
C1, C2, C5, C6 → C3, C4
  ↓
D1..D4 (informes)
```
## Definición de terminado
- Matriz de cumplimiento completa y actualizada con la v7.1.
- Los bloques A, B y C cerrados, con evidencia en la matriz.
- Los 4 informes del bloque D entregados a Jorge para decisión.
- `pnpm test` y `pnpm build` en verde.
- Nada destructivo: sin drops, sin cambio de rama principal, sin tags sin aprobación.
