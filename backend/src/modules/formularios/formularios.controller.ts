import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission, Roles } from '../../common/auth/decorators';
import { FormulariosService } from './formularios.service';

@Controller('formularios')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FormulariosController {
  constructor(private readonly formularios: FormulariosService) {}

  @Get()
  @RequirePermission('formularios', 'ver')
  getAll(@Query() query: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 10));
    return this.formularios.getAll(page, limit);
  }

  @Get('asignaciones')
  @RequirePermission('formularios', 'ver')
  getAsignaciones(@Req() req: any, @Query() query: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
    return this.formularios.getAsignaciones(req.user, page, limit);
  }

  @Get('asignacion/:id')
  @RequirePermission('formularios', 'ver')
  getAsignacionById(@Param('id') id: string, @Req() req: any) {
    return this.formularios.getAsignacionById(id, req.user);
  }

  @Get('familia/:familiaId')
  @RequirePermission('formularios', 'ver')
  getByFamilia(@Param('familiaId') familiaId: string, @Req() req: any) {
    return this.formularios.getByFamilia(familiaId, req.user);
  }

  @Get(':id')
  @RequirePermission('formularios', 'ver')
  getById(@Param('id') id: string) {
    return this.formularios.getById(id);
  }

  @Post()
  @RequirePermission('formularios', 'crear')
  create(@Body() body: any) {
    return this.formularios.create(body);
  }

  @Patch(':id')
  @RequirePermission('formularios', 'editar')
  update(@Param('id') id: string, @Body() body: any) {
    return this.formularios.update(id, body);
  }

  @Delete(':id')
  @RequirePermission('formularios', 'eliminar')
  delete(@Param('id') id: string) {
    return this.formularios.delete(id);
  }

  @Post('asignar')
  @RequirePermission('formularios', 'crear')
  asignar(@Body() body: any, @Req() req: any) {
    return this.formularios.asignar(body, req.user);
  }

  @Post('responder/:id')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('vocero')
  @RequirePermission('formularios', 'editar')
  responder(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.formularios.responder(id, body, req.user);
  }
}
