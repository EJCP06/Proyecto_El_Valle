import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermisologiaController } from './permisologia.controller';
import { PermisologiaService } from './permisologia.service';

@Module({
  imports: [AuthModule],
  controllers: [PermisologiaController],
  providers: [PermisologiaService],
  exports: [PermisologiaService],
})
export class PermisologiaModule {}
