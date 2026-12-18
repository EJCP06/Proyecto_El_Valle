import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { DatabaseService } from '../database/database.service';
import { BackupService } from '../../modules/backup/backup.service';

const INACTIVIDAD_MIN = 5;
const RETENCION_DIAS = 7;
const INTERVALO_SESIONES_MS = 60 * 1000;
const INTERVALO_BACKUPS_MS = 6 * 60 * 60 * 1000;
const DIAS_DEFAULT = 30;

@Injectable()
export class CleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CleanupService.name);
  private temporizadorSesiones?: NodeJS.Timeout;
  private temporizadorBackups?: NodeJS.Timeout;

  constructor(
    private readonly db: DatabaseService,
    private readonly backup: BackupService,
  ) {}

  onModuleInit(): void {
    // No se ejecuta al arrancar para no revocar sesiones válidas activas.
    this.temporizadorSesiones = setInterval(() => {
      void this.limpiarSesiones();
    }, INTERVALO_SESIONES_MS);
    this.temporizadorSesiones.unref();

    void this.limpiarBackups();
    this.temporizadorBackups = setInterval(() => {
      void this.limpiarBackups();
    }, INTERVALO_BACKUPS_MS);
    this.temporizadorBackups.unref();
  }

  onModuleDestroy(): void {
    if (this.temporizadorSesiones) clearInterval(this.temporizadorSesiones);
    if (this.temporizadorBackups) clearInterval(this.temporizadorBackups);
  }

  private async limpiarSesiones(): Promise<void> {
    try {
      const revocadas = await this.db.query(
        `UPDATE sesiones_usuario
            SET revocada = true
          WHERE revocada = false
            AND (ultima_actividad < NOW() - ($1 || ' minutes')::interval
                 OR expira_en < NOW())
          RETURNING id`,
        [INACTIVIDAD_MIN],
      );
      if (revocadas.rowCount && revocadas.rowCount > 0) {
        this.logger.log(`Sesiones revocadas por inactividad/expiracion: ${revocadas.rowCount}`);
      }

      const eliminadas = await this.db.query(
        `DELETE FROM sesiones_usuario
          WHERE revocada = true
            AND creado_en < NOW() - ($1 || ' days')::interval
          RETURNING id`,
        [RETENCION_DIAS],
      );
      if (eliminadas.rowCount && eliminadas.rowCount > 0) {
        this.logger.log(`Sesiones revocadas antiguas eliminadas: ${eliminadas.rowCount}`);
      }
    } catch (error: any) {
      this.logger.error(`Error al limpiar sesiones: ${error?.message ?? error}`);
    }
  }

  private async diasRetencion(): Promise<number> {
    try {
      const res = await this.db.query(
        "SELECT valor FROM configuracion WHERE clave = 'RETENCION_BACKUPS_DIAS'",
      );
      const n = parseInt(res.rows[0]?.valor, 10);
      return Number.isFinite(n) && n >= 0 ? n : DIAS_DEFAULT;
    } catch {
      return DIAS_DEFAULT;
    }
  }

  private async limpiarBackups(): Promise<void> {
    try {
      const dir = this.backup.backupDir;
      if (!fs.existsSync(dir)) return;

      const dias = await this.diasRetencion();
      if (dias <= 0) return;

      const corte = Date.now() - dias * 24 * 60 * 60 * 1000;
      const archivos = fs
        .readdirSync(dir)
        .filter((f) => /\.(dump|sql)$/i.test(f))
        .sort();

      let eliminados = 0;
      for (let i = 0; i < archivos.length - 1; i++) {
        const ruta = path.join(dir, archivos[i]);
        const stats = fs.statSync(ruta);
        if (stats.mtimeMs < corte) {
          fs.unlinkSync(ruta);
          const rutaJson = `${ruta}.json`;
          if (fs.existsSync(rutaJson)) fs.unlinkSync(rutaJson);
          eliminados++;
        }
      }

      if (eliminados > 0) {
        this.logger.log(
          `Limpieza de respaldos: ${eliminados} eliminados (retención ${dias} días)`,
        );
      }
    } catch (error: any) {
      this.logger.error(`Error al limpiar respaldos: ${error?.message ?? error}`);
    }
  }
}
