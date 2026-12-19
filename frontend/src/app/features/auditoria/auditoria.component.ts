import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, JsonPipe } from '@angular/common';
import { LucideAngularModule, RefreshCw, Eye, FilterX } from 'lucide-angular';
import { AuditoriaService } from '../../core/services/auditoria.service';
import { Auditoria } from '../../core/models/auditoria.model';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaCeldaDirective,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';
import { DatePickerComponent } from '../../shared/components/date-picker/date-picker.component';

@Component({
  selector: 'app-auditoria',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    JsonPipe,
    LucideAngularModule,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
    DatePickerComponent,
  ],
  templateUrl: './auditoria.component.html',
})
export class AuditoriaComponent implements OnInit {
  readonly RefreshCw = RefreshCw;
  readonly Eye = Eye;
  readonly FilterX = FilterX;

  private svc = inject(AuditoriaService);

  pageSize = 7;
  page = 1;
  total = 0;

  registros = signal<Auditoria[]>([]);
  loading = signal(true);
  detalleActual = signal<Auditoria | null>(null);

  entidades = signal<string[]>([
    'AUTENTICACIÓN',
    'BACKUP',
    'CATALOGOS',
    'CONFIGURACIÓN',
    'CONSEJOS',
    'FAMILIAS',
    'FORMULARIOS',
    'MIEMBROS',
    'PERMISOLOGIA',
    'REPORTES',
    'USUARIO',
  ]);
  acciones = signal<string[]>([
    'ASIGNAR',
    'CAMBIAR CONTRASEÑA',
    'CERRAR SESIÓN',
    'CREAR',
    'CREAR BACKUP',
    'DESACTIVAR',
    'DESBLOQUEAR IP',
    'ELIMINAR',
    'ELIMINAR BACKUP',
    'EXPORTAR REPORTE',
    'INICIAR SESIÓN',
    'INICIAR SESIÓN FALLIDO',
    'MODIFICAR',
    'MODIFICAR PERFIL',
    'MODIFICAR PREGUNTAS DE SEGURIDAD',
    'REACTIVAR',
    'REGISTRAR',
    'RESPONDER',
    'RESTAURAR BACKUP',
    'VERIFICAR BACKUP',
    'VINCULAR TELEGRAM',
  ]);

  filtros: { search: string; entidad: string; accion: string; desde: string; hasta: string } = {
    search: '',
    entidad: '',
    accion: '',
    desde: '',
    hasta: '',
  };

  readonly columnas: ColumnaTabla<Auditoria>[] = [
    { clave: 'fecha', titulo: 'Fecha' },
    { clave: 'usuario', titulo: 'Usuario' },
    { clave: 'accion', titulo: 'Acción' },
    { clave: 'entidad', titulo: 'Módulo', claseCelda: 'font-semibold' },
    { clave: 'ip', titulo: 'IP', claseCelda: 'font-mono text-xs' },
    { clave: 'detalle', titulo: 'Detalle' },
  ];

  readonly filtrosCabecera: FiltroCabecera[] = [
    {
      clave: 'entidad',
      etiqueta: 'Módulo',
      valor: () => this.filtros.entidad,
      opciones: () => this.entidades().map((e) => ({ valor: e, etiqueta: e })),
      opcionTodos: 'TODO',
      valorTodos: '',
      alCambiar: (valor) => {
        this.filtros.entidad = valor ?? '';
        this.aplicarFiltro();
      },
    },
    {
      clave: 'accion',
      etiqueta: 'Acción',
      valor: () => this.filtros.accion,
      opciones: () => this.acciones().map((a) => ({ valor: a, etiqueta: a })),
      opcionTodos: 'Todas las acciones',
      valorTodos: '',
      alCambiar: (valor) => {
        this.filtros.accion = valor ?? '';
        this.aplicarFiltro();
      },
    },
  ];

  private buscarTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRequestId = 0;

  ngOnInit() {
    this.load();
  }

  onSearchChange(value: string | undefined) {
    this.filtros.search = value || '';
    this.page = 1;
    this.aplicarBusqueda();
  }

  aplicarBusqueda() {
    if (this.buscarTimer) clearTimeout(this.buscarTimer);
    this.buscarTimer = setTimeout(() => this.aplicarFiltro(), 350);
  }

  aplicarFiltro() {
    this.page = 1;
    this.load();
  }

  cambiarPagina(p: number) {
    this.page = p;
    this.load();
  }

  filtrosActivos(): boolean {
    return !!(this.filtros.search || this.filtros.entidad || this.filtros.accion || this.filtros.desde || this.filtros.hasta);
  }

  limpiarFiltros() {
    this.filtros = { search: '', entidad: '', accion: '', desde: '', hasta: '' };
    this.page = 1;
    this.load();
  }

  verDetalle(a: Auditoria) {
    this.detalleActual.set(a);
  }

  private normalizarFecha(fecha: string): string {
    return fecha ? fecha.replace('T', ' ') : '';
  }

  load() {
    const requestId = ++this.lastRequestId;
    this.loading.set(true);
    this.svc.getAll({
      page: this.page,
      limit: this.pageSize,
      search: this.filtros.search.trim() || undefined,
      entidad: this.filtros.entidad || undefined,
      accion: this.filtros.accion || undefined,
      desde: this.filtros.desde ? `${this.normalizarFecha(this.filtros.desde)} 00:00:00` : undefined,
      hasta: this.filtros.hasta ? `${this.normalizarFecha(this.filtros.hasta)} 23:59:59` : undefined,
    }).subscribe({
      next: (r) => {
        if (requestId !== this.lastRequestId) return;
        this.registros.set(r.data);
        this.total = r.pagination?.total ?? 0;
        this.coleccionarOpciones(r.data);
        this.loading.set(false);
      },
      error: () => {
        if (requestId !== this.lastRequestId) return;
        this.loading.set(false);
      },
    });
  }

  private coleccionarOpciones(data: Auditoria[]) {
    const ent = new Set(this.entidades());
    const acc = new Set(this.acciones());
    for (const a of data) {
      ent.add(a.entidad);
      acc.add(a.accion);
    }
    this.entidades.set([...ent].sort());
    this.acciones.set([...acc].sort());
  }

  claseAccion(accion: string): string {
    const a = accion.toUpperCase();
    if (a.includes('FALLIDO') || a.includes('INCORRECTA') || a.includes('INCORRECTO') || a.includes('REVOCADA')) {
      return 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400';
    }
    if (a.includes('SESIÓN') || a.includes('INICIAR')) {
      return 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400';
    }
    if (a.includes('CREAR') || a.includes('VERIFICAR')) {
      return 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400';
    }
    if (a.includes('MODIFICAR') || a.includes('CAMBIAR') || a.includes('RESTABLECER') || a.includes('SOLICITAR')) {
      return 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400';
    }
    return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400';
  }
}
