import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/decorators';
import { CatalogosService } from './catalogos.service';

/**
 * Lectura para cualquier usuario autenticado (igual que Express: los
 * formularios cargan catálogos sin exigir el permiso `catalogos.ver`).
 * Las escrituras son solo del admin.
 */
@Controller('catalogos')
@UseGuards(JwtAuthGuard)
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  @Get(':catalogo')
  getAll(@Param('catalogo') catalogo: string) {
    return this.catalogos.getAll(catalogo);
  }

  @Get(':catalogo/activos')
  getActive(@Param('catalogo') catalogo: string) {
    return this.catalogos.getActive(catalogo);
  }

  @Post(':catalogo')
  @UseGuards(RolesGuard)
  @Roles('admin')
  create(@Param('catalogo') catalogo: string, @Body() body: any) {
    return this.catalogos.create(catalogo, body?.nombre);
  }

  @Patch(':catalogo/:id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  update(@Param('catalogo') catalogo: string, @Param('id') id: string, @Body() body: any) {
    return this.catalogos.update(catalogo, id, body);
  }

  @Delete(':catalogo/:id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  delete(@Param('catalogo') catalogo: string, @Param('id') id: string) {
    return this.catalogos.delete(catalogo, id);
  }
}
