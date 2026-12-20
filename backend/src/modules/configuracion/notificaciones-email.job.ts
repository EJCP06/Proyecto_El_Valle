import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { MailService } from '../../common/mail/mail.service';
import { TelegramService } from '../../common/telegram/telegram.service';
import { ConfiguracionService } from './configuracion.service';

@Injectable()
export class NotificacionesEmailJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificacionesEmailJob.name);
  private initialTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private ejecutando = false;
  private avisoSinCanales = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly configuracion: ConfiguracionService,
    private readonly mail: MailService,
    private readonly telegram: TelegramService,
  ) {}

  onModuleInit() {
    // Primer despacho 15 s después de iniciar y luego cada 2 minutos.
    this.initialTimer = setTimeout(() => {
      void this.procesarPendientes();
    }, 15_000);

    this.intervalTimer = setInterval(() => {
      void this.procesarPendientes();
    }, 120_000);
  }

  onModuleDestroy() {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  async procesarPendientes(): Promise<void> {
    if (this.ejecutando) return;
    const emailActivo = this.mail.estaConfigurado();
    const telegramActivo = this.telegram.enabled;

    if (!emailActivo && !telegramActivo) {
      if (!this.avisoSinCanales) {
        this.logger.warn(
          'Despacho de notificaciones omitido: configura correo (EMAIL_*) o Telegram (TELEGRAM_ENABLED/TELEGRAM_BOT_TOKEN) en .env',
        );
        this.avisoSinCanales = true;
      }
      return;
    }

    this.ejecutando = true;
    try {
      const usuariosRes = await this.db.query(
        `SELECT id, nombre, email, telegram_chat_id, rol
           FROM usuarios
          WHERE activo = TRUE
            AND (
              (email IS NOT NULL AND TRIM(email) <> '')
              OR (telegram_chat_id IS NOT NULL AND TRIM(telegram_chat_id) <> '')
            )`,
        [],
        { cache: false },
      );

      for (const usuario of usuariosRes.rows) {
        try {
          const tieneEmail = emailActivo && Boolean(usuario.email?.trim());
          const tieneTelegram = telegramActivo && Boolean(usuario.telegram_chat_id?.trim());
          if (!tieneEmail && !tieneTelegram) continue;

          const resp = await this.configuracion.getNotificaciones(usuario);
          const lista: Array<{ id: string; titulo: string; mensaje: string; fecha?: string }> = resp?.data ?? [];
          if (lista.length === 0) continue;

          const ids = lista.map((n) => n.id);

          // 1. Envío por correo electrónico
          if (tieneEmail) {
            const enviadasRes = await this.db.query(
              `SELECT notificacion_id
                 FROM notificaciones_email_enviadas
                WHERE usuario_id = $1
                  AND notificacion_id = ANY($2::text[])`,
              [usuario.id, ids],
              { cache: false },
            );
            const yaEnviadas = new Set(enviadasRes.rows.map((r: any) => String(r.notificacion_id)));

            for (const notif of lista) {
              if (yaEnviadas.has(notif.id)) continue;

              const ok = await this.mail.enviarNotificacion(usuario.email, {
                titulo: notif.titulo,
                mensaje: notif.mensaje,
                fecha: notif.fecha,
              });
              if (ok) {
                await this.db.query(
                  `INSERT INTO notificaciones_email_enviadas (usuario_id, notificacion_id)
                   VALUES ($1, $2)
                   ON CONFLICT (usuario_id, notificacion_id) DO NOTHING`,
                  [usuario.id, notif.id],
                  { cache: false },
                );
                yaEnviadas.add(notif.id);
              }
            }
          }

          // 2. Envío por bot de Telegram
          if (tieneTelegram) {
            const tgEnviadasRes = await this.db.query(
              `SELECT notificacion_id
                 FROM notificaciones_telegram_enviadas
                WHERE usuario_id = $1
                  AND notificacion_id = ANY($2::text[])`,
              [usuario.id, ids],
              { cache: false },
            );
            const tgYaEnviadas = new Set(tgEnviadasRes.rows.map((r: any) => String(r.notificacion_id)));

            for (const notif of lista) {
              if (tgYaEnviadas.has(notif.id)) continue;

              const res = await this.telegram.enviarNotificacion(usuario.telegram_chat_id, {
                titulo: notif.titulo,
                mensaje: notif.mensaje,
                fecha: notif.fecha,
              });
              if (res.ok) {
                await this.db.query(
                  `INSERT INTO notificaciones_telegram_enviadas (usuario_id, notificacion_id)
                   VALUES ($1, $2)
                   ON CONFLICT (usuario_id, notificacion_id) DO NOTHING`,
                  [usuario.id, notif.id],
                  { cache: false },
                );
                tgYaEnviadas.add(notif.id);
              } else if (res.chatInvalido) {
                this.logger.warn(
                  `Telegram omitido para usuario #${usuario.id} (${usuario.email}): chat_id "${usuario.telegram_chat_id}" inválido o bot bloqueado.`,
                );
                break;
              }
            }
          }
        } catch (err: any) {
          this.logger.warn(
            `Error procesando notificaciones para usuario #${usuario.id}: ${err?.message ?? err}`,
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`Error en despachador de notificaciones: ${err?.message ?? err}`);
    } finally {
      this.ejecutando = false;
    }
  }
}
