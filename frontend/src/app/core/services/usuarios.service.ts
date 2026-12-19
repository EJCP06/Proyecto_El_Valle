import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Usuario } from '../models/usuario.model';
import { ApiResponse, PaginatedResponse } from '../interfaces/api-response.interface';

@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private readonly url = `${environment.apiUrl}/auth/usuarios`;
  private http: HttpClient = inject(HttpClient);

  getAll(page = 1, limit = 10): Observable<PaginatedResponse<Usuario>> {
    const params = new HttpParams().set('page', page).set('limit', limit);
    return this.http.get<PaginatedResponse<Usuario>>(this.url, { params });
  }

  getById(id: number): Observable<ApiResponse<Usuario>> {
    return this.http.get<ApiResponse<Usuario>>(`${this.url}/${id}`);
  }

  create(data: Partial<Usuario> & { password: string }): Observable<ApiResponse<Usuario>> {
    return this.http.post<ApiResponse<Usuario>>(this.url, data);
  }

  update(id: number, data: Partial<Usuario>): Observable<ApiResponse<Usuario>> {
    return this.http.patch<ApiResponse<Usuario>>(`${this.url}/${id}`, data);
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.url}/${id}`);
  }

  deactivate(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.url}/${id}`);
  }

  vincularTelegram(email: string, codigo: string): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${environment.apiUrl}/auth/recuperacion/vincular-telegram`, { email, codigo });
  }

    getUserConsejos(id: number): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.url}/${id}/consejos`);
  }

  setUserConsejos(id: number, consejoIds: number[]): Observable<ApiResponse<any[]>> {
    return this.http.put<ApiResponse<any[]>>(`${this.url}/${id}/consejos`, { consejoIds });
  }

  getUserPermisos(id: number): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.url}/${id}/permisos`);
  }

  setUserPermisos(id: number, permisoIds: number[]): Observable<ApiResponse<any[]>> {
    return this.http.put<ApiResponse<any[]>>(`${this.url}/${id}/permisos`, { permisoIds });
  }

  getPermisosCatalogo(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${environment.apiUrl}/auth/permisos`);
  }
  
}
