import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../interfaces/api-response.interface';

export interface CatalogoItem {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface CatalogoElementoInput {
  id?: number;
  uid?: string;
  nombre: string;
}

export interface CatalogoDefinicion {
  id: number;
  slug: string;
  nombre: string;
  descripcion?: string | null;
  esSistema: boolean;
  activo: boolean;
  numElementos?: number;
  elementos?: CatalogoItem[];
  createdAt?: string;
}

export type CatalogoNombre = string;

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private readonly url = `${environment.apiUrl}/catalogos`;
  private http = inject(HttpClient);

  // Definiciones de catálogos
  listarDefiniciones(): Observable<ApiResponse<CatalogoDefinicion[]>> {
    return this.http.get<ApiResponse<CatalogoDefinicion[]>>(this.url);
  }

  listarActivosConElementos(): Observable<ApiResponse<CatalogoDefinicion[]>> {
    return this.http.get<ApiResponse<CatalogoDefinicion[]>>(`${this.url}/activos-con-elementos`);
  }

  obtenerDefinicionPorId(id: number): Observable<ApiResponse<CatalogoDefinicion>> {
    return this.http.get<ApiResponse<CatalogoDefinicion>>(`${this.url}/definicion/id/${id}`);
  }

  obtenerDefinicion(slug: string): Observable<ApiResponse<CatalogoDefinicion>> {
    return this.http.get<ApiResponse<CatalogoDefinicion>>(`${this.url}/definicion/${slug}`);
  }

  crearDefinicion(data: {
    nombre: string;
    descripcion?: string;
    activo?: boolean;
    elementos?: CatalogoElementoInput[];
  }): Observable<ApiResponse<CatalogoDefinicion>> {
    return this.http.post<ApiResponse<CatalogoDefinicion>>(this.url, data);
  }

  actualizarDefinicion(
    id: number,
    data: Partial<{
      nombre: string;
      descripcion: string;
      activo: boolean;
      elementos: CatalogoElementoInput[];
    }>,
  ): Observable<ApiResponse<CatalogoDefinicion>> {
    return this.http.patch<ApiResponse<CatalogoDefinicion>>(`${this.url}/definicion/${id}`, data);
  }

  eliminarDefinicion(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.url}/definicion/${id}`);
  }

  // Elementos dentro de un catálogo
  getAll(catalogo: CatalogoNombre): Observable<ApiResponse<CatalogoItem[]>> {
    return this.http.get<ApiResponse<CatalogoItem[]>>(`${this.url}/${catalogo}`);
  }

  getActive(catalogo: CatalogoNombre): Observable<ApiResponse<CatalogoItem[]>> {
    return this.http.get<ApiResponse<CatalogoItem[]>>(`${this.url}/${catalogo}/activos`);
  }

  create(catalogo: CatalogoNombre, nombre: string): Observable<ApiResponse<CatalogoItem>> {
    return this.http.post<ApiResponse<CatalogoItem>>(`${this.url}/${catalogo}`, { nombre });
  }

  update(catalogo: CatalogoNombre, id: number, data: Partial<CatalogoItem>): Observable<ApiResponse<CatalogoItem>> {
    return this.http.patch<ApiResponse<CatalogoItem>>(`${this.url}/${catalogo}/${id}`, data);
  }

  delete(catalogo: CatalogoNombre, id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.url}/${catalogo}/${id}`);
  }
}
