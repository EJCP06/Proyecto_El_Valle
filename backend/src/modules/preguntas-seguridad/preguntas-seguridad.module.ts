import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PreguntasSeguridadController } from './preguntas-seguridad.controller';
import { PreguntasSeguridadService } from './preguntas-seguridad.service';

@Module({
  imports: [AuthModule],
  controllers: [PreguntasSeguridadController],
  providers: [PreguntasSeguridadService],
})
export class PreguntasSeguridadModule {}
