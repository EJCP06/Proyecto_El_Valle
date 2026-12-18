import { CommonModule } from '@angular/common';
import {
  Component,
  ContentChildren,
  Directive,
  EventEmitter,
  Input,
  Optional,
  Output,
  QueryList,
  TemplateRef,
  inject,
} from '@angular/core';
import { LucideAngularModule, ClipboardList } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { PaginationComponent } from '../pagination/pagination.component';

export type TipoColumnaTabla =
  | 'text'
  | 'mono'
  | 'number'
  | 'boolean'
  | 'estado'
  | 'custom';

export type AlineacionColumna = 'left' | 'center' | 'right';

export interface ColumnaTabla<T = any> {
  /** Identificador único de la columna. Soporta rutas con punto (ej. 'empresa.nombre'). */
  clave: string;
  /** Título mostrado en el encabezado. */
  titulo: string;
  /** Tipo de renderizado automático (por defecto 'text'). */
  tipo?: TipoColumnaTabla;
  /** Alineación del contenido. */
  alineacion?: AlineacionColumna;
  /** Extractor opcional para calcular el valor de la celda. */
  valor?: (fila: T) => unknown;
  /** Texto mostrado cuando el valor es null, undefined o cadena vacía (por defecto '—'). */
  vacio?: string;
  /** Clases CSS adicionales para la celda. */
  claseCelda?: string;
  /** Clases CSS adicionales para el encabezado. */
  claseHeader?: string;
  /** Etiqueta para valores true en tipo 'boolean' (por defecto 'Sí'). */
  etiquetaSi?: string;
  /** Etiqueta para valores false en tipo 'boolean' (por defecto 'No'). */
  etiquetaNo?: string;
  /** Muestra "(desactivado)" al lado del texto cuando la fila está inactiva. */
  marcarDesactivado?: boolean;
}

/**
 * Permite escribir una celda personalizada dentro de `app-tabla-dinamica`.
 * Uso:
 *   <ng-template appTablaCelda="acciones" let-fila>...</ng-template>
 */
@Directive({
  selector: 'ng-template[appTablaCelda]',
  standalone: true,
})
export class TablaCeldaDirective {
  @Input('appTablaCelda') clave = '';

  constructor(public readonly templateRef: TemplateRef<any>) {}
}

/**
 * Tabla reutilizable con columnas configurables, estado de carga,
 * estado vacío, badges, acciones, celdas personalizadas y paginación.
 */
@Component({
  selector: 'app-tabla-dinamica',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, PaginationComponent],
  templateUrl: './tabla-dinamica.component.html',
})
export class TablaDinamicaComponent<T = any> {
  private readonly auth = inject(AuthService, { optional: true });

  readonly ClipboardList = ClipboardList;
  readonly skeletonRows = [1, 2, 3, 4, 5];

  @Input({ required: true }) columnas: ColumnaTabla<T>[] = [];
  @Input({ required: true }) datos: T[] = [];

  /** Módulo de permisos (`AuthService.hasPermission`). Opcional. */
  @Input() modulo = '';
  /** Fuerza el permiso de editar; si es null se usa el permiso del módulo. */
  @Input() permisoEditar: boolean | null = null;
  /** Fuerza el permiso de eliminar; si es null se usa el permiso del módulo. */
  @Input() permisoEliminar: boolean | null = null;

  @Input() trackByKey = 'id';
  @Input() trackByFn?: (index: number, fila: T) => unknown;

  @Input() cargando = false;
  @Input() textoCargando = 'Cargando registros...';
  @Input() textoVacio = 'No se encontraron datos.';
  @Input() campoActivo = 'activo';

  @Input() mostrarAcciones = true;
  @Input() mostrarEditar = true;
  @Input() mostrarDesactivar = true;
  @Input() mostrarReactivar = true;
  @Input() editarEnInactivos = false;

  @Input() paginado = true;
  @Input() tamanoPagina = 7;
  @Input() paginaActual = 1;
  @Input() totalRegistros: number | null = null;
  @Input() etiquetaPie = '';
  @Input() mostrarPie = true;

  @Output() editar = new EventEmitter<T>();
  @Output() desactivar = new EventEmitter<T>();
  @Output() reactivar = new EventEmitter<T>();
  @Output() cambiarPagina = new EventEmitter<number>();

  @ContentChildren(TablaCeldaDirective)
  private celdasCustom?: QueryList<TablaCeldaDirective>;

  private paginaLocal = 1;

  get puedeEditar(): boolean {
    if (this.permisoEditar !== null) return this.permisoEditar;
    if (!this.modulo || !this.auth) return true;
    return this.auth.hasPermission(this.modulo, 'editar');
  }

  get puedeEliminar(): boolean {
    if (this.permisoEliminar !== null) return this.permisoEliminar;
    if (!this.modulo || !this.auth) return true;
    return this.auth.hasPermission(this.modulo, 'eliminar');
  }

  get puedeMostrarAcciones(): boolean {
    if (!this.mostrarAcciones) return false;
    // Si la página define su propia plantilla de acciones, ella decide los botones.
    if (this.obtenerTemplate('acciones')) return true;
    return this.puedeEditar || this.puedeEliminar;
  }

  get totalColumnas(): number {
    return this.columnas.length + (this.puedeMostrarAcciones ? 1 : 0);
  }

  get esPaginacionRemota(): boolean {
    return this.totalRegistros !== null;
  }

  get totalRegistrosEfectivo(): number {
    return this.esPaginacionRemota ? (this.totalRegistros ?? 0) : this.datos.length;
  }

  get totalPaginasEfectivo(): number {
    const size = Math.max(1, this.tamanoPagina);
    if (this.esPaginacionRemota) {
      return Math.max(1, Math.ceil((this.totalRegistros ?? 0) / size));
    }
    return Math.max(1, Math.ceil(this.datos.length / size));
  }

  get paginaActualEfectiva(): number {
    const raw = this.esPaginacionRemota ? this.paginaActual : this.paginaLocal;
    return Math.min(Math.max(1, raw), this.totalPaginasEfectivo);
  }

  get filasVisibles(): T[] {
    if (!this.paginado || this.esPaginacionRemota) {
      return this.datos;
    }
    const size = Math.max(1, this.tamanoPagina);
    const inicio = (this.paginaActualEfectiva - 1) * size;
    return this.datos.slice(inicio, inicio + size);
  }

  get filasRelleno(): number[] {
    if (!this.paginado || this.cargando || !this.datos.length) return [];
    const faltantes = Math.max(0, Math.max(1, this.tamanoPagina) - this.filasVisibles.length);
    return Array.from({ length: faltantes }, (_, i) => i);
  }

  get resumenRegistros(): string {
    if (this.esPaginacionRemota) {
      const total = this.totalRegistrosEfectivo;
      return `${total} ${total === 1 ? 'registro' : 'registros'}`;
    }
    const total = this.datos.length;
    const mostrados = this.filasVisibles.length;
    if (this.paginado && total > mostrados) {
      return `Mostrando ${mostrados} de ${total} registros`;
    }
    return `Mostrando ${mostrados} ${mostrados === 1 ? 'registro' : 'registros'}`;
  }

  onCambiarPagina(pagina: number): void {
    if (pagina < 1 || pagina > this.totalPaginasEfectivo) return;
    if (!this.esPaginacionRemota) {
      this.paginaLocal = pagina;
    }
    this.cambiarPagina.emit(pagina);
  }

  trackFila(index: number, fila: T): unknown {
    if (this.trackByFn) return this.trackByFn(index, fila);
    const val = (fila as Record<string, unknown>)?.[this.trackByKey];
    return val ?? index;
  }

  estaActiva(fila: T): boolean {
    if (!this.campoActivo) return true;
    return (fila as Record<string, unknown>)?.[this.campoActivo] !== false;
  }

  obtenerTemplate(clave: string): TemplateRef<any> | null {
    return this.celdasCustom?.find((c) => c.clave === clave)?.templateRef ?? null;
  }

  obtenerValor(fila: T, col: ColumnaTabla<T>): unknown {
    if (col.valor) return col.valor(fila);
    return col.clave
      .split('.')
      .reduce<unknown>((acc, key) => (acc != null ? (acc as Record<string, unknown>)[key] : undefined), fila);
  }

  formatearValor(fila: T, col: ColumnaTabla<T>): string {
    const val = this.obtenerValor(fila, col);
    if (val === null || val === undefined || val === '') {
      return col.vacio ?? '—';
    }
    return String(val);
  }

  esVerdadero(valor: unknown): boolean {
    return Boolean(valor);
  }

  private alineacionEfectiva(col: ColumnaTabla<T>): AlineacionColumna {
    if (col.alineacion) return col.alineacion;
    if (col.tipo === 'number') return 'right';
    return 'center';
  }

  clasesHeader(col: ColumnaTabla<T>): string {
    const alignClass = this.claseAlineacion(col);
    return ['px-5 py-3', alignClass, col.claseHeader ?? ''].filter(Boolean).join(' ');
  }

  clasesCelda(col: ColumnaTabla<T>): string {
    const alignClass = this.claseAlineacion(col);
    const tipoClass =
      col.tipo === 'mono'
        ? 'font-mono text-[13px] font-medium text-slate-700 dark:text-slate-300'
        : 'text-sm text-slate-500 dark:text-slate-400';
    return ['px-4 py-2.5', alignClass, tipoClass, col.claseCelda ?? ''].filter(Boolean).join(' ');
  }

  private claseAlineacion(col: ColumnaTabla<T>): string {
    const align = this.alineacionEfectiva(col);
    return align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
  }
}
