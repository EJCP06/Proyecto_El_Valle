import { CommonModule } from '@angular/common';
import {
  Component,
  ContentChildren,
  Directive,
  EventEmitter,
  HostListener,
  Input,
  Output,
  QueryList,
  TemplateRef,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlignLeft,
  Building2,
  Calendar,
  CreditCard,
  FileText,
  Globe,
  Hash,
  LucideAngularModule,
  Mail,
  Map,
  MapPin,
  Phone,
  Tag,
  User,
  X,
} from 'lucide-angular';
import { AutocompleteSelectComponent } from '../autocomplete-select/autocomplete-select.component';

export type TipoCampoModal =
  | 'text'
  | 'number'
  | 'date'
  | 'email'
  | 'tel'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'custom';

export interface OpcionCampoModal {
  valor: any;
  etiqueta: string;
}

export interface CampoFormulario<T = any> {
  /** Propiedad dentro de `modelo` (también coincide con `[appModalCampo]`). */
  clave: string;
  /** Etiqueta visible del campo. */
  etiqueta: string;
  /** Tipo de control (por defecto 'text'). */
  tipo?: TipoCampoModal;
  /** Si el campo es obligatorio (agrega `*` y valida que no esté vacío). */
  requerido?: boolean;
  /** Placeholder del input/textarea. */
  placeholder?: string;
  /** Texto de ayuda debajo del control (estático o dinámico según el modelo). */
  ayuda?: string | ((modelo: T) => string);
  /** Opciones para tipo `'select'` (lista fija o función reactiva). */
  opciones?: OpcionCampoModal[] | ((modelo: T) => OpcionCampoModal[]);
  /** Etiqueta de la primera opción vacía en un `'select'`. */
  opcionVacia?: string | ((modelo: T) => string);
  /** Valor asignado cuando se selecciona la opción vacía (por defecto `''`). */
  valorVacio?: any;
  /** Deshabilita el campo (booleano o función según el modelo). */
  deshabilitado?: boolean | ((modelo: T) => boolean);
  /** Oculta el campo dinámicamente (booleano o función según el modelo). */
  oculto?: boolean | ((modelo: T) => boolean);
  /** Ocupa 1 o 2 columnas en un modal de 2 columnas (por defecto `1`). */
  colSpan?: 1 | 2;
  /** Aplica fuente monoespaciada. */
  mono?: boolean;
  /** Aplica transformación a mayúsculas visualmente. */
  mayusculas?: boolean;
  /** Atributos HTML opcionales. */
  maxlength?: number;
  min?: number;
  max?: number;
  step?: string | number;
  filas?: number;
  /** Icono de Lucide opcional para mostrar dentro del input. */
  icono?: any;
  /** Callback opcional cuando cambia el valor del campo. */
  alCambiar?: (valor: any, modelo: T) => void;
}

/**
 * Permite escribir un campo personalizado dentro de `app-modal-formulario`.
 * Uso:
 *   <ng-template appModalCampo="activo" let-modelo>...</ng-template>
 */
@Directive({
  selector: 'ng-template[appModalCampo]',
  standalone: true,
})
export class ModalCampoDirective {
  @Input('appModalCampo') clave = '';

  constructor(public readonly templateRef: TemplateRef<any>) {}
}

/**
 * Modal de formulario reutilizable: recibe la lista de campos y el modelo,
 * valida los obligatorios y emite `guardar` con el modelo actualizado.
 */
@Component({
  selector: 'app-modal-formulario',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, AutocompleteSelectComponent],
  templateUrl: './modal-formulario.component.html',
})
export class ModalFormularioComponent<T extends Record<string, any> = Record<string, any>> {
  readonly X = X;

  @Input() abierto = false;
  @Input() titulo = '';
  @Input() subtitulo = '';
  @Input() campos: CampoFormulario<T>[] = [];
  @Input() modelo: T = {} as T;
  @Input() columnas: 1 | 2 = 1;
  @Input() ancho: 'sm' | 'md' | 'lg' | 'xl' = 'md';
  @Input() guardando = false;
  @Input() valido: boolean | null = null;
  @Input() textoGuardar = 'Guardar';
  @Input() textoGuardando = 'Guardando...';
  @Input() textoCancelar = 'Cancelar';
  @Input() cerrarConBackdrop = true;

  @Output() cerrar = new EventEmitter<void>();
  @Output() guardar = new EventEmitter<T>();

  @ContentChildren(ModalCampoDirective)
  private camposCustom?: QueryList<ModalCampoDirective>;

  get claseAncho(): string {
    const mapa: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
      sm: 'max-w-md',
      md: 'max-w-2xl',
      lg: 'max-w-3xl',
      xl: 'max-w-5xl',
    };
    return mapa[this.ancho] ?? 'max-w-2xl';
  }

  get camposVisibles(): CampoFormulario<T>[] {
    return this.campos.filter((c) => !this.estaOculto(c));
  }

  get esValido(): boolean {
    if (this.valido !== null) return this.valido;
    return this.camposVisibles.every((campo) => {
      if (!campo.requerido) return true;
      const val = this.modelo?.[campo.clave];
      if (campo.tipo === 'number') {
        return val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val));
      }
      if (typeof val === 'string') {
        return val.trim().length > 0;
      }
      return val !== null && val !== undefined;
    });
  }

  estaOculto(campo: CampoFormulario<T>): boolean {
    if (typeof campo.oculto === 'function') return campo.oculto(this.modelo);
    return Boolean(campo.oculto);
  }

  estaDeshabilitado(campo: CampoFormulario<T>): boolean {
    if (typeof campo.deshabilitado === 'function') return campo.deshabilitado(this.modelo);
    return Boolean(campo.deshabilitado);
  }

  obtenerOpciones(campo: CampoFormulario<T>): OpcionCampoModal[] {
    if (!campo.opciones) return [];
    return typeof campo.opciones === 'function' ? campo.opciones(this.modelo) : campo.opciones;
  }

  obtenerOpcionVacia(campo: CampoFormulario<T>): string {
    if (!campo.opcionVacia) return '';
    return typeof campo.opcionVacia === 'function' ? campo.opcionVacia(this.modelo) : campo.opcionVacia;
  }

  obtenerAyuda(campo: CampoFormulario<T>): string {
    if (!campo.ayuda) return '';
    return typeof campo.ayuda === 'function' ? campo.ayuda(this.modelo) : campo.ayuda;
  }

  obtenerIcono(campo: CampoFormulario<T>): any {
    if (campo.icono) return campo.icono;
    const clave = (campo.clave || '').toLowerCase();
    const etiqueta = (campo.etiqueta || '').toLowerCase();
    const tipo = campo.tipo || 'text';

    if (tipo === 'email' || clave.includes('email') || clave.includes('correo')) return Mail;
    if (tipo === 'tel' || clave.includes('telefono') || clave.includes('celular')) return Phone;
    if (tipo === 'date' || clave.includes('fecha')) return Calendar;
    if (clave.includes('rif') || clave.includes('cedula')) return CreditCard;
    if (clave.includes('direccion')) return MapPin;
    if (clave.includes('parroquia') || clave.includes('municipio')) return Map;
    if (clave.includes('estado')) return Globe;
    if (etiqueta.includes('consejo') || clave.includes('consejo')) return Building2;
    if (clave.includes('usuario') || clave.includes('apellido')) return User;
    if (tipo === 'textarea' || clave.includes('descripcion')) return AlignLeft;
    if (tipo === 'number' || clave.includes('codigo')) return Hash;
    if (clave.includes('nombre')) return Tag;
    return FileText;
  }

  obtenerTemplate(clave: string): TemplateRef<any> | null {
    return this.camposCustom?.find((c) => c.clave === clave)?.templateRef ?? null;
  }

  readonly etiquetaOpcion = (op: OpcionCampoModal): string => op?.etiqueta ?? '';
  readonly valorOpcion = (op: OpcionCampoModal): any => op?.valor;

  onValorCampoChange(campo: CampoFormulario<T>, valor: any): void {
    (this.modelo as Record<string, any>)[campo.clave] = valor;
    campo.alCambiar?.(valor, this.modelo);
  }

  onBackdropClick(): void {
    if (this.cerrarConBackdrop && !this.guardando) {
      this.cerrar.emit();
    }
  }

  onSubmit(): void {
    if (this.guardando || !this.esValido) return;
    this.guardar.emit(this.modelo);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.abierto && !this.guardando) {
      this.cerrar.emit();
    }
  }
}
