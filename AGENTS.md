# Consejo Comunal El Valle — agent notes

Two independent packages, **no workspace root** and no monorepo tooling. Work in one package at a time.

- `backend/` — NestJS 10 REST API (`main: dist/main`), PostgreSQL via `pg.Pool`, Redis opcional.
- `frontend/` — Angular 21 standalone app (`src/main.ts`), Tailwind v4. No test setup (Karma/Jasmine removed).

There is no CI, no pre-commit, and no root `package.json`. The old Express backend was retired; it remains only in git history.

## Backend (`backend/`)

**Prerequisites:** PostgreSQL running locally on `5432` with database `el_valle`. Redis is optional: `docker-compose.yml` starts `redis:7-alpine` on port **6380** (`REDIS_URL=redis://localhost:6380`). Create `backend/.env` from `.env.example` (a local copy already exists with `postgres:password@localhost:5432`, `JWT_SECRET`, `EMAIL_*`, `TELEGRAM_*`).

**Commands** (run inside `backend/`):
- `npm run migrate` — apply idempotent SQL migrations from `db/` (tracked in `schema_migrations`). Run this before starting if new migrations were added.
- `npm run build` — `nest build` → `dist/`
- `npm start` — `node dist/main`, port **3002** (build first)
- `npm run start:dev` — `nest start --watch`
- `npm run seed` — load `db/seed.sql` test data
- `npm run backup` / `npm run restore` — CLI scripts in `scripts/` (writes to gitignored `backups/`); `--sql` for plain SQL, `restore -- <archivo> [--yes] [--list]`

**Startup behavior:**
1. Connects the PostgreSQL pool (fails if DB is down).
2. Loads CORS origins from `configuracion` (`ORIGENES_PERMITIDOS`; defaults `localhost:4203`, `:3002`, `127.0.0.1:4203`), refreshes every 60 s.
3. Starts the Telegram long-polling bot when `TELEGRAM_ENABLED=true` and `TELEGRAM_BOT_TOKEN` is set.
4. Starts cleanup jobs: sessions every 60 s (revokes inactive/expired in `sesiones_usuario`) and backups every 6 h (`RETENCION_BACKUPS_DIAS`).
5. Listens on `PORT` (3002).

**Gotchas:**
- `IpValidationMiddleware` runs before routes. Localhost IPs pass; if `IP_PERMITIDAS` is set in `configuracion`, other IPs get 403.
- Auth is JWT (`Authorization: Bearer`), single-session: logging in elsewhere revokes previous sessions; 401 returns `SESSION_REVOKED` / `SESSION_INACTIVE`.
- Roles: `admin`, `vocero` (DB check constraint `usuarios_rol_check`).
- Rate limits: login 10 / 15 min per IP (`LoginRateLimitGuard`); OTP verification 5 / 15 min per IP (`OtpRateLimitGuard`).
- Swagger docs at `/api/docs`. Health check at `/health`.
- Backup files are stored in `backend/backups` (relative to the process cwd). `backend/backups/` is gitignored.
- No test scripts exist for the backend — do not run `npm test` there.

**Module layout:**
```
src/
  main.ts, app.module.ts
  common/  auth/ cache/ database/ audit/ filters/ validators/ middleware/ jobs/ mail/ telegram/
  modules/ auth/ usuarios/ health/ consejos/ familias/ miembros/ catalogos/ configuracion/
           formularios/ reportes/ auditoria/ backup/ recuperacion/ preguntas-seguridad
```

## Frontend

**Commands** (run inside `frontend/`):
- `npm start` / `ng serve` — dev server. `proxy.conf.js` proxies `/api` → `http://localhost:3002`, so `backend` **must** be running on port 3002.
- `npm run build` — `ng build` (production by default) → `dist/el-valle-frontend`; size budgets: 500kB warning / 1MB error initial.
- No test command, no `.spec.ts`, no Karma/Jasmine setup.

**Gotchas:**
- `environment.apiUrl` is `/api` (relative) — only works through the proxy in dev; production serving must prefix `/api` itself.
- Auth: `auth.interceptor` adds `Bearer` token from `AuthService`; 401 → logout → `/login`.
- Route protection: `auth.guard`, `role.guard` (`roles: ['admin']` for usuarios/auditoria/backup/seguridad-red), `permission.guard` (`data: { module, action }`).
- Components are standalone; routes are lazy-loaded in `app.routes.ts`.
- **Separate TypeScript from templates**: every component uses `templateUrl: './x.component.html'` (and `styleUrl` only when it needs its own CSS). Do not put inline `template:` in components.
- **Shared UI components** (`src/app/shared/components/`): reuse them for list/CRUD pages instead of writing tables/modals by hand (same pattern as Nuvi, styled for El Valle).
  - `cabecera-pagina` (title, search, filters, inactive switch, create button; permission via `modulo` input)
  - `tabla-dinamica` (+ `appTablaCelda` templates) — columns via `ColumnaTabla`, skeleton, empty state, actions, pagination (uses `app-pagination`)
  - `modal-formulario` (+ `appModalCampo` templates) — fields via `CampoFormulario`
  - `modal-confirmacion` — mounted once in `app.html`; open with `ConfirmService.ask(...)` from `shared/services/confirm.service.ts`
  - `autocomplete-select` (single select for the whole app: `[(ngModel)]` + `[options]`, or `[items]`/`[(value)]`), `pagination`
  - pipe `paginate` (only for the card grid in `formulario-list`; tables use `tabla-dinamica`)
- **Error messages**: use `apiErrorMessage(err, fallback)` from `core/utils/http-error.ts` instead of reading `err.error.message` by hand.
- Base classes for shared components (`.card`, `.form-input`, `.form-label`, `.badge`, `.btn-primary`, `.btn-secondary`, `.btn-danger`, `.btn-sm`, `.skeleton-shimmer`, animations) live in `src/tailwind-input.css`. After editing that file, regenerate `src/styles.css`: `node node_modules/@tailwindcss/cli/dist/index.mjs -i src/tailwind-input.css -o src/styles.css` (the `.bin/tailwindcss` shim has no execute permission).
- All list/detail pages use the shared components: `configuracion`, `consejos-comunales` (list), `auditoria`, `seguridad-red`, `backup`, `reportes`, `usuarios`, `familias` (list and detail) and `formulario-list` (header only; its cards keep `app-pagination`).

## Shared auth/session model

- JWT access token; logout clears session and redirects to `/login`.
- Users belong to consejos; permissions are module/action pairs stored per user.
- Password recovery by email (SMTP via `EMAIL_*`) or Telegram (bot codes in `telegram_pending_links`), plus security questions.

## What to avoid

- Don't assume a root install step: `npm install` must run separately in `backend/` and `frontend/`.
- Don't start the frontend dev server before the backend (proxy targets `localhost:3002`).
- Nest does not run migrations on startup: run `npm run migrate` after adding SQL migrations.
- Don't edit `db/init.sql` expecting it to re-run on existing databases — migrations are tracked in `schema_migrations` and skipped if already applied.

## Modelo funcional del sistema (decidido con el usuario)

- **Solo dos roles**: `admin` y `vocero`. No crear más roles. Las diferencias finas se manejan con permisos por usuario (módulo/acción).
- **El vocero llena la información**: el vocero visita las viviendas, pregunta y carga los datos en el sistema. Las personas de la comunidad no llenan formularios por sí mismas.
- **El vocero solo trabaja en sus consejos**: `usuarios_consejos` limita qué familias ve y edita. El admin ve todo.
- **Dos tipos de información**:
  - Datos base de la comunidad (`familias`, `miembros`, vivienda): columnas fijas, editables.
  - Datos adicionales que pide una institución: encuestas en `formularios`/`preguntas`/`respuestas`.
- **Consultas de instituciones** (ej.: "niños de 1 a 15 años con representante"): se resuelven con los datos base y el catálogo de `reportes` (edad calculada de `fecha_nacimiento`, filtros de edad, columna `representante`), no creando formularios nuevos. Solo se crea un formulario cuando piden un dato que nunca se guardó.
- **Editable con trazabilidad**: editar sí, pero todo cambio deja rastro en `auditoria` (usuario, entidad, valor anterior y nuevo cuando aplique).

## Arquitectura y estado (migración completada)

- Monolito modular NestJS (`backend/`) con `pg.Pool` directo, Redis opcional con `ioredis`, sin TypeORM ni SSO externo.
- Cadena de guards y caché:
  1. Frontend: `authGuard` → `roleGuard` → `permissionGuard`; interceptor Bearer; 401 → logout.
  2. `JwtAuthGuard`: verifica JWT, busca la sesión en Redis (`ev:sess:<jti>`); si falta, consulta PostgreSQL con el pool y la cachea. Revocada o inactiva (5 min) → 401.
  3. `RolesGuard` y `PermissionsGuard` (`@Roles`, `@RequirePermission`); permisos en Redis (`ev:perm:<userId>`), invalidados al cambiar permisos.
  4. Auditoría explícita en auth/usuarios/configuración/backup/reportes y automática por interceptor para el resto de escrituras (excluye `/api/auth`, `/api/preguntas-seguridad`, `/api/configuracion`, `/api/backup`).
- Redis es opcional: sin `REDIS_URL` o sin Redis activo, el sistema funciona contra PostgreSQL.
- Fases completadas: F1 scaffold + auth/usuarios; F2 consejos/familias/miembros/catalogos/configuracion; F3 formularios (respuestas por `pregunta.id`, preguntas desactivadas); F4 reportes/auditoria/backup; F5a recuperación y preguntas de seguridad con correo/Telegram; F5b proxy a 3002 y retiro de Express.
- Migraciones agregadas en F3: `formularios_v3` (columna `preguntas.activo`, claves de `respuestas` convertidas de etiqueta a `pregunta.id`, índice único `uq_respuestas_asignacion_miembro` con `COALESCE(miembro_id,0)`) y `permisos_vocero_v1` (permisos base de voceros + `formularios.editar`).
- `POST /api/formularios/responder/:id` valida que cada clave de `respuestas` sea un `pregunta.id` del formulario (`INVALID_QUESTION_KEYS` si no); el frontend usa `campo.id` como clave.
- Permisos de voceros (migración `permisos_vocero_v1`): todos los voceros activos tienen dashboard ver, consejos ver, familias/miembros ver-crear-editar, formularios ver-editar, reportes ver-exportar.
- En `backend`, los catálogos se leen con solo estar autenticado (para no romper los formularios) y solo el admin escribe. Configuración: lectura autenticada, escritura admin. Consejos/familias/miembros/reportes usan `PermissionsGuard` y `AlcanceService`.
- La app NO debe conectarse como `postgres` en producción; usar un rol limitado (pendiente).
