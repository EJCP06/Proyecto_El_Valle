import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MiembrosController } from './miembros.controller';
import { MiembrosService } from './miembros.service';

@Module({
  imports: [AuthModule],
  controllers: [MiembrosController],
  providers: [MiembrosService],
})
export class MiembrosModule {}
