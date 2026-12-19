import { Body, Controller, Get, HttpCode, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { LoginRateLimitGuard } from '../../common/auth/login-rate-limit.guard';
import { AuthService } from './auth.service';
import { ChangePasswordDto, UpdateProfileDto } from './dto/auth-usuario.dto';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('estado-sistema')
  estadoSistema() {
    return this.auth.getEstadoSistema();
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(LoginRateLimitGuard)
  login(@Body() dto: LoginDto, @Req() req: any) {
    return this.auth.login(dto.email, dto.password, req);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  logout(@Req() req: any) {
    return this.auth.logout(req);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  profile(@Req() req: any) {
    return this.auth.profile(req.user.id);
  }

  @Get('me/acceso')
  @UseGuards(JwtAuthGuard)
  getMyAccess(@Req() req: any) {
    return this.auth.getMyAccess(req.user.id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  updateProfile(@Req() req: any, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(req.user.id, dto, req);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(req.user.id, dto, req);
  }
}
