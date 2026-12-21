import { Component, HostListener, inject, signal, OnInit } from "@angular/core";
import { Router, RouterLink, RouterLinkActive } from "@angular/router";
import { CommonModule } from "@angular/common";
import { AuthService } from "../../core/services/auth.service";
import { SidebarService } from "../../core/services/sidebar.service";
import { NAV_ITEMS, NavItem } from "../../core/constants/navigation";
import {
  LucideAngularModule,
  Building2,
  LogOut,
  X,
  ChevronDown,
} from "lucide-angular";

@Component({
  selector: "app-sidebar",
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, LucideAngularModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css',
})
export class SidebarComponent implements OnInit {
  auth = inject(AuthService);
  router = inject(Router);
  sidebarService = inject(SidebarService);

  isDesktop = signal(true);
  logoutLoading = signal(false);
  openSections = signal<Set<string>>(new Set());

  readonly LogOut = LogOut;
  readonly Building2 = Building2;
  readonly X = X;
  readonly ChevronDown = ChevronDown;

  ngOnInit() {
    this.syncResponsiveState();
  }

  @HostListener("window:resize")
  onWindowResize() {
    this.syncResponsiveState();
  }

  private syncResponsiveState() {
    if (typeof window !== 'undefined') {
      if (window.innerWidth >= 1024) {
        this.sidebarService.close();
        this.isDesktop.set(true);
      } else {
        this.isDesktop.set(false);
        this.sidebarService.close();
      }
    }
  }

  toggleSection(label: string) {
    this.openSections.update(sections => {
      const newSections = new Set(sections);
      if (newSections.has(label)) {
        newSections.delete(label);
      } else {
        newSections.add(label);
      }
      return newSections;
    });
  }

  isSectionOpen(label: string): boolean {
    return this.openSections().has(label);
  }

  isChildActive(route?: string): boolean {
    if (!route) return false;
    return this.router.url === route || this.router.url.startsWith(route + '/');
  }

  onLinkClick() {
    this.sidebarService.close();
  }

  visibleItems() {
    const user = this.auth.currentUser();

    const canSee = (item: NavItem): boolean => {
      if (!user) return false;

      if (item.roles && !item.roles.includes(user.rol)) {
        return false;
      }

      if (item.module) {
        return this.auth.hasPermission(
          item.module,
          item.action ?? 'ver',
        );
      }

      return true;
    };

    return NAV_ITEMS
      .filter((item) => {
        if (item.children) {
          return canSee(item) || item.children.some((child) => canSee(child));
        }

        return canSee(item);
      })
      .map((item) => {
        if (!item.children) {
          return item;
        }

        const children = item.children.filter((child) => canSee(child));

        return {
          ...item,
          children,
        };
      })
      .filter((item) => !item.children || item.children.length > 0);
  }

  initials(): string {
    const name = this.auth.currentUser()?.nombre ?? "";
    return name
      .split(" ")
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();
  }

  logout() {
    if (this.logoutLoading()) return;
    this.logoutLoading.set(true);
    this.auth.logoutAsync().subscribe({
      next: () => {
        this.sidebarService.close();
        this.logoutLoading.set(false);
        this.router.navigate(["/login"]);
      },
      error: () => {
        this.auth.logout(true);
        this.sidebarService.close();
        this.logoutLoading.set(false);
        this.router.navigate(["/login"]);
      },
    });
  }
}
