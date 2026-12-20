import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission } from '../../common/auth/decorators';
import { CatalogosService } from './catalogos.service';

/**
 * Lectura para cualquier usuario autenticado (los formularios cargan
 * catálogos sin exigir el permiso `catalogos.ver`).
 * Las escrituras requieren permisos de `catalogos`.
 */
@Controller('catalogos')
@UseGuards(JwtAuthGuard)
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  // ── Definiciones de catálogos (vista principal de tarjetas) ────────────

  @Get()
  listarDefiniciones() {
    return this.catalogos.listarDefiniciones();
  }

  @Get('activos-con-elementos')
  listarActivosConElementos() {
    return this.catalogos.listarActivosConElementos();
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'crear')
  crearDefinicion(@Body() body: any) {
    return this.catalogos.crearDefinicion(body);
  }

  @Get('definicion/id/:id')
  obtenerDefinicionPorId(@Param('id') id: string) {
    return this.catalogos.obtenerDefinicionPorId(id);
  }

  @Get('definicion/:slug')
  obtenerDefinicion(@Param('slug') slug: string) {
    return this.catalogos.obtenerDefinicion(slug);
  }

  @Patch('definicion/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'editar')
  actualizarDefinicion(@Param('id') id: string, @Body() body: any) {
    return this.catalogos.actualizarDefinicion(id, body);
  }

  @Delete('definicion/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'eliminar')
  eliminarDefinicion(@Param('id') id: string) {
    return this.catalogos.eliminarDefinicion(id);
  }

  // ── Elementos dentro de un catálogo (base o personalizado) ─────────────

  @Get(':catalogo')
  getAll(@Param('catalogo') catalogo: string) {
    return this.catalogos.getAll(catalogo);
  }

  @Get(':catalogo/activos')
  getActive(@Param('catalogo') catalogo: string) {
    return this.catalogos.getActive(catalogo);
  }

  @Post(':catalogo')
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'crear')
  create(@Param('catalogo') catalogo: string, @Body() body: any) {
    return this.catalogos.create(catalogo, body?.nombre);
  }

  @Patch(':catalogo/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'editar')
  update(@Param('catalogo') catalogo: string, @Param('id') id: string, @Body() body: any) {
    return this.catalogos.update(catalogo, id, body);
  }

  @Delete(':catalogo/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermission('catalogos', 'eliminar')
  delete(@Param('catalogo') catalogo: string, @Param('id') id: string) {
    return this.catalogos.delete(catalogo, id);
  }
}
