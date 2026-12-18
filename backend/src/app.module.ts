import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { DatabaseModule } from './common/database/database.module';
import { RedisModule } from './common/cache/redis.module';
import { AuditModule } from './common/audit/audit.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { IpValidationMiddleware } from './common/middleware/ip-validation.middleware';
import { AuthModule } from './modules/auth/auth.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { ConsejosModule } from './modules/consejos/consejos.module';
import { FamiliasModule } from './modules/familias/familias.module';
import { MiembrosModule } from './modules/miembros/miembros.module';
import { CatalogosModule } from './modules/catalogos/catalogos.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { FormulariosModule } from './modules/formularios/formularios.module';
import { ReportesModule } from './modules/reportes/reportes.module';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';
import { BackupModule } from './modules/backup/backup.module';
import { PermisologiaModule } from './modules/permisologia/permisologia.module';
import { RecuperacionModule } from './modules/recuperacion/recuperacion.module';
import { PreguntasSeguridadModule } from './modules/preguntas-seguridad/preguntas-seguridad.module';
import { TelegramModule } from './common/telegram/telegram.module';
import { CleanupService } from './common/jobs/cleanup.service';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    RedisModule,
    AuditModule,
    TelegramModule,
    AuthModule,
    UsuariosModule,
    ConsejosModule,
    FamiliasModule,
    MiembrosModule,
    CatalogosModule,
    ConfiguracionModule,
    FormulariosModule,
    RecuperacionModule,
    PreguntasSeguridadModule,
    ReportesModule,
    AuditoriaModule,
    BackupModule,
    PermisologiaModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }, CleanupService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(IpValidationMiddleware).forRoutes('*');
  }
}
