import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';
import { ConsultaService } from './consulta.service';
import { ReportesConstructorService } from './reportes-constructor.service';

@Module({
  imports: [AuthModule],
  controllers: [ReportesController],
  providers: [ReportesService, ConsultaService, ReportesConstructorService],
})
export class ReportesModule {}
