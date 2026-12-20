import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    try {
      this.transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.EMAIL_PORT || '587', 10),
        secure: process.env.EMAIL_PORT === '465',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });
      this.logger.log(
        `Transporter de email creado (${process.env.EMAIL_HOST || 'smtp.gmail.com'}:${process.env.EMAIL_PORT || '587'})`,
      );
    } catch (error: any) {
      this.logger.error(`Error al crear transporter de email: ${error?.message ?? error}`);
      this.transporter = null;
    }
  }

  estaConfigurado(): boolean {
    return Boolean(this.transporter && process.env.EMAIL_USER && process.env.EMAIL_PASS);
  }

  private escaparHtml(texto: string): string {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
    destinatario: string,
    data: { titulo: string; mensaje: string; fecha?: string | Date },
  ): Promise<boolean> {
    if (!this.estaConfigurado() || !this.transporter) {
      return false;
    }

    const tituloSeguro = this.escaparHtml(data.titulo);
    const mensajeSeguro = this.escaparHtml(data.mensaje);
    const fechaTexto = this.escaparHtml(this.formatearFecha12h(data.fecha));

    const mailOptions = {
      from: process.env.EMAIL_FROM || `"Consejo Comunal El Valle" <${process.env.EMAIL_USER}>`,
      to: destinatario,
      subject: `[El Valle] ${data.titulo}`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden; background: #ffffff;">
        <div style="background: #1B365D; padding: 20px 24px; color: #ffffff;">
          <p style="margin: 0; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; opacity: 0.85; font-weight: 700;">Consejo Comunal El Valle</p>
          <h1 style="margin: 6px 0 0; font-size: 18px; font-weight: 800; color: #ffffff;">${tituloSeguro}</h1>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #0f172a;">${mensajeSeguro}</p>
          ${fechaTexto ? `<p style="margin: 0; font-size: 12px; color: #64748b;">Fecha: ${fechaTexto}</p>` : ''}
        </div>
        <div style="padding: 14px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
          <p style="margin: 0; font-size: 11px; color: #94a3b8;">Notificación automática del sistema · © ${new Date().getFullYear()} Consejo Comunal El Valle</p>
        </div>
      </div>
    `,
    };

    try {
      await this.transporter.sendMail(mailOptions);
      return true;
    } catch (error: any) {
      this.logger.warn(`No se pudo enviar notificación por correo a ${destinatario}: ${error?.message ?? error}`);
      return false;
    }
  }

  async enviarCorreoOTP(destinatario: string, codigo: string) {
    if (!this.transporter) {
      this.logger.error(
        'Transporter de email no configurado — verifica EMAIL_HOST, EMAIL_PORT, EMAIL_USER y EMAIL_PASS',
      );
      throw new Error('Servicio de correo no configurado. Contacta al administrador.');
    }

    const mailOptions = {
      from: process.env.EMAIL_FROM || `"Consejo Comunal El Valle" <${process.env.EMAIL_USER}>`,
      to: destinatario,
      subject: 'Código de recuperación - Consejo Comunal El Valle',
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <div style="display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px; background: #2563eb; border-radius: 12px; margin-bottom: 8px;">
            <span style="font-size: 24px;">🏘️</span>
          </div>
          <h1 style="font-size: 20px; font-weight: 800; color: #1e293b; margin: 0;">Consejo Comunal El Valle</h1>
          <p style="font-size: 12px; color: #64748b; margin: 4px 0 0;">Recuperación de contraseña</p>
        </div>
        <p style="font-size: 14px; color: #475569; margin-bottom: 16px;">Tu código de verificación es:</p>
        <div style="text-align: center; background: #f1f5f9; padding: 16px; border-radius: 12px; margin-bottom: 16px;">
          <span style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #2563eb;">${codigo}</span>
        </div>
        <p style="font-size: 12px; color: #64748b;">Este código expirará en 3 minutos. Si no solicitaste este cambio, ignora este correo.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 10px; color: #94a3b8; text-align: center;">© ${new Date().getFullYear()} Consejo Comunal El Valle</p>
      </div>
    `,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      this.logger.log(`Correo OTP enviado a ${destinatario} (${info.messageId})`);
      return info;
    } catch (error: any) {
      this.logger.error(`Error al enviar correo OTP a ${destinatario}: ${error?.message ?? error}`);
      throw new Error(`Error al enviar correo: ${error?.message ?? error}`);
    }
  }
}
