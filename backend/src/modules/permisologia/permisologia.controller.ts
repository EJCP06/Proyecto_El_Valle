import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/decorators';
import { PermisologiaService } from './permisologia.service';

@Controller('permisologia')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('administrador')
export class PermisologiaController {
  constructor(private readonly permisologia: PermisologiaService) {}

  @Get('catalogo')
  getCatalogo() {
    return this.permisologia.getCatalogo();
  }

  @Get('roles')
  getRoles() {
    return this.permisologia.getRoles();
  }

  @Put('roles/:rol')
  updateRolPermisos(
    @Param('rol') rol: string,
    @Body() body: { permisoIds: number[] },
    @Req() req: any,
  ) {
    return this.permisologia.updateRolPermisos(rol, body?.permisoIds, req);
  }
}
