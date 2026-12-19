import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../interfaces/api-response.interface';

export interface PermisoCatalogo {
  id: number;
  modulo: string;
  accion: string;
  descripcion: string | null;
}

export interface RolPermisologia {
  rol: 'administrador' | 'coordinador' | 'vocero';
  nombre: string;
  descripcion: string;
  protegido: boolean;
  usuariosCount: number;
  permisoIds: number[];
  permisosCount: number;
  totalPermisos: number;
}

export interface PermisologiaResponse {
  roles: RolPermisologia[];
  catalogo: PermisoCatalogo[];
}

export interface UpdateRolPermisosResponse {
  rol: string;
  permisoIds: number[];
  permisosCount: number;
  usuariosActualizados: number;
}

@Injectable({ providedIn: 'root' })
export class PermisologiaService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/permisologia`;

  getRoles(): Observable<ApiResponse<PermisologiaResponse>> {
    return this.http.get<ApiResponse<PermisologiaResponse>>(`${this.url}/roles`);
  }

  updateRolPermisos(
    rol: string,
    permisoIds: number[],
  ): Observable<ApiResponse<UpdateRolPermisosResponse>> {
    return this.http.put<ApiResponse<UpdateRolPermisosResponse>>(
      `${this.url}/roles/${rol}`,
      { permisoIds },
    );
  }
}
