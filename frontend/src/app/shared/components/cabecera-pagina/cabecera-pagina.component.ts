import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckCircle2, ChevronDown, LucideAngularModule, Search, X } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { AutocompleteSelectComponent } from '../autocomplete-select/autocomplete-select.component';

export interface OpcionFiltroCabecera {
  valor: any;
  etiqueta: string;
}

export interface FiltroCabecera {
  /** Identificador único del filtro. */
  clave: string;
  /** Etiqueta accesible / aria-label del selector. */
  etiqueta: string;
  /** Valor seleccionado actualmente (valor estático o getter reactivo). */
  valor: any | (() => any);
  /** Lista de opciones (estática o getter reactivo). */
  opciones: OpcionFiltroCabecera[] | (() => OpcionFiltroCabecera[]);
  /** Texto de la opción "todos" (si se omite, no se renderiza opción vacía). */
  opcionTodos?: string;
  /** Valor de la opción "todos" (por defecto `''`). */
  valorTodos?: any;
  /** Clases de ancho opcionales (por defecto `'w-full sm:w-52'`). */
  claseAncho?: string;
  /** Callback directo al cambiar el valor. */
  alCambiar?: (valor: any) => void;
}

/**
 * Cabecera reutilizable para páginas de listado:
 * título, subtítulo, buscador (con filtro integrado), filtros extra,
 * switch de inactivos y botón de crear.
 */
@Component({
  selector: 'app-cabecera-pagina',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, AutocompleteSelectComponent],
  templateUrl: './cabecera-pagina.component.html',
})
export class CabeceraPaginaComponent {
  private readonly auth = inject(AuthService);
  private readonly elRef = inject(ElementRef);

  readonly Search = Search;
  readonly X = X;
  readonly ChevronDown = ChevronDown;
  readonly CheckCircle2 = CheckCircle2;

  dropdownFiltroAbierto = false;

  @Input({ required: true }) titulo = '';
  @Input() subtitulo = '';
  @Input() error: string | null = null;

  /** Módulo de permisos (`AuthService.hasPermission`). Opcional. */
  @Input() modulo = '';
  /** Fuerza el estado del botón de crear; si es null se usa el permiso del módulo. */
  @Input() puedeCrear: boolean | null = null;

  @Input() mostrarSwitchInactivos = false;
  @Input() mostrarInactivos = false;
  @Input() textoSwitchInactivos = 'Mostrar inactivos';

  @Input() textoBoton = '';
  @Input() botonDeshabilitado = false;

  @Input() mostrarBusqueda = false;
  @Input() busqueda = '';
  @Input() placeholderBusqueda = 'Buscar...';

  @Input() filtros: FiltroCabecera[] = [];
  @Input() tieneFiltrosCustom = false;

  @Output() toggleInactivos = new EventEmitter<void>();
  @Output() crear = new EventEmitter<void>();
  @Output() busquedaChange = new EventEmitter<string>();
  @Output() filtroChange = new EventEmitter<{ clave: string; valor: any }>();

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.dropdownFiltroAbierto) return;
    const container = this.elRef.nativeElement.querySelector('.search-filter-container');
    if (container && !container.contains(event.target as Node)) {
      this.dropdownFiltroAbierto = false;
    }
  }

  get puedeCrearEfectivo(): boolean {
    if (this.puedeCrear !== null) return this.puedeCrear;
    if (!this.modulo) return true;
    return this.auth.hasPermission(this.modulo, 'crear');
  }

  get mostrarBarraFiltros(): boolean {
    return this.mostrarBusqueda || this.filtros.length > 0 || this.tieneFiltrosCustom;
  }

  /** El primer filtro se integra dentro del buscador cuando ambos están presentes. */
  get filtroIntegrado(): FiltroCabecera | null {
    return this.mostrarBusqueda && this.filtros.length > 0 ? this.filtros[0] : null;
  }

  get filtrosRestantes(): FiltroCabecera[] {
    return this.filtroIntegrado ? this.filtros.slice(1) : this.filtros;
  }

  readonly etiquetaOpcionFiltro = (op: OpcionFiltroCabecera): string => op?.etiqueta ?? '';
  readonly valorOpcionFiltro = (op: OpcionFiltroCabecera): any => op?.valor;

  obtenerValorFiltro(filtro: FiltroCabecera): any {
    return typeof filtro.valor === 'function' ? filtro.valor() : filtro.valor;
  }

  obtenerOpcionesFiltro(filtro: FiltroCabecera): OpcionFiltroCabecera[] {
    return typeof filtro.opciones === 'function' ? filtro.opciones() : filtro.opciones;
  }

  obtenerOpcionesIntegrado(filtro: FiltroCabecera): OpcionFiltroCabecera[] {
    const base = this.obtenerOpcionesFiltro(filtro);
    if (filtro.opcionTodos === undefined) return base;
    const valTodos = filtro.valorTodos !== undefined ? filtro.valorTodos : '';
    const yaExiste = base.some((o) => o.valor === valTodos);
    return yaExiste ? base : [{ valor: valTodos, etiqueta: filtro.opcionTodos }, ...base];
  }

  etiquetaFiltroIntegrado(filtro: FiltroCabecera): string {
    const actual = this.obtenerValorFiltro(filtro);
    const opciones = this.obtenerOpcionesIntegrado(filtro);
    const encontrada = opciones.find((o) => o.valor === actual);
    return encontrada?.etiqueta ?? filtro.opcionTodos ?? filtro.etiqueta;
  }

  toggleDropdownFiltro(): void {
    this.dropdownFiltroAbierto = !this.dropdownFiltroAbierto;
  }

  seleccionarFiltroIntegrado(filtro: FiltroCabecera, valor: any): void {
    this.dropdownFiltroAbierto = false;
    this.onFiltroChange(filtro, valor);
  }

  onBusquedaChange(valor: string): void {
    this.busqueda = valor;
    this.busquedaChange.emit(valor);
  }

  onFiltroChange(filtro: FiltroCabecera, valor: any): void {
    filtro.alCambiar?.(valor);
    this.filtroChange.emit({ clave: filtro.clave, valor });
  }
}
