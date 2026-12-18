import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';

@Module({
  imports: [AuthModule],
  controllers: [FamiliasController],
  providers: [FamiliasService],
})
export class FamiliasModule {}
