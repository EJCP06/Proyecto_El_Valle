import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission, Roles } from '../../common/auth/decorators';
import {
  CreateUserDto,
  SetConsejosDto,
  SetPermisosDto,
  UpdateUserDto,
} from '../auth/dto/auth-usuario.dto';
import { UsuariosService } from './usuarios.service';

/** Rutas de administración de usuarios bajo /api/auth (compatibles con el frontend). */
@Controller('auth')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles('administrador', 'coordinador')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) { }

  @Get('usuarios')
  @RequirePermission('usuarios', 'ver')
  getAll(@Query() query: any, @Req() req: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
    return this.usuarios.findAll(page, limit, req.user.id, req.user);
  }

  @Get('usuarios/:id')
  getById(@Param('id') id: string) {
    return this.usuarios.getById(id);
  }

  @Get('usuarios/:id/consejos')
  getConsejos(@Param('id') id: string) {
    return this.usuarios.getConsejos(id);
  }

  @Put('usuarios/:id/consejos')
  setConsejos(@Param('id') id: string, @Body() dto: SetConsejosDto, @Req() req: any) {
    return this.usuarios.setConsejos(id, dto.consejoIds, req);
  }

  @Get('usuarios/:id/permisos')
  getPermisos(@Param('id') id: string) {
    return this.usuarios.getPermisos(id);
  }

  @Put('usuarios/:id/permisos')
  setPermisos(@Param('id') id: string, @Body() dto: SetPermisosDto, @Req() req: any) {
    return this.usuarios.setPermisos(id, dto.permisoIds, req);
  }

  @Get('permisos')
  getPermisosCatalogo() {
    return this.usuarios.getPermisosCatalogo();
  }

  @Post('usuarios')
  @RequirePermission('usuarios', 'crear')
  register(@Body() dto: CreateUserDto, @Req() req: any) {
    return this.usuarios.register(dto, req);
  }

  @Patch('usuarios/:id')
  @RequirePermission('usuarios', 'editar')
  updateUser(@Param('id') id: string, @Body() dto: UpdateUserDto, @Req() req: any) {
    return this.usuarios.updateUser(id, dto, req);
  }

  @Delete('usuarios/:id')
  @RequirePermission('usuarios', 'eliminar')
  deleteUser(@Param('id') id: string, @Req() req: any) {
    return this.usuarios.deleteUser(id, req);
  }
}
