# Documentación — SRRHH v2

Índice de la carpeta `Doc/`. Para entender el proyecto empezar por el [README raíz](../README.md).

## Por dónde empezar

| Si necesitás… | Leé |
| --- | --- |
| Entender la arquitectura del backend | `Contratos/Contrato_Back.md`, `Contratos/Contrato_Tecnologias.md` |
| Entender el modelo de datos | `Contratos/Contrato_Datos.md`, `Contratos/ESTRUCTURA_BD.md` |
| Entender la lógica de cargos y concursos | `Contratos/Contrato_Logica_Cargo.md`, `Contratos/Contrato_Concursos_CPH.md` |
| Levantar el proyecto en tu máquina | `Desarrollo/ARRANQUE_LOCAL.md` |
| Desplegar a producción | `Desarrollo/DEPLOY_PRODUCCION.md` |
| Saber qué se hizo y qué falta | `Planificacion/PLAN_SCRUM_2026.md` |

## Estructura

### `Contratos/` — contratos técnicos y de diseño

Documentos de referencia que describen cómo funciona cada parte del sistema. Son la fuente para decisiones de diseño.

- **Arquitectura:** `Contrato_Back.md` (API), `Contrato_Front.md` (web), `Contrato_Tecnologias.md`, `Contrato_Repositorios.md`, `Contrato_Docker.md`, `Contrato_Diseño.md`.
- **Datos:** `Contrato_Datos.md`, `ESTRUCTURA_BD.md`, `Esquema_Datos_Portal_Inscripciones.md`.
- **Dominio:** `Contrato_Logica_Cargo.md`, `Contrato_Concursos_CPH.md`, `Contrato_Retenciones.md`, `Contrato_Alta_Cargos.md` (alta manual de cargos).
- **Padrón:** `Contrato_Padron.md`, `Contrato_Dotaneitor.md` (servicio Python del padrón, en retiro).

### `Desarrollo/` — guías operativas

- `ARRANQUE_LOCAL.md` — cómo levantar API y web en desarrollo.
- `DEPLOY_PRODUCCION.md` — deploy (Render, Vercel, Docker) y migraciones. Incluye las "trampas de despliegue" de la sección 7.
- `SYNC_CARGOS_MSGC_DISENO_FASES_2_6.md` — diseño de la sincronización de cargos con el MSGC.
- `EXPORTABLE_DOTACION_COLUMNAS_PENDIENTES.md` — columnas pendientes del exportable de dotación.
- `ASI/` — estándar de desarrollo ASI ES0901 (v6.3), que rige el repositorio, el changelog y los tags.

### `Planificacion/` — plan y sprints

- `PLAN_SCRUM_2026.md` — **fuente de verdad** de sprints, tareas y alcance. Tiene el estado de cada sprint.
- `Sprints/` — un documento por sprint o tanda de trabajo, con el detalle de tareas y decisiones.
- `Historico/` — planificación de etapas ya cumplidas.

### `Referencias/` — análisis y consultas

- `CONSULTAS_VERIFICACION_PADRON.md`, `SUBESTADOS_CONCURSO_CPH.md`, `SPRINT_24_consultas_RRHH.md` — análisis y reglas de negocio de los procesos de RRHH.
- `POU/` — ocupación de la planta POU y diferencias contra el decreto 315-22 (CSV de base, detalle y retenidos).
- `Archivos_semanales/` — planillas de entrada de la carga semanal (cargos, bajas, árbol de salud, ocupación POU). Las planillas no se versionan.
- `Minutas/` — minutas de reuniones sobre el sistema de inscripciones a concursos.

Las planillas operativas (`.xlsx`, `.csv`, `.pdf` de padrones y dotación) **no se versionan**: están en `.gitignore` y se comparten a mano.

### `Normas/` — normativa de referencia

Decretos, leyes, boletines y estructuras organizacionales usados para modelar el sistema. **No se versiona** (ver `.gitignore`); se mantiene localmente.

### `Prototipos/` — prototipos

Maquetas HTML/JS, por ejemplo del organigrama. Ver `Prototipos/README.md` para cómo generar sus datos.

### `Integracion/` — ejemplos de integración

Archivos de ejemplo para integraciones (por ejemplo, `concursos_ejemplo.json`).

## Convenciones

- **Changelog:** `CHANGELOG.md` en la raíz, según el formato Keep a Changelog y el Anexo I del estándar ASI.
- **Commits:** en español, con el prefijo del tipo de cambio (`feat`, `fix`, `docs`, `refactor`, `test`).
- **Sprints:** cada cambio importante queda referenciado en `PLAN_SCRUM_2026.md`.
