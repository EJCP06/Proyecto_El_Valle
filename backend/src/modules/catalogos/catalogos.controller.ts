import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { PermissionService } from '../../common/auth/permission.service';
import { RequirePermission } from '../../common/auth/decorators';
import { esAdmin } from '../../common/auth/alcance.service';
import { CatalogosService } from './catalogos.service';

/**
 * Lectura para cualquier usuario autenticado (los formularios cargan
 * catálogos sin exigir el permiso `catalogos.ver`).
 * Las escrituras requieren permisos de `catalogos` o `preguntas_seguridad`.
 */
@Controller('catalogos')
@UseGuards(JwtAuthGuard)
export class CatalogosController {
  constructor(
    private readonly catalogos: CatalogosService,
    private readonly permisos: PermissionService,
  ) { }

  private async verificarPermisoCatalogo(req: any, catalogo: string, accion: string) {
    const modulo = catalogo === 'preguntas-seguridad' ? 'preguntas_seguridad' : 'catalogos';
    const user = req?.user;
    if (!user?.id) {
      throw new ForbiddenException({
        success: false,
        message: 'No tienes permisos suficientes para esta acción',
        code: 'FORBIDDEN_PERMISSION',
      });
    }
    if (esAdmin(user.rol)) return;
    const permitido = await this.permisos.tienePermiso(user.id, modulo, accion);
    if (!permitido) {
      throw new ForbiddenException({
        success: false,
        message: 'No tienes permisos suficientes para esta acción',
        code: 'FORBIDDEN_PERMISSION',
        required: `${modulo}.${accion}`,
      });
    }
  }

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
  async create(@Param('catalogo') catalogo: string, @Body() body: any, @Req() req: any) {
    await this.verificarPermisoCatalogo(req, catalogo, 'crear');
    return this.catalogos.create(catalogo, body?.nombre);
  }

  @Patch(':catalogo/:id')
  async update(@Param('catalogo') catalogo: string, @Param('id') id: string, @Body() body: any, @Req() req: any) {
    const soloToggleActivo = body && body.nombre === undefined && typeof body.activo === 'boolean';
    const accion = soloToggleActivo ? (body.activo ? 'reactivar' : 'desactivar') : 'editar';
    await this.verificarPermisoCatalogo(req, catalogo, accion);
    return this.catalogos.update(catalogo, id, body);
  }

  @Delete(':catalogo/:id')
  async delete(@Param('catalogo') catalogo: string, @Param('id') id: string, @Req() req: any) {
    await this.verificarPermisoCatalogo(req, catalogo, 'eliminar');
    return this.catalogos.delete(catalogo, id);
  }
}
