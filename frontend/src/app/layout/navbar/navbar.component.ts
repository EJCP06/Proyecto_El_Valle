import { Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { SidebarService } from '../../core/services/sidebar.service';
import { LucideAngularModule, Sun, Moon, Menu, X, Bell } from 'lucide-angular';

export interface NotificacionItem {
  id: string;
  titulo: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
}

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.css',
})
export class NavbarComponent {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  sidebarService = inject(SidebarService);
  private elRef = inject(ElementRef);

  readonly Sun = Sun;
  readonly Moon = Moon;
  readonly Menu = Menu;
  readonly X = X;
  readonly Bell = Bell;

  notificacionesAbiertas = signal(false);
  notificaciones = signal<NotificacionItem[]>([]);

  get noLeidas(): number {
    return this.notificaciones().filter((n) => !n.leida).length;
  }

  toggleNotificaciones(): void {
    this.notificacionesAbiertas.update((v) => !v);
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
