import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import * as os from 'os';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/decorators';
import { AuditService } from '../../common/audit/audit.service';
import { BackupService, sanitizarArchivo } from './backup.service';

function parseBool(valor: any): boolean {
  return valor === true || valor === 1 || valor === 'true' || valor === '1' || valor === 'si';
}

@Controller('backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('administrador')
export class BackupController {
  constructor(
    private readonly backup: BackupService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  listar() {
    return { success: true, data: this.backup.listarBackups() };
  }

  @Get('stats')
  stats() {
    return { success: true, data: this.backup.estadisticas() };
  }

  @Get('tablas')
  async listarTablas() {
    const data = await this.backup.listarTablas();
    return { success: true, data };
  }

  @Post()
  async crear(@Body() body: any, @Req() req: any) {
    const { tipo = 'completo', formato = 'dump', tablas = [] } = body ?? {};
    const data = await this.backup.crearBackup({ tipo, formato, tablas });

    await this.audit.registrar({
      accion: 'CREAR BACKUP',
      entidad: 'BACKUP',
      detalle: { archivo: data.archivo, tipo: data.tipo, formato: data.formato },
      req,
    });

    return { success: true, data };
  }

  @Post('restore')
  @HttpCode(200)
  async restaurar(@Body() body: any, @Req() req: any) {
    const { archivo, limpiar = false, recrear = false, tablas = [], confirmar = false } = body ?? {};
    if (!confirmar) {
      throw new HttpException(
        {
          success: false,
          message: 'Debe confirmar la restauración (confirmar: true) porque sobrescribirá la base de datos.',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const data = await this.backup.restaurarBackup({ archivo, limpiar, recrear, tablas });
    await this.backup.preservarSesionActual(req);

    await this.audit.registrar({
      accion: 'RESTAURAR BACKUP',
      entidad: 'BACKUP',
      detalle: { archivo: data.archivo, limpiar, recrear, tablas },
      req,
    });

    return { success: true, data };
  }

  @Post('restore/upload')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: os.tmpdir(),
        filename: (_req, file, cb) => {
          try {
            cb(null, `backup_${Date.now()}_${sanitizarArchivo(file.originalname)}`);
          } catch (error: any) {
            cb(error, '');
          }
        },
      }),
      limits: { fileSize: 256 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        try {
          sanitizarArchivo(file.originalname);
          cb(null, true);
        } catch (error: any) {
          cb(new BadRequestException(error?.message || 'Nombre de archivo no válido') as any, false);
        }
      },
    }),
  )
  async restaurarUpload(@UploadedFile() file: any, @Body() body: any, @Req() req: any) {
    try {
      if (!file) {
        throw new HttpException(
          { success: false, message: 'Debe adjuntar un archivo de respaldo (.dump).' },
          HttpStatus.BAD_REQUEST,
        );
      }
      const { limpiar = false, recrear = false, tablas = [], confirmar = false } = body ?? {};
      if (!parseBool(confirmar)) {
        throw new HttpException(
          {
            success: false,
            message: 'Debe confirmar la restauración (confirmar: true) porque sobrescribirá la base de datos.',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      const data = await this.backup.restaurarArchivoSubido({
        rutaArchivo: file.path,
        archivoOriginal: file.originalname,
        limpiar: parseBool(limpiar),
        recrear: parseBool(recrear),
        tablas,
      });
      await this.backup.preservarSesionActual(req);

      await this.audit.registrar({
        accion: 'RESTAURAR BACKUP',
        entidad: 'BACKUP',
        detalle: { archivo: data.archivo, subido: true, limpiar, recrear, tablas },
        req,
      });

      return { success: true, data };
    } catch (error) {
      try {
        if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        // ignorar fallo de limpieza temporal
      }
      throw error;
    }
  }

  @Get(':archivo/download')
  descargar(@Param('archivo') archivo: string, @Res() res: Response) {
    const { ruta, nombre } = this.backup.rutaDescarga(archivo);
    res.download(ruta, nombre);
  }

  @Get(':archivo/verificar')
  async verificar(@Param('archivo') archivo: string, @Req() req: any) {
    const data = await this.backup.verificarBackup(archivo);

    await this.audit.registrar({
      accion: 'VERIFICAR BACKUP',
      entidad: 'BACKUP',
      detalle: { archivo: data.archivo, valido: data.valido },
      req,
    });

    return { success: true, data };
  }

  @Delete(':archivo')
  async eliminar(@Param('archivo') archivo: string, @Req() req: any) {
    const data = this.backup.eliminarBackup(archivo);

    await this.audit.registrar({
      accion: 'ELIMINAR BACKUP',
      entidad: 'BACKUP',
      detalle: { archivo: data.archivo },
      req,
    });

    return { success: true, message: 'Respaldo eliminado', data };
  }
}
