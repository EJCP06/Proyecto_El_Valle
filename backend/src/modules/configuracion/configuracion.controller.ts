import { Body, Controller, Delete, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/decorators';
import { ConfiguracionService } from './configuracion.service';

@Controller('configuracion')
@UseGuards(JwtAuthGuard)
export class ConfiguracionController {
  constructor(private readonly configuracion: ConfiguracionService) {}

  @Get()
  getAll() {
    return this.configuracion.getAll();
  }

  @Patch(':clave')
  @UseGuards(RolesGuard)
  @Roles('administrador')
  update(@Param('clave') clave: string, @Body() body: any, @Req() req: any) {
    return this.configuracion.update(clave, body?.valor, req);
  }

  @Get('ip-intentos')
  @UseGuards(RolesGuard)
  @Roles('administrador')
  getIpIntentos() {
    return this.configuracion.getIpIntentos();
  }

  @Get('notificaciones')
  @UseGuards(RolesGuard)
  @Roles('administrador')
  getNotificaciones() {
    return this.configuracion.getNotificacionesSeguridad();
  }

  @Delete('ip-intentos/:ip')
  @UseGuards(RolesGuard)
  @Roles('administrador')
  desbloquearIp(@Param('ip') ip: string, @Req() req: any) {
    return this.configuracion.desbloquearIp(ip, req);
  }
}
