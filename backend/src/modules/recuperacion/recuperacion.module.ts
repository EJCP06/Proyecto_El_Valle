import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailService } from '../../common/mail/mail.service';
import { OtpRateLimitGuard } from '../../common/auth/otp-rate-limit.guard';
import { RecuperacionController } from './recuperacion.controller';
import { RecuperacionService } from './recuperacion.service';

@Module({
  imports: [AuthModule],
  controllers: [RecuperacionController],
  providers: [RecuperacionService, MailService, OtpRateLimitGuard],
})
export class RecuperacionModule {}
