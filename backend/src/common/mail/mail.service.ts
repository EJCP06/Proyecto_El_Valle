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
