import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { SidebarService } from '../../core/services/sidebar.service';
import { NotificacionItem, NotificacionesService } from '../../core/services/notificaciones.service';
import { LucideAngularModule, Sun, Moon, Menu, X, Bell, ShieldAlert, CheckCheck, Database } from 'lucide-angular';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.css',
})
export class NavbarComponent implements OnInit, OnDestroy {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  sidebarService = inject(SidebarService);
  notificacionesSvc = inject(NotificacionesService);
  private router = inject(Router);
  private elRef = inject(ElementRef);

  readonly Sun = Sun;
  readonly Moon = Moon;
  readonly Menu = Menu;
  readonly X = X;
  readonly Bell = Bell;
  readonly ShieldAlert = ShieldAlert;
  readonly CheckCheck = CheckCheck;
  readonly Database = Database;

  notificacionesAbiertas = signal(false);
  private estadoTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.notificacionesSvc.iniciarPolling();
    this.auth.refreshEstadoSistema();
    this.estadoTimer = setInterval(() => this.auth.refreshEstadoSistema(), 15_000);
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent): void {
    if (event.key === 'ev_modo_mantenimiento') {
      this.auth.modoMantenimiento.set(event.newValue === 'true');
    }
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.auth.refreshEstadoSistema();
    }
  }

  ngOnDestroy(): void {
    this.notificacionesSvc.detenerPolling();
    if (this.estadoTimer) {
      clearInterval(this.estadoTimer);
      this.estadoTimer = null;
    }
  }

  get noLeidas(): number {
    return this.notificacionesSvc.noLeidas();
  }

  get notificaciones(): NotificacionItem[] {
    return this.notificacionesSvc.notificaciones();
  }

  toggleNotificaciones(): void {
    const abrir = !this.notificacionesAbiertas();
    this.notificacionesAbiertas.set(abrir);
    if (abrir) {
      this.notificacionesSvc.refresh();
    }
  }

  abrirNotificacion(item: NotificacionItem): void {
    this.notificacionesSvc.marcarLeida(item.id);
    this.notificacionesAbiertas.set(false);
    if (item.ruta) {
      this.router.navigateByUrl(item.ruta);
    }
  }

  marcarTodasLeidas(): void {
    this.notificacionesSvc.marcarTodasLeidas();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.notificacionesAbiertas()) return;
    const container = this.elRef.nativeElement.querySelector('.notificaciones-container');
    if (container && !container.contains(event.target as Node)) {
      this.notificacionesAbiertas.set(false);
    }
  }

  initials(): string {
    const name = this.auth.currentUser()?.nombre ?? '';
    return name
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
}
