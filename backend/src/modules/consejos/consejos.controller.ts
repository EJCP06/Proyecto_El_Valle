import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission } from '../../common/auth/decorators';
import { ConsejosService } from './consejos.service';

@Controller('consejos')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ConsejosController {
  constructor(private readonly consejos: ConsejosService) {}

  @Get()
  @RequirePermission('consejos', 'ver')
  getAll(@Req() req: any, @Query() query: any) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 10));
    const soloActivos = query.activo === 'true' || query.activo === true;
    return this.consejos.getAll(req.user, page, limit, soloActivos);
  }

  @Get(':id')
  @RequirePermission('consejos', 'ver')
  getById(@Param('id') id: string, @Req() req: any) {
    return this.consejos.getById(id, req.user);
  }

  @Post()
  @RequirePermission('consejos', 'crear')
  create(@Body() body: any) {
    return this.consejos.create(body);
  }

  @Patch(':id')
  @RequirePermission('consejos', 'editar')
  update(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.consejos.update(id, body, req.user);
  }

  @Delete(':id')
  @RequirePermission('consejos', 'eliminar')
  delete(@Param('id') id: string, @Req() req: any) {
    return this.consejos.delete(id, req.user);
  }
}
