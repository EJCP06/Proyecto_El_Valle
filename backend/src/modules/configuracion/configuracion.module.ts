import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BackupModule } from '../backup/backup.module';
import { MailService } from '../../common/mail/mail.service';
import { ConfiguracionController } from './configuracion.controller';
import { ConfiguracionService } from './configuracion.service';
import { NotificacionesEmailJob } from './notificaciones-email.job';

@Module({
  imports: [AuthModule, BackupModule],
  controllers: [ConfiguracionController],
  providers: [ConfiguracionService, MailService, NotificacionesEmailJob],
})
export class ConfiguracionModule {}
