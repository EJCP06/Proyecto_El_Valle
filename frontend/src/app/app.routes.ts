import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { permissionGuard } from './core/guards/permission.guard';

export const routes: Routes = [
  // Public
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login.component').then(
        (m) => m.LoginComponent
      ),
  },

  // Protected – wrapped in the dashboard layout
  {
    path: 'app',
    loadComponent: () =>
      import('./layout/dashboard-layout/dashboard-layout.component').then(
        (m) => m.DashboardLayoutComponent
      ),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        canActivate: [permissionGuard],
        data: { module: 'dashboard', action: 'ver' },
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent
          ),
      },
      {
        path: 'consejos',
        canActivate: [permissionGuard],
        data: { module: 'consejos', action: 'ver' },
        children: [
          {
            path: '',
            loadComponent: () =>
              import(
                './features/consejos-comunales/consejo-list.component'
              ).then((m) => m.ConsejoListComponent),
          },
          {
            path: ':id',
            loadComponent: () =>
              import(
                './features/consejos-comunales/consejo-detail.component'
              ).then((m) => m.ConsejoDetailComponent),
          },
        ],
      },
      {
        path: 'familias',
        canActivate: [permissionGuard],
        data: { module: 'familias', action: 'ver' },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/familias/familia-list.component').then(
                (m) => m.FamiliaListComponent
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./features/familias/familia-detail.component').then(
                (m) => m.FamiliaDetailComponent
              ),
          },
        ],
      },
      {
        path: 'formularios',
        canActivate: [permissionGuard],
        data: { module: 'formularios', action: 'ver' },
        children: [
          {
            path: '',
            loadComponent: () =>
              import(
                './features/formularios/formulario-list.component'
              ).then((m) => m.FormularioListComponent),
          },
          {
            path: ':id/responder',
            canActivate: [roleGuard],
            data: { roles: ['vocero'] },
            loadComponent: () =>
              import(
                './features/formularios/formulario-responder.component'
              ).then((m) => m.FormularioResponderComponent),
          },
        ],
      },
      {
        path: 'reportes',
        canActivate: [permissionGuard],
        data: { module: 'reportes', action: 'ver' },
        loadComponent: () =>
          import('./features/reportes/reportes.component').then(
            (m) => m.ReportesComponent
          ),
      },
      {
        path: 'catalogos',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/configuracion/catalogos-list.component').then(
                (m) => m.CatalogosListComponent
              ),
          },
          {
            path: 'preguntas-seguridad',
            canActivate: [permissionGuard],
            data: { module: 'preguntas_seguridad', action: 'ver' },
            loadComponent: () =>
              import('./features/configuracion/configuracion.component').then(
                (m) => m.ConfiguracionComponent
              ),
          },
          {
            path: ':seccion',
            loadComponent: () =>
              import('./features/configuracion/configuracion.component').then(
                (m) => m.ConfiguracionComponent
              ),
          },
        ],
      },
      {
        path: 'perfil',
        loadComponent: () =>
          import('./features/perfil/perfil.component').then(
            (m) => m.PerfilComponent
          ),
      },
      {
        path: 'usuarios',
        canActivate: [roleGuard],
        data: { roles: ['administrador', 'coordinador'] },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/usuarios/usuario-list.component').then(
                (m) => m.UsuarioListComponent
              ),
          },
        ],
      },
      {
        path: 'permisologia',
        canActivate: [roleGuard],
        data: { roles: ['administrador'] },
        loadComponent: () =>
          import('./features/permisologia/permisologia.component').then(
            (m) => m.PermisologiaComponent
          ),
      },
      {
        path: 'auditoria',
        canActivate: [roleGuard],
        data: { roles: ['administrador'] },
        loadComponent: () =>
          import('./features/auditoria/auditoria.component').then(
            (m) => m.AuditoriaComponent
          ),
      },
      {
        path: 'seguridad-red',
        canActivate: [roleGuard],
        data: { roles: ['administrador'] },
        loadComponent: () =>
          import('./features/seguridad-red/seguridad-red.component').then(
            (m) => m.SeguridadRedComponent
          ),
      },
      {
        path: 'backup',
        canActivate: [roleGuard],
        data: { roles: ['administrador'] },
        loadComponent: () =>
          import('./features/backup/backup.component').then(
            (m) => m.BackupComponent
          ),
      },
    ],
  },

  // Wildcard
  { path: '**', redirectTo: 'login' },
];
