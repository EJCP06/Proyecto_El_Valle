import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  get token(): string {
    return process.env.TELEGRAM_BOT_TOKEN || '';
  }

  get enabled(): boolean {
    return process.env.TELEGRAM_ENABLED === 'true' && Boolean(this.token);
  }

  async enviarMensaje(chatId: any, texto: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.enabled) {
      this.logger.warn('Telegram no está configurado o deshabilitado');
      return { ok: false, error: 'Telegram no configurado' };
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: texto, parse_mode: 'HTML' }),
      });
      const data: any = await res.json();
      if (!data?.ok) {
        this.logger.error(`Error enviando mensaje Telegram: ${JSON.stringify(data)}`);
      }
      return data;
    } catch (error: any) {
      this.logger.error(`Error de red enviando mensaje Telegram: ${error?.message ?? error}`);
      return { ok: false, error: error?.message };
    }
  }

  getBotUsername(): string | null {
    if (!this.token) return null;
    try {
      return this.token.split(':')[0];
    } catch {
      return null;
    }
  }
}
