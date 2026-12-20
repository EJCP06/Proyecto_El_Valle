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

  async enviarMensaje(
    chatId: any,
    texto: string,
  ): Promise<{ ok: boolean; error?: string; error_code?: number; description?: string }> {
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
        this.logger.error(`Error enviando mensaje Telegram (chat_id=${chatId}): ${JSON.stringify(data)}`);
      }
      return data;
    } catch (error: any) {
      this.logger.error(`Error de red enviando mensaje Telegram: ${error?.message ?? error}`);
      return { ok: false, error: error?.message };
    }
  }

  private escaparHtml(texto: string): string {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private formatearFecha12h(fecha?: string | Date): string {
    const d = fecha ? new Date(fecha) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }

  async enviarNotificacion(
    chatId: string | number,
    data: { titulo: string; mensaje: string; fecha?: string | Date },
  ): Promise<{ ok: boolean; chatInvalido?: boolean }> {
    if (!this.enabled || !chatId) return { ok: false };
    const titulo = this.escaparHtml(data.titulo);
    const mensaje = this.escaparHtml(data.mensaje);
    const fecha = this.escaparHtml(this.formatearFecha12h(data.fecha));

    const texto = [
      `<b>🔔 ${titulo}</b>`,
      '',
      mensaje,
      fecha ? `\n<i>📅 ${fecha}</i>` : '',
    ]
      .filter((l, idx) => idx !== 3 || Boolean(l))
      .join('\n');

    const res = await this.enviarMensaje(chatId, texto);
    const desc = String(res?.description ?? '').toLowerCase();
    const chatInvalido =
      !res?.ok &&
      (desc.includes('chat not found') ||
        desc.includes('bot was blocked') ||
        desc.includes('user is deactivated'));
    return { ok: Boolean(res?.ok), chatInvalido };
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
