import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission } from '../../common/auth/decorators';
import { FamiliasService } from './familias.service';

@Controller('familias')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FamiliasController {
  constructor(private readonly familias: FamiliasService) {}

  @Get()
  @RequirePermission('familias', 'ver')
  getAll(@Req() req: any, @Query() query: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 10));
    const activo = query.activo !== undefined ? String(query.activo) : 'true';
    return this.familias.getAll(req.user, page, limit, query.consejoId ?? null, activo);
  }

  @Get(':id')
  @RequirePermission('familias', 'ver')
  getById(@Param('id') id: string, @Req() req: any) {
    return this.familias.getById(id, req.user);
  }

  @Post()
  @RequirePermission('familias', 'crear')
  create(@Body() body: any, @Req() req: any) {
    return this.familias.create(body, req.user);
  }

  @Patch(':id')
  @RequirePermission('familias', 'editar')
  update(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.familias.update(id, body, req.user);
  }

  @Delete(':id')
  @RequirePermission('familias', 'eliminar')
  delete(@Param('id') id: string, @Req() req: any) {
    return this.familias.delete(id, req.user);
  }
}
