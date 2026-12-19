import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ApiResponse } from '../interfaces/api-response.interface';

export interface NotificacionApi {
  id: string;
  titulo: string;
  mensaje: string;
  fecha: string;
  tipo: string;
  ruta?: string;
  activa?: boolean;
}

export interface NotificacionItem extends NotificacionApi {
  leida: boolean;
  fechaTexto: string;
}

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/configuracion/notificaciones`;

  readonly notificaciones = signal<NotificacionItem[]>([]);
  readonly noLeidas = computed(() => this.notificaciones().filter((n) => !n.leida).length);

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  iniciarPolling(): void {
    this.refresh();
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => this.refresh(), 60_000);
  }

  detenerPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  refresh(): void {
    const user = this.auth.currentUser();
    if (!user || user.rol !== 'administrador') {
      this.notificaciones.set([]);
      return;
    }
    this.http.get<ApiResponse<NotificacionApi[]>>(this.url).subscribe({
      next: (res) => {
        const leidas = this.obtenerIdsLeidos(user.id);
        const items: NotificacionItem[] = (res.data ?? []).map((n) => ({
          ...n,
          leida: leidas.has(n.id),
          fechaTexto: this.formatearFecha(n.fecha),
        }));
        this.notificaciones.set(items);
      },
      error: () => {},
    });
  }

  marcarLeida(id: string): void {
    const user = this.auth.currentUser();
    if (!user) return;
    const leidas = this.obtenerIdsLeidos(user.id);
    leidas.add(id);
    this.guardarIdsLeidos(user.id, leidas);
    this.notificaciones.update((list) =>
      list.map((n) => (n.id === id ? { ...n, leida: true } : n)),
    );
  }

  marcarTodasLeidas(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    const leidas = this.obtenerIdsLeidos(user.id);
    for (const n of this.notificaciones()) leidas.add(n.id);
    this.guardarIdsLeidos(user.id, leidas);
    this.notificaciones.update((list) => list.map((n) => ({ ...n, leida: true })));
  }

  private storageKey(userId: number): string {
    return `ev_notif_read_${userId}`;
  }

  private obtenerIdsLeidos(userId: number): Set<string> {
    try {
      const raw = localStorage.getItem(this.storageKey(userId));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set<string>(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set<string>();
    }
  }

  private guardarIdsLeidos(userId: number, ids: Set<string>): void {
    try {
      const recientes = [...ids].slice(-100);
      localStorage.setItem(this.storageKey(userId), JSON.stringify(recientes));
    } catch {
      /* ignore */
    }
  }

  private formatearFecha(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }
}
