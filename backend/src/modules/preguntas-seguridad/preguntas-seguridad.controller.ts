import { Body, Controller, Get, HttpCode, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { OtpRateLimitGuard } from '../../common/auth/otp-rate-limit.guard';
import { PreguntasSeguridadService } from './preguntas-seguridad.service';

@Controller('preguntas-seguridad')
export class PreguntasSeguridadController {
  constructor(private readonly preguntas: PreguntasSeguridadService) {}

  @Get('mias')
  @UseGuards(JwtAuthGuard)
  getMias(@Req() req: any) {
    return this.preguntas.getMias(req.user.id);
  }

  @Put('mias')
  @UseGuards(JwtAuthGuard)
  replaceMine(@Body() body: any, @Req() req: any) {
    return this.preguntas.replaceMine(req.user.id, body, req);
  }

  @Get('usuario/:usuarioId')
  @UseGuards(JwtAuthGuard)
  getAllByUser(@Param('usuarioId') usuarioId: string, @Req() req: any) {
    return this.preguntas.getAllByUser(usuarioId, req);
  }

  @Post('verify')
  @HttpCode(200)
  @UseGuards(OtpRateLimitGuard)
  verifyAnswers(@Body() body: any, @Req() req: any) {
    const { email, respuestas } = body ?? {};
    return this.preguntas.verifyAnswers(email, respuestas, req);
  }

  @Post('reset-password')
  @HttpCode(200)
  @UseGuards(OtpRateLimitGuard)
  resetPassword(@Body() body: any, @Req() req: any) {
    const { email, respuestas, newPassword, password } = body ?? {};
    return this.preguntas.resetBySecurityQuestions(email, respuestas, password || newPassword, req);
  }
}
