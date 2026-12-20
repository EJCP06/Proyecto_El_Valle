import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';

export class PreguntaSeguridadDto {
  @Type(() => Number)
  @IsInt()
  preguntaId: number;

  @IsString()
  @IsNotEmpty()
  respuesta: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  nombres?: string;

  @IsOptional()
  @IsString()
  apellidos?: string;

  @IsOptional()
  @IsString()
  @IsIn(['V', 'E', 'P'])
  tipoDocumento?: 'V' | 'E' | 'P';

  @IsOptional()
  @IsString()
  cedula?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsOptional()
  @IsString()
  password?: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsString()
  @IsNotEmpty()
  newPassword: string;
}

export class CreateUserDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  nombres?: string;

  @IsOptional()
  @IsString()
  apellidos?: string;

  @IsOptional()
  @IsString()
  @IsIn(['V', 'E', 'P'])
  tipoDocumento?: 'V' | 'E' | 'P';

  @IsOptional()
  @IsString()
  cedula?: string;

  @IsString()
  @IsNotEmpty()
  email: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsString()
  @IsNotEmpty()
  password: string;

  @IsOptional()
  @IsString()
  @IsIn(['administrador', 'coordinador', 'vocero'])
  rol?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PreguntaSeguridadDto)
  preguntasSeguridad?: PreguntaSeguridadDto[];

  @IsOptional()
  @IsArray()
  consejoIds?: number[];
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  nombres?: string;

  @IsOptional()
  @IsString()
  apellidos?: string;

  @IsOptional()
  @IsString()
  @IsIn(['V', 'E', 'P'])
  tipoDocumento?: 'V' | 'E' | 'P';

  @IsOptional()
  @IsString()
  cedula?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsOptional()
  @IsString()
  @IsIn(['administrador', 'coordinador', 'vocero'])
  rol?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PreguntaSeguridadDto)
  preguntasSeguridad?: PreguntaSeguridadDto[];

  @IsOptional()
  @IsArray()
  consejoIds?: number[];
}

export class SetConsejosDto {
  @IsArray()
  consejoIds: number[];
}

export class SetPermisosDto {
  @IsArray()
  permisoIds: number[];
}
