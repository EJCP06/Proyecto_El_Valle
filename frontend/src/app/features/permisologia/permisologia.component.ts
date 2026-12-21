import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule,
  KeyRound,
  Shield,
  UserCheck,
  Users,
  Search,
  Lock,
  CheckCheck,
  RotateCcw,
  Save,
} from 'lucide-angular';
import {
  PermisologiaService,
  PermisoCatalogo,
  RolPermisologia,
} from '../../core/services/permisologia.service';
import { NotificationService } from '../../core/services/notification.service';
import { apiErrorMessage } from '../../core/utils/http-error';

interface ModuloPermisosGroup {
  modulo: string;
  titulo: string;
  pendiente?: boolean;
  permisos: PermisoCatalogo[];
}

const MODULO_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  consejos: 'Consejos Comunales',
  familias: 'Familias',
  formularios: 'Formularios',
  reportes: 'Reportes',
  catalogos: 'Catálogos',
  perfil: 'Perfil',
  usuarios: 'Usuarios',
  preguntas_seguridad: 'Preguntas de Seguridad',
  permisologia: 'Permisología',
  auditoria: 'Auditoría',
  seguridad_red: 'Seguridad de Red',
  backup: 'Backup y Restauración',
};

const MODULO_ORDER = [
  'dashboard',
  'consejos',
  'familias',
  'formularios',
  'reportes',
  'catalogos',
  'perfil',
  'usuarios',
  'preguntas_seguridad',
  'permisologia',
  'auditoria',
  'seguridad_red',
  'backup',
];

const MODULOS_PENDIENTES = new Set<string>();
const MODULOS_OCULTOS = new Set(['miembros', 'configuracion']);

const ACCIONES_PERMITIDAS_POR_MODULO: Record<string, string[]> = {
  dashboard: ['ver'],
  consejos: ['ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'observacion'],
  familias: ['ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'formularios', 'responder', 'observacion'],
  formularios: ['ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar', 'asignar', 'observacion'],
  reportes: ['ver', 'exportar', 'plantillas'],
  catalogos: ['ver', 'crear', 'editar', 'eliminar', 'desactivar', 'reactivar'],
  perfil: ['ver', 'editar'],
  usuarios: ['ver', 'crear', 'editar', 'eliminar', 'telegram', 'desactivar', 'reactivar', 'observacion'],
  preguntas_seguridad: ['ver', 'crear', 'editar', 'desactivar', 'reactivar', 'eliminar'],
  permisologia: ['ver'],
  auditoria: ['ver'],
  seguridad_red: ['ver'],
  backup: ['ver'],
};

const ACCION_LABELS: Record<string, string> = {
  ver: 'Ver',
  crear: 'Crear',
  editar: 'Editar',
  eliminar: 'Eliminar',
  desactivar: 'Desactivar',
  reactivar: 'Reactivar',
  observacion: 'Observación',
  formularios: 'Formularios',
  responder: 'Responder',
  asignar: 'Asignar',
  telegram: 'Telegram',
  exportar: 'Exportar',
  plantillas: 'Plantillas',
};

const ACCION_ORDER = [
  'ver',
  'crear',
  'editar',
  'eliminar',
  'desactivar',
  'reactivar',
  'observacion',
  'formularios',
  'responder',
  'asignar',
  'telegram',
  'exportar',
  'plantillas',
];

@Component({
  selector: 'app-permisologia',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './permisologia.component.html',
})
export class PermisologiaComponent implements OnInit {
  readonly KeyRound = KeyRound;
  readonly Shield = Shield;
  readonly UserCheck = UserCheck;
  readonly Users = Users;
  readonly Search = Search;
  readonly Lock = Lock;
  readonly CheckCheck = CheckCheck;
  readonly RotateCcw = RotateCcw;
  readonly Save = Save;

  private svc = inject(PermisologiaService);
  private notify = inject(NotificationService);

  loading = signal(true);
  saving = signal(false);
  roles = signal<RolPermisologia[]>([]);
  catalogo = signal<PermisoCatalogo[]>([]);
  selectedRol = signal<'administrador' | 'coordinador' | 'vocero'>('coordinador');
  selectedIds = signal<Set<number>>(new Set());
  searchQuery = signal('');

  readonly activeRole = computed(
    () => this.roles().find((r) => r.rol === this.selectedRol()) ?? null,
  );

  readonly isProtected = computed(() => Boolean(this.activeRole()?.protegido));

  readonly modulosAgrupados = computed<ModuloPermisosGroup[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const map = new Map<string, PermisoCatalogo[]>();

    for (const p of this.catalogo()) {
      if (MODULOS_OCULTOS.has(p.modulo)) continue;
      const permitidas = ACCIONES_PERMITIDAS_POR_MODULO[p.modulo];
      if (permitidas && !permitidas.includes(p.accion)) continue;
      const list = map.get(p.modulo) ?? [];
      list.push(p);
      map.set(p.modulo, list);
    }

    const keys = [...map.keys()].sort((a, b) => {
      const ia = MODULO_ORDER.indexOf(a);
      const ib = MODULO_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    return keys
      .map((modulo) => {
        const permisos = (map.get(modulo) ?? []).sort((a, b) => {
          const ia = ACCION_ORDER.indexOf(a.accion);
          const ib = ACCION_ORDER.indexOf(b.accion);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        return {
          modulo,
          titulo: MODULO_LABELS[modulo] ?? modulo,
          pendiente: MODULOS_PENDIENTES.has(modulo),
          permisos,
        };
      })
      .filter((g) => {
        if (!q) return true;
        if (g.titulo.toLowerCase().includes(q) || g.modulo.toLowerCase().includes(q)) {
          return true;
        }
        return g.permisos.some(
          (p) =>
            p.accion.toLowerCase().includes(q) ||
            (p.descripcion ?? '').toLowerCase().includes(q),
        );
      });
  });

  readonly hasChanges = computed(() => {
    const role = this.activeRole();
    if (!role || role.protegido) return false;
    const orig = new Set(role.permisoIds);
    const curr = this.selectedIds();
    if (orig.size !== curr.size) return true;
    for (const id of curr) {
      if (!orig.has(id)) return true;
    }
    return false;
  });

  ngOnInit() {
    this.cargarDatos();
  }

  cargarDatos() {
    this.loading.set(true);
    this.svc.getRoles().subscribe({
      next: (res) => {
        const data = res.data;
        this.roles.set(data.roles ?? []);
        this.catalogo.set(data.catalogo ?? []);
        this.syncSelectedIds(this.selectedRol());
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notify.error('Error', apiErrorMessage(err, 'No se pudo cargar la permisología.'));
      },
    });
  }

  selectRol(rol: 'administrador' | 'coordinador' | 'vocero') {
    this.selectedRol.set(rol);
    this.syncSelectedIds(rol);
  }

  private syncSelectedIds(rol: string) {
    const found = this.roles().find((r) => r.rol === rol);
    this.selectedIds.set(new Set(found?.permisoIds ?? []));
  }

  rolIcon(rol: string) {
    if (rol === 'administrador') return this.Shield;
    if (rol === 'coordinador') return this.UserCheck;
    return this.Users;
  }

  accionLabel(accion: string): string {
    return ACCION_LABELS[accion] ?? accion;
  }

  hasPermiso(id: number): boolean {
    return this.selectedIds().has(id);
  }

  isModuloCompleto(grupo: ModuloPermisosGroup): boolean {
    const curr = this.selectedIds();
    return grupo.permisos.length > 0 && grupo.permisos.every((p) => curr.has(p.id));
  }

  togglePermiso(grupo: ModuloPermisosGroup, permiso: PermisoCatalogo) {
    if (this.isProtected() || grupo.pendiente) return;
    const next = new Set(this.selectedIds());
    const verPerm = grupo.permisos.find((p) => p.accion === 'ver');

    if (next.has(permiso.id)) {
      next.delete(permiso.id);
      if (permiso.accion === 'ver') {
        for (const p of this.catalogo()) {
          if (p.modulo === grupo.modulo) {
            next.delete(p.id);
          }
        }
      }
    } else {
      next.add(permiso.id);
      if (permiso.accion !== 'ver' && verPerm) {
        next.add(verPerm.id);
      }
    }

    this.selectedIds.set(next);
  }

  toggleModulo(grupo: ModuloPermisosGroup) {
    if (this.isProtected() || grupo.pendiente) return;
    const next = new Set(this.selectedIds());
    const completo = this.isModuloCompleto(grupo);
    if (completo) {
      for (const p of this.catalogo()) {
        if (p.modulo === grupo.modulo) {
          next.delete(p.id);
        }
      }
    } else {
      for (const p of grupo.permisos) {
        next.add(p.id);
      }
    }
    this.selectedIds.set(next);
  }

  seleccionarTodo() {
    if (this.isProtected()) return;
    this.selectedIds.set(new Set(this.catalogo().map((p) => p.id)));
  }

  limpiarTodo() {
    if (this.isProtected()) return;
    this.selectedIds.set(new Set());
  }

  descartarCambios() {
    this.syncSelectedIds(this.selectedRol());
  }

  guardarCambios() {
    const role = this.activeRole();
    if (!role || role.protegido || !this.hasChanges()) return;

    this.saving.set(true);
    const ids = [...this.selectedIds()].sort((a, b) => a - b);

    this.svc.updateRolPermisos(role.rol, ids).subscribe({
      next: (res) => {
        this.saving.set(false);
        const savedIds = res.data?.permisoIds ?? ids;
        this.roles.update((list) =>
          list.map((r) =>
            r.rol === role.rol
              ? { ...r, permisoIds: savedIds, permisosCount: savedIds.length }
              : r,
          ),
        );
        this.selectedIds.set(new Set(savedIds));
        this.notify.success(
          'Permisología actualizada',
          `Se guardaron ${savedIds.length} permisos para el rol ${role.nombre}.`,
        );
      },
      error: (err) => {
        this.saving.set(false);
        this.notify.error('Error', apiErrorMessage(err, 'No se pudieron guardar los permisos.'));
      },
    });
  }
}
