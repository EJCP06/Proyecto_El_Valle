import { Controller, Get, HttpException, HttpStatus, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RequirePermission } from '../../common/auth/decorators';
import { AuditService } from '../../common/audit/audit.service';
import { ConsultaService } from './consulta.service';
import { ReportesService } from './reportes.service';
import { excelExport } from './excelExport.service';
import { pdfExport } from './pdfExport.service';

function leerTexto(valor: any): string {
  if (valor === undefined || valor === null) return '';
  return String(valor).trim();
}

function leerParametros(query: any) {
  const q = query || {};
  const columnas = leerTexto(q.columnas)
    ? String(q.columnas).split(',').map((c) => c.trim()).filter(Boolean)
    : [];

  return {
    filtros: {
      consejoId: q.consejoId ?? null,
      edadMin: q.edadMin ?? null,
      edadMax: q.edadMax ?? null,
      sexo: q.sexo ?? null,
      parentesco: q.parentesco ?? null,
      estadoCivil: q.estadoCivil ?? null,
      nivelEducativo: q.nivelEducativo ?? null,
      ocupacion: q.ocupacion ?? null,
      busqueda: q.busqueda ?? null,
      soloJefeFamilia: q.soloJefeFamilia ?? null,
      conRepresentante: q.conRepresentante ?? null,
      activo: q.activo ?? null,
    },
    columnas,
    page: q.page,
    limit: q.limit,
  };
}

@Controller('reportes')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportesController {
  constructor(
    private readonly consulta: ConsultaService,
    private readonly reportes: ReportesService,
    private readonly audit: AuditService,
  ) {}

  @Get('consultas')
  @RequirePermission('reportes', 'ver')
  async listarConsultas() {
    return { success: true, data: await this.consulta.listarConsultas() };
  }

  @Get('consultas/:slug/exportar')
  @RequirePermission('reportes', 'exportar')
  async exportar(@Param('slug') slug: string, @Query() query: any, @Req() req: any, @Res() res: Response) {
    const formato = (leerTexto(query.formato) || 'xlsx').toLowerCase();
    if (!['xlsx', 'pdf'].includes(formato)) {
      throw new HttpException(
        { success: false, code: 'INVALID_FORMAT', message: 'Formato no soportado. Usa "xlsx" o "pdf".' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const { filtros, columnas } = leerParametros(query);
    const resultado = await this.consulta.ejecutarParaExportar(slug, {
      usuario: req.user,
      filtros,
      columnas,
    });

    const contexto = {
      nombreSistema: await this.reportes.nombreSistema(),
      usuario: req.user?.nombre || req.user?.email,
    };

    const buffer =
      formato === 'pdf'
        ? await pdfExport.generarPdf(resultado, contexto)
        : await excelExport.generarExcel(resultado, contexto);

    const nombre =
      formato === 'pdf'
        ? pdfExport.nombreArchivo(resultado.slug, 'pdf')
        : excelExport.nombreArchivo(resultado.slug, 'xlsx');

    await this.audit.registrar({
      accion: 'EXPORTAR REPORTE',
      entidad: 'CONSULTA',
      entidadId: null,
      detalle: {
        consulta: resultado.slug,
        formato,
        filas: resultado.filas.length,
        criterios: resultado.criterios,
      },
      req,
    });

    res.setHeader(
      'Content-Type',
      formato === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Get('consultas/:slug')
  @RequirePermission('reportes', 'ver')
  async consultar(@Param('slug') slug: string, @Query() query: any, @Req() req: any) {
    const { filtros, columnas, page, limit } = leerParametros(query);
    const data = await this.consulta.ejecutar(slug, { usuario: req.user, filtros, columnas, page, limit });
    return { success: true, data };
  }

  @Get('stats')
  @RequirePermission('dashboard', 'ver')
  async getStats(@Req() req: any) {
    const data = await this.reportes.getDashboardStats(req.user.id, req.user.rol);
    return { success: true, data };
  }

  @Get()
  @RequirePermission('reportes', 'ver')
  async generate(@Query() query: any, @Req() req: any) {
    const tipo = leerTexto(query.tipo) || 'personas';
    const { filtros, columnas, page, limit } = leerParametros(query);
    const data = await this.consulta.ejecutar(tipo, { usuario: req.user, filtros, columnas, page, limit });
    return { success: true, data };
  }
}
