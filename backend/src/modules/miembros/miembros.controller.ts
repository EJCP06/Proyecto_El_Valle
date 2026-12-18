import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission } from '../../common/auth/decorators';
import { MiembrosService } from './miembros.service';

@Controller('miembros')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MiembrosController {
  constructor(private readonly miembros: MiembrosService) {}

  @Get()
  @RequirePermission('miembros', 'ver')
  getAll(@Req() req: any, @Query('familiaId') familiaId: string) {
    return this.miembros.getAll(req.user, familiaId);
  }

  @Get(':id')
  @RequirePermission('miembros', 'ver')
  getById(@Param('id') id: string, @Req() req: any) {
    return this.miembros.getById(id, req.user);
  }

  @Post()
  @RequirePermission('miembros', 'crear')
  create(@Body() body: any, @Req() req: any) {
    return this.miembros.create(body, req.user);
  }

  @Patch(':id')
  @RequirePermission('miembros', 'editar')
  update(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.miembros.update(id, body, req.user);
  }

  @Delete(':id')
  @RequirePermission('miembros', 'eliminar')
  delete(@Param('id') id: string, @Req() req: any) {
    return this.miembros.delete(id, req.user);
  }
}
