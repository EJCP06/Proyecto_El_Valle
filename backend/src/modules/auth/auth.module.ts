import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { LoginRateLimitGuard } from '../../common/auth/login-rate-limit.guard';
import { OtpRateLimitGuard } from '../../common/auth/otp-rate-limit.guard';
import { AlcanceService } from '../../common/auth/alcance.service';
import { PermissionService } from '../../common/auth/permission.service';
import { PermissionsGuard } from '../../common/auth/permissions.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET')?.trim();
        const env = config.get<string>('NODE_ENV') || 'development';
        if (!secret) {
          if (env === 'production') {
            throw new Error('JWT_SECRET es obligatorio en producción');
          }
          // Solo desarrollo local si no se configuró .env
          return { secret: 'dev-only-jwt-secret-change-me', signOptions: { expiresIn: '8h' } };
        }
        return { secret, signOptions: { expiresIn: '8h' } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    PermissionsGuard,
    PermissionService,
    LoginRateLimitGuard,
    OtpRateLimitGuard,
    AlcanceService,
  ],
  exports: [
    JwtModule,
    JwtAuthGuard,
    RolesGuard,
    PermissionsGuard,
    PermissionService,
    LoginRateLimitGuard,
    OtpRateLimitGuard,
    AlcanceService,
  ],
})
export class AuthModule {}
