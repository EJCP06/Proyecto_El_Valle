# Consejo Comunal El Valle

Sistema de gestión para consejos comunales. Permite registrar familias, miembros, viviendas, formularios y reportes, con control de acceso por rol y permisos, auditoría de cambios y respaldos de la base de datos.

El proyecto tiene dos paquetes independientes (no hay monorepo ni `package.json` en la raíz):

- `backend/` — API REST en NestJS 10 con PostgreSQL (`pg.Pool`) y Redis opcional.
- `frontend/` — aplicación Angular 21 (componentes standalone, Tailwind CSS v4).

---

## 1. Requisitos

- **Node.js 20 o superior** y npm.
- **PostgreSQL** escuchando en `localhost:5432`. Base de datos: `el_valle`.
- **Docker** (opcional) para Redis.
- **PostgreSQL client tools** (`pg_dump`, `pg_restore`, `psql`) en el `PATH` para respaldos y restauraciones.
- **Google Chrome** solo si vas a ejecutar las pruebas del frontend (`npm test`).

Verifica las herramientas:

```bash
node -v
npm -v
psql --version
pg_dump --version
```

---

## 2. Levantar el sistema paso a paso

### Paso 1 — Crear la base de datos

Con PostgreSQL encendido, crea la base si no existe:

```bash
psql -U postgres -c "CREATE DATABASE el_valle;"
```

> Si tu usuario o contraseña son distintos, ajusta luego `DATABASE_URL` en `backend/.env`.

### Paso 2 — Configurar el backend

```bash
cd backend
npm install
```

Crea el archivo de entorno a partir del ejemplo:

```bash
cp .env.example .env
```

Edita `backend/.env` con tus datos reales. Como mínimo:

```env
PORT=3002
DATABASE_URL=postgres://postgres:password@localhost:5432/el_valle
JWT_SECRET=una-clave-larga-y-secreta
NODE_ENV=development
REDIS_URL=redis://localhost:6380
```

> `EMAIL_*` y `TELEGRAM_*` son opcionales. Sin ellos la app funciona, pero no se pueden enviar códigos de recuperación por correo ni vincular Telegram.

### Paso 3 — Aplicar migraciones (y datos de prueba opcionales)

Con la base creada:

```bash
npm run migrate
```

Esto crea las tablas y deja registro de cada migración en `schema_migrations`. Las migraciones son idempotentes y viven en `backend/db/`.

Si quieres datos de prueba:

```bash
npm run seed
```

El seed carga consejos, familias, miembros, formularios y usuarios de prueba. Todos los usuarios del seed usan la contraseña `test123` (por ejemplo `admin@elvalle.com` y `vocero@elvalle.com`). Revísalo en `backend/db/seed.sql` antes de usarlo en una base real.

### Paso 4 — Iniciar Redis (opcional)

Redis guarda en caché las sesiones y los permisos para hacer más rápidas las peticiones. **Es opcional**: si no está disponible, el backend consulta PostgreSQL directamente.

```bash
cd backend
docker compose up -d
```

El `docker-compose.yml` levanta `redis:7-alpine` en el puerto **6380** del host (contenedor `el_valle_redis`), para no chocar con el 6379 que pueda usar otro proyecto. Si no tienes Docker, puedes omitir este paso o dejar `REDIS_URL` vacío en `.env`.

### Paso 5 — Compilar y arrancar el backend

```bash
cd backend
npm run build
npm start
```

El servidor queda en `http://localhost:3002`.

Para desarrollo con recarga automática:

```bash
npm run start:dev
```

Comprobaciones rápidas:

- Salud: `GET http://localhost:3002/health`
- Documentación Swagger: `http://localhost:3002/api/docs`

> El backend **no** ejecuta migraciones al arrancar. Si agregas una migración nueva, corre `npm run migrate` antes de iniciar.

### Paso 6 — Instalar y arrancar el frontend

En otra terminal:

```bash
cd frontend
npm install
npm start
```

El frontend queda en `http://localhost:4203`. El archivo `frontend/proxy.conf.js` envía todo lo que empieza por `/api` a `http://localhost:3002`, así que el backend **debe estar corriendo antes**.

Abre el navegador en `http://localhost:4203` e inicia sesión con un usuario del seed (`admin@elvalle.com` / `test123`) o con un usuario real de tu base.

> Si el backend no está en 3002, cambia el `target` en `frontend/proxy.conf.js`.

### Paso 7 — Compilar el frontend para producción (opcional)

```bash
cd frontend
npm run build
```

El resultado queda en `frontend/dist/el-valle-frontend`. Para publicarlo necesitas servir esos archivos con un servidor web y redirigir `/api` hacia el backend, porque `environment.apiUrl` es relativo (`/api`).

---

## 3. Cómo está estructurado el sistema

```
Proyecto_El_Valle/
├── backend/                 API REST NestJS (puerto 3002)
│   ├── db/                  Migraciones SQL, seed y scripts de seguridad
│   ├── scripts/             Respaldar y restaurar por línea de comandos
│   ├── backups/             Respaldos generados (ignorado en git)
│   ├── src/
│   │   ├── main.ts          Arranque, prefijo /api, CORS, Swagger
│   │   ├── app.module.ts    Registro de módulos y servicios globales
│   │   ├── common/          Código compartido: auth, caché, base de datos, auditoría, correo, Telegram, tareas
│   │   └── modules/         Módulos funcionales
│   ├── migrate.js           Aplica migraciones SQL
│   ├── seed.js              Carga datos de prueba
│   └── docker-compose.yml   Redis en el puerto 6380
├── frontend/                Aplicación Angular 21 (puerto 4203 en desarrollo)
│   └── src/app/
│       ├── core/            Servicios HTTP, guards, interceptor, modelos
│       ├── layout/          Barra lateral, navbar y layout del panel
│       ├── shared/          Componentes, servicio de confirmación y pipes reutilizables
│       └── features/        Pantallas por módulo funcional
├── AGENTS.md                Notas técnicas para agentes de desarrollo
└── README.md                Este documento
```

### Backend: `src/common/`

| Carpeta | Responsabilidad |
|---|---|
| `database/` | Conexión PostgreSQL con `pg.Pool`, estadísticas del pool y consultas (`DatabaseService`). |
| `cache/` | Cliente Redis opcional (`RedisService`): sesiones y permisos en caché. |
| `auth/` | `JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, `AlcanceService`, `PermissionService`, límites de intentos (`LoginRateLimitGuard`, `OtpRateLimitGuard`) y decoradores `@Roles` / `@RequirePermission`. |
| `audit/` | `AuditService` y `AuditInterceptor`: registran cambios en la tabla `auditoria`. |
| `filters/` | Filtro global de errores HTTP con formato uniforme (`success: false`, `message`). |
| `middleware/` | `IpValidationMiddleware`: bloqueo por IP y lista blanca (`IP_PERMITIDAS` en `configuracion`). |
| `validators/` | Reglas de contraseña fuerte. |
| `jobs/` | `CleanupService`: depura sesiones cada 60 s y respaldos antiguos cada 6 h. |
| `mail/` | `MailService`: envío de correos SMTP con nodemailer para códigos OTP. |
| `telegram/` | `TelegramService` (envío de mensajes) y `TelegramBotService` (bot con long-polling para vincular cuentas). |

### Backend: `src/modules/`

| Módulo | Rutas base | Qué hace |
|---|---|---|
| `auth` | `/api/auth` | Login, logout, perfil, cambio de contraseña y acceso del usuario. |
| `usuarios` | `/api/auth/usuarios`, `/api/auth/permisos` | Gestión de usuarios (solo admin): crear, editar, desactivar, asignar consejos y permisos. |
| `recuperacion` | `/api/auth/recuperacion` | Recuperación de contraseña por correo o Telegram (OTP) y vinculación de Telegram. |
| `preguntas-seguridad` | `/api/preguntas-seguridad` | Preguntas y respuestas de seguridad del perfil y recuperación de contraseña con ellas. |
| `consejos` | `/api/consejos` | CRUD de consejos comunales. |
| `familias` | `/api/familias` | CRUD de familias (viviendas), limitado a los consejos del vocero. |
| `miembros` | `/api/miembros` | CRUD de miembros del hogar. |
| `catalogos` | `/api/catalogos` | Catálogos del sistema (parentescos, ocupaciones, tipos de vivienda, etc.). Lectura autenticada, escritura admin. |
| `configuracion` | `/api/configuracion` | Parámetros del sistema; lectura autenticada y escritura admin. Incluye intentos por IP. |
| `formularios` | `/api/formularios` | Formularios, preguntas, asignaciones a familias y respuestas. |
| `reportes` | `/api/reportes` | Catálogo de consultas, estadísticas del panel, ruta legada `/api/reportes?tipo=...` y exportación XLSX/PDF. |
| `auditoria` | `/api/auditoria` | Consulta paginada y filtrada de la bitácora (solo admin). |
| `backup` | `/api/backup` | Listar, crear, verificar, descargar, eliminar y restaurar respaldos (solo admin). |
| `health` | `/health` | Estado del servicio, Redis y pool de base de datos. |

### Cómo se procesa una petición

1. **Frontend**: los guards `authGuard`, `roleGuard` y `permissionGuard` protegen las rutas. `auth.interceptor` agrega el token `Authorization: Bearer`. Un 401 cierra la sesión y redirige a `/login`.
2. **IP y validación**: `IpValidationMiddleware` revisa la IP contra `configuracion.IP_PERMITIDAS` (los localhost siempre pasan).
3. **Autenticación**: `JwtAuthGuard` verifica el JWT, busca la sesión en Redis (`ev:sess:<jti>`) y, si no está, en PostgreSQL (`sesiones_usuario`). Sesión revocada o inactiva → 401 con `SESSION_REVOKED` o `SESSION_INACTIVE`.
4. **Autorización**: `RolesGuard` (`admin` / `vocero`) y `PermissionsGuard` (`módulo/acción`). Los permisos se guardan en Redis (`ev:perm:<usuarioId>`) y se invalidan al cambiarlos.
5. **Alcance del vocero**: `AlcanceService` limita las consultas y escrituras a los consejos asignados en `usuarios_consejos`. El admin ve todo.
6. **Auditoría**: auth, usuarios, configuración, backup y exportaciones registran la acción explícitamente. El resto de escrituras se audita con `AuditInterceptor`. Las rutas `/api/auth`, `/api/preguntas-seguridad`, `/api/configuracion` y `/api/backup` se excluyen del interceptor para no duplicar registros.

### Roles y permisos

Solo existen dos roles:

- **`admin`**: administra usuarios, consejos, configuración, auditoría, respaldos y todos los datos.
- **`vocero`**: carga información de viviendas, familias y miembros, y responde formularios **solo en los consejos que tiene asignados**. Ve y exporta reportes de sus consejos.

Los permisos finos son pares **módulo / acción** (por ejemplo `familias.editar`, `reportes.exportar`) asignados por usuario. La migración `permisos_vocero_v1` deja unos permisos base para los voceros activos.

### Base de datos (tablas principales)

- **Usuarios y acceso**: `usuarios`, `usuarios_consejos`, `permisos`, `usuarios_permisos`, `sesiones_usuario`, `preguntas_seguridad`, `recuperacion_clave`, `telegram_pending_links`.
- **Comunidad**: `consejos_comunales`, `familias`, `miembros`.
- **Formularios**: `formularios`, `preguntas`, `asignaciones`, `respuestas`.
- **Catálogos**: `cat_parentescos`, `cat_estados_civiles`, `cat_niveles_educativos`, `cat_ocupaciones`, `cat_tipos_vivienda`, `cat_tipos_discapacidad`, `cat_preguntas_seguridad`.
- **Sistema**: `configuracion`, `auditoria`, `schema_migrations`.

Detalles importantes del modelo:

- Las respuestas de formularios se guardan por `pregunta.id` (no por el texto de la etiqueta).
- Al editar un formulario, las preguntas se desactivan (`preguntas.activo`) en lugar de borrarse.
- Las respuestas son únicas por asignación y miembro (`uq_respuestas_asignacion_miembro`).
- Consultas como "niños de 1 a 15 años con representante" se resuelven con los datos base y el catálogo de reportes, sin crear formularios nuevos.

### Frontend: `src/app/`

- `core/services/`: un servicio HTTP por módulo (`auth`, `usuarios`, `familias`, `miembros`, `formularios`, `reportes`, `auditoria`, `backup`, etc.).
- `core/guards/`: `auth.guard.ts`, `role.guard.ts`, `permission.guard.ts`.
- `core/interceptors/auth.interceptor.ts`: agrega el token y maneja el 401.
- `core/utils/http-error.ts`: `apiErrorMessage(err, fallback)` extrae el mensaje de error del backend (unifica el manejo de errores en todas las pantallas).
- `features/`: pantallas de `auth` (login y recuperación), `dashboard`, `consejos-comunales`, `familias`, `miembros`, `formularios`, `reportes`, `usuarios`, `auditoria`, `backup`, `configuracion`, `seguridad-red`, `perfil` e `inicio`.
- `layout/`: barra lateral, barra superior y contenedor del panel.
- `shared/`: componentes, servicio de confirmación y pipes reutilizables.

Cada componente Angular tiene su TypeScript separado de la plantilla: `x.component.ts` + `x.component.html` (y `x.component.css` solo si necesita estilos propios), igual que en Nuvi.

#### Componentes compartidos del frontend (`shared/`)

Las pantallas de listado usan una librería de componentes reutilizables (mismo enfoque que Nuvi, adaptado al diseño de El Valle con Tailwind v4, modo oscuro y Lucide).

| Componente | Selector | Para qué sirve |
|---|---|---|
| Cabecera de página | `app-cabecera-pagina` | Título, subtítulo, error, buscador, filtros con búsqueda, switch de inactivos y botón de crear. Revisa `modulo` contra `AuthService.hasPermission`. |
| Tabla dinámica | `app-tabla-dinamica` | Tabla configurable por columnas (`ColumnaTabla`), estado de carga con esqueleto, estado vacío, badges de estado, acciones y paginación. |
| Celda personalizada | `ng-template[appTablaCelda]` | Plantilla propia para una columna, por ejemplo `acciones`. |
| Modal de formulario | `app-modal-formulario` | Formulario modal a partir de `CampoFormulario` (texto, número, fecha, email, teléfono, área de texto, select, checkbox). Valida obligatorios y emite `guardar`. |
| Campo personalizado | `ng-template[appModalCampo]` | Plantilla propia para un campo del modal. |
| Modal de confirmación | `app-modal-confirmacion` | Ya está montado en `app.html`. Se abre con `ConfirmService.ask(...)`. |
| Select | `app-autocomplete-select` | Selector único del proyecto: filtro por texto, teclado, limpiar selección y cierre al hacer clic fuera. Usa `[(ngModel)]` con `[options]` (`{ value, label }[]`) o `[items]`/`[(value)]`. |
| Paginación | `app-pagination` | « página / total ». Se usa dentro de la tabla dinámica y en pantallas con paginación propia. |

También hay en `shared/`:

- `pipes/paginate.pipe.ts` (`paginate`): paginación local de las tarjetas de `formulario-list` (las tablas ya usan `app-tabla-dinamica`).
- `services/confirm.service.ts`: `ConfirmService` para pedir confirmación (`ask` / `alert`). `NotificationService.confirm` también lo usa.

Ejemplo corto de una pantalla de listado:

```html
<app-cabecera-pagina
  titulo="Consejos Comunales"
  subtitulo="Administra los consejos comunales."
  modulo="consejos"
  textoBoton="+ Nuevo consejo"
  [mostrarBusqueda]="true"
  [busqueda]="searchQuery"
  (busquedaChange)="onSearchChange($event)"
  (crear)="openModal()"
></app-cabecera-pagina>

<app-tabla-dinamica
  [columnas]="columnas"
  [datos]="consejosFiltrados"
  modulo="consejos"
  [cargando]="loading()"
>
  <ng-template appTablaCelda="acciones" let-fila>
    <button (click)="openEdit(fila)">Editar</button>
  </ng-template>
</app-tabla-dinamica>
```

Confirmación antes de eliminar:

```ts
if (!(await this.confirm.ask({ tone: 'danger', titulo: 'Eliminar', mensaje: '¿Eliminar el registro?', confirmarTexto: 'Eliminar' }))) return;
```

Las pantallas `configuracion` (catálogos), `consejos-comunales` (listado) y `auditoria` ya usan estos componentes. Las demás pantallas siguen con su diseño actual y pueden migrarse de a poco.

Los estilos base de estos componentes (`.card`, `.form-input`, `.form-label`, `.badge`, `.btn-primary`, `.btn-secondary`, `.btn-danger`, esqueleto y animaciones) están en `src/tailwind-input.css`. Si los cambias, regenera `src/styles.css` con:

```bash
cd frontend && node node_modules/@tailwindcss/cli/dist/index.mjs -i src/tailwind-input.css -o src/styles.css
```

---

## 4. Variables de entorno del backend

Archivo: `backend/.env` (no se sube a git; ver `.env.example`).

| Variable | Obligatoria | Descripción |
|---|---|---|
| `PORT` | No | Puerto del backend. Por defecto `3002`. |
| `DATABASE_URL` | Sí | Cadena de conexión PostgreSQL, por ejemplo `postgres://usuario:clave@localhost:5432/el_valle`. |
| `JWT_SECRET` | Sí | Clave para firmar los tokens de sesión. Cámbiala en producción. |
| `NODE_ENV` | No | `development` o `production`. En producción Swagger se oculta salvo `ENABLE_SWAGGER=true`. |
| `REDIS_URL` | No | Por ejemplo `redis://localhost:6380`. Si falta o Redis no responde, se usa PostgreSQL directo. |
| `DB_POOL_MAX`, `DB_POOL_MIN`, `DB_POOL_IDLE_TIMEOUT_MS`, `DB_POOL_CONNECTION_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS` | No | Ajustes del pool de PostgreSQL. |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | No | SMTP para códigos OTP de recuperación. |
| `TELEGRAM_ENABLED` | No | `true` para activar el bot de Telegram. |
| `TELEGRAM_BOT_TOKEN` | No | Token del bot de Telegram. |

También se leen parámetros desde la tabla `configuracion` de la base (por ejemplo `ORIGENES_PERMITIDOS`, `IP_PERMITIDAS`, `RETENCION_BACKUPS_DIAS`, `NOMBRE_SISTEMA`, `MOSTRAR_DATOS_SENSIBLES_EN_REPORTES`, `MAX_INTENTOS_LOGIN`, `TIEMPO_BLOQUEO_MIN`).

---

## 5. Respaldos de la base de datos

Los respaldos se guardan en `backend/backups/` (relativo al directorio donde se ejecuta el backend). La retención automática se controla con `RETENCION_BACKUPS_DIAS` (por defecto 30 días); siempre se conserva el respaldo más reciente.

**Desde la aplicación** (usuario admin): módulo Backup. Permite crear (completo, estructura, datos, tablas o SQL plano), verificar, descargar, eliminar y restaurar un respaldo o un archivo subido. Restaurar exige confirmación porque sobrescribe la base.

**Desde la terminal** (dentro de `backend/`):

```bash
# Respaldo comprimido (.dump)
npm run backup

# Respaldo en SQL plano (.sql)
npm run backup -- --sql

# Listar respaldos disponibles
npm run restore

# Ver contenido de un .dump
npm run restore -- archivo.dump --list

# Restaurar (pide confirmación; usa --yes para omitirla)
npm run restore -- archivo.sql
```

---

## 6. Pruebas

El repositorio no incluye pruebas automáticas ni configuración de tests (se retiraron Karma, Jasmine y los archivos de prueba del frontend). Las comprobaciones se hacen con `npm run build` en `frontend/` y `backend/`, y con pruebas manuales en la aplicación: `GET /health` en `http://localhost:3002/health`.

---

## 7. Problemas frecuentes

- **Puerto 3002 ocupado**: cambia `PORT` en `backend/.env` y el `target` de `frontend/proxy.conf.js`.
- **El frontend muestra error de red**: verifica que el backend esté corriendo en 3002 y que `proxy.conf.js` apunte a ese puerto.
- **Redis caído**: no es un error; el backend sigue funcionando contra PostgreSQL. Revisa `GET /health` para ver `"redis": "disabled"` o `"down"`.
- **401 con `SESSION_REVOKED`**: el sistema usa sesión única; iniciar sesión en otro navegador revoca la sesión anterior.
- **401 con `SESSION_INACTIVE`**: la sesión se cerró por inactividad (5 minutos).
- **403 por IP**: la IP actual no está en `configuracion.IP_PERMITIDAS`; los localhost siempre pasan.
- **403 por permisos**: el usuario no tiene el permiso `módulo/acción` requerido o no es admin.
- **Tabla o columna inexistente**: ejecuta `cd backend && npm run migrate`.
- **Correo OTP no llega**: revisa `EMAIL_*` en `.env`. Si no hay SMTP configurado, la recuperación por correo falla; el resto del sistema funciona.
- **Bot de Telegram no responde**: requiere `TELEGRAM_ENABLED=true`, `TELEGRAM_BOT_TOKEN` válido y salida a `api.telegram.org`.

---

## 8. Notas para producción

- Cambia `JWT_SECRET` por un valor secreto y largo.
- Usa un **rol de PostgreSQL limitado** (no `postgres`) con permisos solo sobre la base `el_valle`.
- No cargues datos de prueba (`seed.sql`) en producción.
- Publica el build del frontend con un servidor web y redirige `/api` al backend.
- Configura `ORIGENES_PERMITIDOS` en la tabla `configuracion` con el dominio real del frontend.
- Guarda los respaldos fuera del servidor o en un volumen con copia de seguridad.
- Restringe el acceso a `backend/.env` y a `backend/backups/`.
