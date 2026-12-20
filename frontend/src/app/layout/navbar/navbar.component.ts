import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { SidebarService } from '../../core/services/sidebar.service';
import { NotificacionItem, NotificacionesService } from '../../core/services/notificaciones.service';
import {
  LucideAngularModule,
  Sun,
  Moon,
  Menu,
  X,
  Bell,
  ShieldAlert,
  CheckCheck,
  Database,
  ClipboardList,
  CheckCircle2,
  Wrench,
  UserCog,
  KeyRound,
  Home,
  AlertTriangle,
  Clock,
  FilePlus2,
} from 'lucide-angular';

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
  readonly ClipboardList = ClipboardList;
  readonly CheckCircle2 = CheckCircle2;
  readonly Wrench = Wrench;
  readonly UserCog = UserCog;
  readonly KeyRound = KeyRound;
  readonly Home = Home;
  readonly AlertTriangle = AlertTriangle;
  readonly Clock = Clock;
  readonly FilePlus2 = FilePlus2;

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

  iconoNotificacion(tipo: string) {
    if (tipo === 'backup') return this.Database;
    if (tipo === 'mantenimiento') return this.Wrench;
    if (tipo === 'usuarios') return this.UserCog;
    if (tipo === 'permisologia') return this.KeyRound;
    if (tipo === 'familia') return this.Home;
    if (tipo === 'familia_alerta') return this.AlertTriangle;
    if (tipo === 'formulario_asignado') return this.ClipboardList;
    if (tipo === 'formulario_completado') return this.CheckCircle2;
    if (tipo === 'formulario_pendiente') return this.Clock;
    if (tipo === 'formulario_nuevo') return this.FilePlus2;
    return this.ShieldAlert;
  }

  estiloIconoNotificacion(tipo: string): string {
    if (
      tipo === 'backup' ||
      tipo === 'formulario_asignado' ||
      tipo === 'formulario_nuevo' ||
      tipo === 'usuarios' ||
      tipo === 'permisologia' ||
      tipo === 'familia'
    ) {
      return 'bg-[#1B365D]/10 dark:bg-[#0D9488]/20 text-[#1B365D] dark:text-[#34D399]';
    }
    if (tipo === 'formulario_completado') {
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
    }
    if (tipo === 'mantenimiento' || tipo === 'familia_alerta' || tipo === 'formulario_pendiente') {
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400';
    }
    return 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400';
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
