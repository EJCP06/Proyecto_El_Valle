import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { OtpRateLimitGuard } from '../../common/auth/otp-rate-limit.guard';
import { RecuperacionService } from './recuperacion.service';

@Controller('auth/recuperacion')
export class RecuperacionController {
  constructor(private readonly recuperacion: RecuperacionService) {}

  @Post('solicitar')
  @HttpCode(200)
  @UseGuards(OtpRateLimitGuard)
  solicitar(@Body() body: any, @Req() req: any) {
    const { email, canal = 'email' } = body ?? {};
    return this.recuperacion.solicitar(email, canal, req);
  }

  @Post('verificar')
  @HttpCode(200)
  @UseGuards(OtpRateLimitGuard)
  verificar(@Body() body: any, @Req() req: any) {
    const { email, codigo } = body ?? {};
    return this.recuperacion.verificar(email, codigo, req);
  }

  @Post('restablecer')
  @HttpCode(200)
  @UseGuards(OtpRateLimitGuard)
  restablecer(@Body() body: any, @Req() req: any) {
    const { email, codigo, newPassword } = body ?? {};
    return this.recuperacion.restablecer(email, codigo, newPassword, req);
  }

  @Post('vincular-telegram')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, OtpRateLimitGuard)
  vincularTelegram(@Body() body: any, @Req() req: any) {
    const { email, codigo } = body ?? {};
    return this.recuperacion.vincularTelegram(email, codigo, req);
  }

  @Post('desvincular-telegram')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  desvincularTelegram(@Req() req: any) {
    return this.recuperacion.desvincularTelegram(req.user.id, req);
  }
}
