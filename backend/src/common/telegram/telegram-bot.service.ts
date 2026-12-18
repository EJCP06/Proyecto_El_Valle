import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { TelegramService } from './telegram.service';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(text: string): string {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Bot de Telegram con long-polling para vincular usuarios (port de config/telegramBot.js). */
@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly chatStates = new Map<number, string>();
  private offset = 0;
  private isRunning = false;
  private temporizadorLimpieza?: NodeJS.Timeout;

  constructor(
    private readonly db: DatabaseService,
    private readonly telegram: TelegramService,
  ) {}

  onModuleInit(): void {
    if (!this.telegram.enabled) {
      this.logger.log('Telegram deshabilitado: no se inicia el bot');
      return;
    }

    this.temporizadorLimpieza = setInterval(() => {
      void this.limpiarExpirados();
    }, 5 * 60 * 1000);
    this.temporizadorLimpieza.unref();

    this.startBot();
  }

  onModuleDestroy(): void {
    this.isRunning = false;
    if (this.temporizadorLimpieza) clearInterval(this.temporizadorLimpieza);
  }

  private async limpiarExpirados(): Promise<void> {
    try {
      await this.db.query('DELETE FROM telegram_pending_links WHERE expira_en < NOW()');
    } catch (error: any) {
      this.logger.error(`Error limpiando códigos expirados: ${error?.message ?? error}`);
    }
  }

  private startBot(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.logger.log('Bot de Telegram iniciado (long-polling)');
    void this.pollUpdates();
  }

  private async pollUpdates(): Promise<void> {
    if (!this.isRunning) return;
    try {
      const base = process.env.TELEGRAM_API_URL || `https://api.telegram.org/bot${this.telegram.token}`;
      const res = await fetch(`${base}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset: this.offset, timeout: 30, allowed_updates: ['message'] }),
      });
      const data: any = await res.json();
      if (data?.ok && data.result.length > 0) {
        for (const update of data.result) {
          this.offset = update.update_id + 1;
          await this.handleUpdate(update);
        }
      }
    } catch (error: any) {
      this.logger.error(`Error polling Telegram: ${error?.message ?? error}`);
    }
    if (this.isRunning) setTimeout(() => void this.pollUpdates(), 100);
  }

  private async handleUpdate(update: any): Promise<void> {
    const message = update.message;
    if (!message || !message.text) return;

    const chatId = message.chat.id;
    const text = String(message.text).trim();

    if (text === '/cancelar' || text === '/cancel') {
      this.chatStates.delete(chatId);
      await this.telegram.enviarMensaje(
        chatId,
        '❌ Vinculación cancelada. Cuando quieras, vuelve a enviar /start.',
      );
      return;
    }

    if (text.startsWith('/start')) {
      const parts = text.split(/\s+/);
      if (parts.length >= 2) {
        this.chatStates.delete(chatId);
        const estado = await this.generarCodigo(chatId, parts[1].toLowerCase().trim());
        if (estado === 'not_found') this.chatStates.set(chatId, 'awaiting_email');
      } else {
        this.chatStates.set(chatId, 'awaiting_email');
        await this.telegram.enviarMensaje(
          chatId,
          '👋 ¡Bienvenido al bot del Consejo Comunal El Valle!\n\n' +
            'Para vincular tu cuenta, <b>escribe tu correo electrónico</b> aquí:\n' +
            '<code>tu@email.com</code>\n\n' +
            'Te enviaré un código de 6 dígitos para ingresar en la app.\n' +
            'Si te equivocas, envía <code>/cancelar</code> para empezar de nuevo.',
        );
      }
      return;
    }

    if (this.chatStates.get(chatId) === 'awaiting_email' && !text.startsWith('/')) {
      const email = text.toLowerCase().trim();
      if (!EMAIL_REGEX.test(email)) {
        await this.telegram.enviarMensaje(
          chatId,
          '⚠️ Ese texto no parece un correo válido.\n\n' +
            'Envía tu correo así: <code>tu@email.com</code>\n' +
            'O escribe <code>/cancelar</code> para cancelar.',
        );
        return;
      }
      const estado = await this.generarCodigo(chatId, email);
      if (estado === 'not_found' || estado === 'error') {
        this.chatStates.set(chatId, 'awaiting_email');
      } else {
        this.chatStates.delete(chatId);
      }
    }
  }

  private async generarCodigo(chatId: number, email: string): Promise<string> {
    try {
      const result = await this.db.query(
        'SELECT id, nombre, telegram_chat_id FROM usuarios WHERE LOWER(email) = LOWER($1)',
        [email],
      );
      if (result.rows.length === 0) {
        await this.telegram.enviarMensaje(
          chatId,
          `❌ No existe un usuario con el correo <b>${escapeHtml(email)}</b>.\n\n` +
            'Verifica que el correo esté bien escrito o contacta al administrador.\n' +
            'Puedes intentar con otro correo o enviar <code>/cancelar</code> para salir.',
        );
        return 'not_found';
      }
      const usuario = result.rows[0];
      if (usuario.telegram_chat_id) {
        await this.telegram.enviarMensaje(chatId, '✅ Este correo ya está vinculado a Telegram.');
        return 'already_linked';
      }

      const code = crypto.randomInt(100000, 1000000).toString();
      const expiraEn = new Date(Date.now() + 10 * 60 * 1000);

      await this.db.query('DELETE FROM telegram_pending_links WHERE LOWER(email) = LOWER($1)', [email]);
      await this.db.query(
        'INSERT INTO telegram_pending_links (email, codigo, chat_id, expira_en) VALUES ($1, $2, $3, $4)',
        [email, code, chatId.toString(), expiraEn],
      );

      await this.telegram.enviarMensaje(
        chatId,
        `✅ Código de vinculación generado para <b>${escapeHtml(email)}</b>.\n\n` +
          `Tu código es: <b>${code}</b>\n\n` +
          'Ingresa este código en la app (Módulo Usuarios → Vincular Telegram) para completar la vinculación.\n' +
          'El código expira en 10 minutos.',
      );
      return 'ok';
    } catch (error: any) {
      this.logger.error(`Error generando código: ${error?.message ?? error}`);
      await this.telegram.enviarMensaje(chatId, '❌ Error interno. Intenta más tarde.');
      return 'error';
    }
  }
}
