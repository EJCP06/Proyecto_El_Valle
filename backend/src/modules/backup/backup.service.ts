import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { QueryCacheService } from '../../common/cache/query-cache.service';
import { RedisService } from '../../common/cache/redis.service';
import { DatabaseService } from '../../common/database/database.service';
import { SESSION_CACHE_TTL_S, SESSION_KEY } from '../../common/auth/auth.constants';

const execFileAsync = promisify(execFile);

const EXT_VALIDAS = /^[\w.\- ]+\.(dump|sql)$/i;
const TABLA_VALIDA = /^[a-zA-Z_][a-zA-Z0-9_.]*$/;
const MAX_BUFFER = 512 * 1024 * 1024;

export function backupError(message: string, status = 400): HttpException {
  return new HttpException({ success: false, message: String(message ?? 'Error en respaldo') }, status);
}

export function sanitizarArchivo(archivo: string): string {
  if (!archivo) throw backupError('Nombre de archivo requerido', 400);
  const nombre = path.basename(String(archivo));
  if (nombre !== String(archivo) || !EXT_VALIDAS.test(nombre)) {
    throw backupError('Nombre de archivo no válido', 400);
  }
  return nombre;
}

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function formatoBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`;
  return `${bytes} B`;
}

function normalizarTablas(tablas: any): string[] {
  let raw: string[] = [];
  if (Array.isArray(tablas)) {
    raw = tablas.filter(Boolean).map(String);
  } else if (typeof tablas === 'string' && tablas.trim()) {
    let eraJsonArray = false;
    try {
      const parsed = JSON.parse(tablas);
      if (Array.isArray(parsed)) {
        eraJsonArray = true;
        raw = parsed.filter(Boolean).map(String);
      }
    } catch {
      // no es JSON, se separa por comas
    }
    if (!eraJsonArray) {
      raw = tablas.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }
  for (const t of raw) {
    if (!TABLA_VALIDA.test(t)) {
      throw backupError(`Nombre de tabla no válido: "${t}"`, 400);
    }
  }
  return raw;
}

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  readonly backupDir: string;

  constructor(
    private readonly config: ConfigService,
    private readonly queryCache: QueryCacheService,
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
  ) {
    this.backupDir = path.resolve(process.cwd(), 'backups');
  }

  async listarTablas(): Promise<string[]> {
    const res = await this.db.query(
      `SELECT tablename
         FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename != 'schema_migrations'
        ORDER BY tablename ASC`,
      [],
      { cache: false },
    );
    return res.rows.map((r) => String(r.tablename));
  }

  private get dbUrl(): string {
    return process.env.DATABASE_URL || this.config.get<string>('DATABASE_URL') || '';
  }

  /**
   * Construye variables de entorno PG* para no exponer la contraseña en `ps`/cmdline.
   */
  private pgEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env };
    if (!this.dbUrl) return env;
    try {
      const u = new URL(this.dbUrl);
      if (u.hostname) env.PGHOST = u.hostname;
      if (u.port) env.PGPORT = u.port;
      if (u.username) env.PGUSER = decodeURIComponent(u.username);
      if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
      const db = u.pathname.replace(/^\//, '');
      if (db) env.PGDATABASE = decodeURIComponent(db);
    } catch {
      // fallback si DATABASE_URL no es URI estándar
    }
    return env;
  }

  private get dbName(): string {
    try {
      return decodeURIComponent(new URL(this.dbUrl).pathname.replace(/^\//, '')) || 'el_valle';
    } catch {
      return 'el_valle';
    }
  }

  private asegurarDirectorio(): string {
    if (!fs.existsSync(this.backupDir)) fs.mkdirSync(this.backupDir, { recursive: true });
    return this.backupDir;
  }

  private rutaDe(archivo: string): string {
    const nombre = sanitizarArchivo(archivo);
    const ruta = path.join(this.backupDir, nombre);
    if (!fs.existsSync(ruta)) {
      throw backupError(`El respaldo "${nombre}" no existe`, 404);
    }
    return ruta;
  }

  private leerMetadatos(archivo: string): any {
    const rutaJson = path.join(this.backupDir, `${archivo}.json`);
    if (!fs.existsSync(rutaJson)) return null;
    try {
      return JSON.parse(fs.readFileSync(rutaJson, 'utf8'));
    } catch {
      return null;
    }
  }

  async crearBackup({ tipo = 'completo', formato, tablas = [] }: any = {}) {
    const dir = this.asegurarDirectorio();
    const base = `elvalle_${timestamp()}`;

    const formatoNormalizado = String(formato ?? (tipo === 'sql' ? 'sql' : 'dump')).toLowerCase();
    const esSql = formatoNormalizado === 'sql';
    const ext = esSql ? 'sql' : 'dump';
    const archivo = `${base}.${ext}`;
    const ruta = path.join(dir, archivo);

    const args = ['--no-password', '--file', ruta, this.dbName];
    args.push(esSql ? '--format=plain' : '--format=custom');

    if (tipo === 'estructura') args.push('--schema-only');
    if (tipo === 'datos') args.push('--data-only');
    if (tipo === 'tablas') {
      const lista = normalizarTablas(tablas);
      if (lista.length === 0) {
        throw backupError('Debe indicar al menos una tabla para un respaldo por tablas', 400);
      }
      for (const t of lista) args.push('--table', t);
    }

    try {
      const { stdout, stderr } = await execFileAsync('pg_dump', args, {
        maxBuffer: MAX_BUFFER,
        windowsHide: true,
        env: this.pgEnv(),
      });
      if (stderr && stderr.trim()) this.logger.log(stderr.trim());
      if (stdout && stdout.trim()) this.logger.log(stdout.trim());
    } catch (error: any) {
      if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
      throw backupError(error.stderr || error.message, 500);
    }

    const stats = fs.statSync(ruta);
    const metadatos = {
      archivo,
      tipo,
      formato: esSql ? 'sql' : 'custom',
      creado_en: new Date().toISOString(),
      tamaño_bytes: stats.size,
      base_datos: this.dbUrl ? this.dbUrl.split('@').pop() : null,
    };
    fs.writeFileSync(`${ruta}.json`, JSON.stringify(metadatos, null, 2), 'utf8');

    return { ...metadatos, tamaño_formateado: formatoBytes(stats.size) };
  }

  listarBackups() {
    if (!fs.existsSync(this.backupDir)) return [];
    const archivos = fs
      .readdirSync(this.backupDir)
      .filter((f) => /\.(dump|sql)$/i.test(f))
      .sort()
      .reverse();

    return archivos.map((archivo) => {
      const meta = this.leerMetadatos(archivo);
      const stats = fs.statSync(path.join(this.backupDir, archivo));
      return {
        archivo,
        formato: meta?.formato ?? (archivo.endsWith('.sql') ? 'sql' : 'custom'),
        tipo: meta?.tipo ?? 'completo',
        creado_en: meta?.creado_en ?? stats.mtime.toISOString(),
        tamaño_bytes: meta?.tamaño_bytes ?? stats.size,
        tamaño_formateado: formatoBytes(meta?.tamaño_bytes ?? stats.size),
        base_datos: meta?.base_datos ?? null,
      };
    });
  }

  estadisticas() {
    const backups = this.listarBackups();
    const hoy = new Date().toISOString().slice(0, 10);
    const tamaño_total = backups.reduce((acc, b) => acc + (b.tamaño_bytes || 0), 0);
    const porDia = backups.reduce((acc: Record<string, number>, b: any) => {
      const dia = (b.creado_en || '').slice(0, 10);
      if (!dia) return acc;
      acc[dia] = (acc[dia] || 0) + 1;
      return acc;
    }, {});

    return {
      total: backups.length,
      total_hoy: backups.filter((b: any) => (b.creado_en || '').slice(0, 10) === hoy).length,
      tamaño_total_bytes: tamaño_total,
      tamaño_total_formateado: formatoBytes(tamaño_total),
      ultimo_backup: backups[0] ?? null,
      por_dia: Object.keys(porDia).sort().reverse().map((dia) => ({ dia, cantidad: porDia[dia] })),
    };
  }

  async verificarBackup(archivo: string) {
    const ruta = this.rutaDe(archivo);
    const nombre = sanitizarArchivo(archivo);
    const stats = fs.statSync(ruta);
    if (stats.size === 0) {
      return { archivo: nombre, valido: false, mensaje: 'El archivo está vacío' };
    }

    if (nombre.endsWith('.dump')) {
      try {
        const { stdout } = await execFileAsync('pg_restore', ['-l', ruta], {
          maxBuffer: 64 * 1024 * 1024,
          windowsHide: true,
        });
        const lineas = stdout.split('\n').filter((l) => l.trim() && !/^;/.test(l));
        return {
          archivo: nombre,
          valido: true,
          formato: 'custom',
          objetos: lineas.length,
          mensaje: `Respaldo válido (${lineas.length} objetos en el índice)`,
        };
      } catch (error: any) {
        return {
          archivo: nombre,
          valido: false,
          formato: 'custom',
          mensaje: String(error.stderr || error.message).trim().slice(0, 500),
        };
      }
    }

    try {
      const fh = await fs.promises.open(ruta, 'r');
      const buf = Buffer.alloc(2048);
      let bytesRead = 0;
      try {
        const res = await fh.read(buf, 0, 2048, 0);
        bytesRead = res.bytesRead;
      } finally {
        await fh.close();
      }
      const encabezado = buf.subarray(0, bytesRead).toString('utf8');
      if (encabezado.trim().length === 0) {
        return { archivo: nombre, valido: false, formato: 'sql', mensaje: 'El archivo SQL está vacío' };
      }
      const marcasOk =
        encabezado.includes('PostgreSQL database dump') ||
        encabezado.includes('CREATE TABLE') ||
        encabezado.includes('CREATE DATABASE');
      return {
        archivo: nombre,
        valido: marcasOk,
        formato: 'sql',
        mensaje: marcasOk
          ? 'Respaldo SQL válido (contiene encabezados de dump)'
          : 'El archivo SQL no parece un dump de PostgreSQL',
      };
    } catch (error: any) {
      return { archivo: nombre, valido: false, formato: 'sql', mensaje: error.message };
    }
  }

  eliminarBackup(archivo: string) {
    const ruta = this.rutaDe(archivo);
    const rutaJson = `${ruta}.json`;
    fs.unlinkSync(ruta);
    if (fs.existsSync(rutaJson)) fs.unlinkSync(rutaJson);
    return { archivo: sanitizarArchivo(archivo), eliminado: true };
  }

  rutaDescarga(archivo: string): { ruta: string; nombre: string } {
    return { ruta: this.rutaDe(archivo), nombre: sanitizarArchivo(archivo) };
  }

  private opcionesRestore({ recrear = false, tablas = [] }: any = {}) {
    const opciones = ['--no-owner', '--no-privileges', '--clean', '--if-exists'];
    if (recrear) opciones.push('--create');
    for (const t of normalizarTablas(tablas)) opciones.push('--table', t);
    return opciones;
  }

  private async terminarConexionesDb(): Promise<void> {
    const dbSafe = this.dbName.replace(/'/g, "''");
    try {
      await execFileAsync(
        'psql',
        [
          '-d',
          'postgres',
          '-c',
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbSafe}' AND pid <> pg_backend_pid();`,
        ],
        {
          maxBuffer: 1024 * 1024,
          windowsHide: true,
          env: this.pgEnv(),
        },
      );
    } catch (error: any) {
      this.logger.warn(`No se pudieron terminar conexiones previas: ${error?.stderr || error?.message}`);
    }
  }

  async restaurarBackup({ archivo, limpiar = false, recrear = false, tablas = [] }: any = {}) {
    const ruta = this.rutaDe(archivo);
    const nombre = sanitizarArchivo(archivo);

    if (nombre.endsWith('.dump')) {
      if (recrear) await this.terminarConexionesDb();
      const targetDb = recrear ? 'postgres' : this.dbName;
      const args = [...this.opcionesRestore({ limpiar, recrear, tablas }), '-d', targetDb, ruta];
      const resultado = await this.ejecutarRestore('pg_restore', args);
      return { archivo: nombre, ...resultado };
    }

    const lista = normalizarTablas(tablas);
    if (limpiar || recrear || lista.length > 0) {
      throw backupError(
        'Las opciones limpiar/recrear/tablas específicas solo aplican a respaldos .dump (pg_restore). Para .sql se restaura completo.',
        400,
      );
    }
    const resultado = await this.ejecutarRestore('psql', ['-d', this.dbName, '-f', ruta]);
    return { archivo: nombre, ...resultado };
  }

  private async validarSqlSubido(rutaArchivo: string): Promise<void> {
    const contenido = await fs.promises.readFile(rutaArchivo, 'utf8');
    if (!contenido.trim()) {
      throw backupError('El archivo SQL está vacío.', 400);
    }
    // Bloquea metacomandos peligrosos de psql (\!, \i, \ir, \include, \cd, \setenv, \o |, \g |, \copy)
    const lineaPeligrosa = /^\s*\\(!|i\b|ir\b|include\b|include_relative\b|cd\b|setenv\b|copy\b|w\b|s\b|e\b|ef\b|ev\b|o\s*\||g\s*\|)/im;
    if (lineaPeligrosa.test(contenido)) {
      throw backupError(
        'El archivo SQL contiene metacomandos de psql no permitidos por seguridad.',
        400,
      );
    }
  }

  async restaurarArchivoSubido({
    rutaArchivo,
    archivoOriginal,
    limpiar = false,
    recrear = false,
    tablas = [],
  }: any = {}) {
    if (!rutaArchivo || !fs.existsSync(rutaArchivo)) {
      throw backupError('Archivo subido no encontrado', 400);
    }
    const nombre = sanitizarArchivo(archivoOriginal);

    try {
      if (nombre.toLowerCase().endsWith('.dump')) {
        if (recrear) await this.terminarConexionesDb();
        const targetDb = recrear ? 'postgres' : this.dbName;
        const args = [...this.opcionesRestore({ limpiar, recrear, tablas }), '-d', targetDb, rutaArchivo];
        const resultado = await this.ejecutarRestore('pg_restore', args);
        return { archivo: nombre, ...resultado };
      }

      if (nombre.toLowerCase().endsWith('.sql')) {
        const lista = normalizarTablas(tablas);
        if (limpiar || recrear || lista.length > 0) {
          throw backupError(
            'Las opciones limpiar/recrear/tablas específicas solo aplican a respaldos .dump (pg_restore). Para .sql se restaura completo.',
            400,
          );
        }
        await this.validarSqlSubido(rutaArchivo);
        const resultado = await this.ejecutarRestore('psql', ['-d', this.dbName, '-f', rutaArchivo]);
        return { archivo: nombre, ...resultado };
      }

      throw backupError('Solo se aceptan archivos de respaldo .dump o .sql.', 400);
    } finally {
      try {
        if (rutaArchivo && fs.existsSync(rutaArchivo) && rutaArchivo.startsWith(os.tmpdir())) {
          fs.unlinkSync(rutaArchivo);
        }
      } catch {
        // ignorar fallo de limpieza temporal
      }
    }
  }

  /**
   * Re-registra o renueva la sesión actual del administrador tras restaurar la BD
   * para evitar que el restore sobrescriba `sesiones_usuario` y cierre su sesión.
   */
  async preservarSesionActual(req: any): Promise<void> {
    const usuarioId = req?.user?.id;
    const jti = req?.user?.jti;
    if (!usuarioId || !jti) return;

    try {
      const existe = await this.db.query(
        'SELECT id FROM usuarios WHERE id = $1 AND activo = TRUE',
        [usuarioId],
        { cache: false },
      );
      if (existe.rows.length === 0) return;

      const authHeader = String(req?.headers?.authorization ?? '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : jti;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const expiraEn = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const ahoraIso = new Date().toISOString();

      await this.db.query(
        `INSERT INTO sesiones_usuario (usuario_id, jti, token_hash, ip, user_agent, dispositivo, expira_en, revocada, ultima_actividad)
         VALUES ($1, $2, $3, $4, $5, 'Web', $6, FALSE, NOW())
         ON CONFLICT (jti) DO UPDATE SET
           revocada = FALSE,
           ultima_actividad = NOW(),
           expira_en = GREATEST(sesiones_usuario.expira_en, EXCLUDED.expira_en)`,
        [usuarioId, jti, tokenHash, req?.ip ?? null, req?.headers?.['user-agent'] ?? null, expiraEn],
        { cache: false },
      );

      await this.redis.set(
        SESSION_KEY(jti),
        {
          usuarioId,
          revocada: false,
          expiraEn: expiraEn.toISOString(),
          ultimaActividad: ahoraIso,
        },
        SESSION_CACHE_TTL_S,
      );
    } catch (error: any) {
      this.logger.warn(`No se pudo preservar la sesión tras restaurar: ${error?.message ?? error}`);
    }
  }

  private async ejecutarRestore(herramienta: string, args: string[]) {
    try {
      const { stdout, stderr } = await execFileAsync(herramienta, args, {
        maxBuffer: MAX_BUFFER,
        windowsHide: true,
        env: this.pgEnv(),
      });
      await this.queryCache.invalidarTodo();
      const salida = [stdout, stderr].filter(Boolean).join('\n').trim();
      return { exito: true, mensaje: 'Restauración completada', salida: salida.slice(0, 2000) };
    } catch (error: any) {
      throw backupError(String(error.stderr || error.message).slice(0, 2000), 500);
    }
  }

}
