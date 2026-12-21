import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  forwardRef,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideAngularModule, ChevronDown, XCircle, CheckCircle2 } from 'lucide-angular';

export interface SelectOption {
  value: any;
  label: string;
  group?: string;
}

/**
 * Selector único del proyecto (reemplaza al antiguo `custom-select` y al `<select>` nativo).
 * Filtra por texto, permite limpiar la selección con ×, navega con flechas y se cierra al hacer clic fuera.
 *
 * Dos formas de uso:
 * - Con `[(ngModel)]` y `[options]` (`{ value, label }[]`), como un `<select>`.
 * - Con `[items]`, `[(value)]`, `[optionLabel]` y `[optionValue]`.
 */
@Component({
  selector: 'app-autocomplete-select',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AutocompleteSelectComponent), multi: true },
  ],
  templateUrl: './autocomplete-select.component.html',
})
export class AutocompleteSelectComponent implements ControlValueAccessor {
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  @ViewChild('input') private inputRef?: ElementRef<HTMLInputElement>;

  readonly ChevronDown = ChevronDown;
  readonly XCircle = XCircle;
  readonly CheckCircle2 = CheckCircle2;

  @Input() items: any[] = [];
  @Input() options: SelectOption[] | null = null;
  @Input() value: any = null;
  @Input() placeholder = 'Seleccione...';
  @Input() buscarPlaceholder = 'Escribe para buscar...';
  @Input() ariaLabel = '';
  @Input() disabled = false;
  @Input() allowClear = true;
  @Input() clearValue: any = '';
  @Input() maxHeightClass = 'max-h-64';
  @Input() forceDown = false;
  @Input() inlineDropdown = false;
  @Input() optionLabel: (item: any) => string = (item) => item?.nombre ?? item?.etiqueta ?? '';
  @Input() optionValue: (item: any) => any = (item) =>
    item && 'id' in item ? item.id : item?.valor;

  @Output() valueChange = new EventEmitter<any>();

  open = false;
  search = '';
  highlight = -1;
  dropdownTop = 0;
  dropdownLeft = 0;
  dropdownWidth = 0;
  openUpward = false;

  private onChange: (v: any) => void = () => {};
  private onTouched: () => void = () => {};

  private static readonly MAX_RESULTADOS = 50;

  /** Lista efectiva: `options` ({ value, label }) o `items` con `optionLabel`/`optionValue`. */
  get lista(): any[] {
    return this.options ?? this.items;
  }

  etiqueta(item: any): string {
    return this.options ? item?.label ?? '' : this.optionLabel(item);
  }

  mostrarGrupo(index: number): string | null {
    const lista = this.filtered;
    const actual = lista[index]?.group;
    if (!actual) return null;
    if (index === 0) return actual;
    const anterior = lista[index - 1]?.group;
    return actual !== anterior ? actual : null;
  }

  valorItem(item: any): any {
    return this.options ? item?.value : this.optionValue(item);
  }

  get hasSelection(): boolean {
    if (this.value === null || this.value === undefined || this.value === '') {
      return false;
    }
    if (this.value === this.clearValue) {
      return false;
    }
    return true;
  }

  get displayValue(): string {
    if (this.open) return this.search;
    const seleccionado = this.lista.find((item) => this.equals(this.valorItem(item), this.value));
    return seleccionado ? this.etiqueta(seleccionado) : '';
  }

  get totalCoincidencias(): number {
    return this.filtrar().length;
  }

  get filtered(): any[] {
    return this.filtrar().slice(0, AutocompleteSelectComponent.MAX_RESULTADOS);
  }

  private equals(a: any, b: any): boolean {
    if (a === b) return true;
    if (a !== null && a !== '' && b !== null && b !== '' && !isNaN(Number(a)) && !isNaN(Number(b))) {
      return Number(a) === Number(b);
    }
    return false;
  }

  isSelected(item: any): boolean {
    return this.equals(this.valorItem(item), this.value);
  }

  trackItem(index: number, item: any): any {
    const v = this.valorItem(item);
    return v !== undefined && v !== null ? v : index;
  }

  private filtrar(): any[] {
    const termino = this.normalizar(this.search);
    if (!termino) return this.lista;
    return this.lista.filter((item) =>
      this.normalizar(this.etiqueta(item)).includes(termino),
    );
  }

  private normalizar(texto: string): string {
    return (texto ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  private close(): void {
    if (!this.open) return;
    this.open = false;
    this.search = '';
    this.highlight = -1;
  }

  private actualizarPosicion(): void {
    const el = this.inputRef?.nativeElement;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    this.openUpward = this.forceDown ? false : (spaceBelow < 220 && spaceAbove > spaceBelow);

    // Si algún ancestro tiene transform/filter/backdrop-filter, position:fixed se ancla a él.
    let offsetX = 0;
    let offsetY = 0;
    let parent = el.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const cs = window.getComputedStyle(parent);
      const bf = (cs as any).backdropFilter || (cs as any).webkitBackdropFilter || 'none';
      if (
        (cs.transform && cs.transform !== 'none') ||
        (cs.perspective && cs.perspective !== 'none') ||
        (cs.filter && cs.filter !== 'none') ||
        (bf && bf !== 'none')
      ) {
        const pRect = parent.getBoundingClientRect();
        offsetX = pRect.left;
        offsetY = pRect.top;
        break;
      }
      parent = parent.parentElement;
    }

    this.dropdownTop = (this.openUpward ? rect.top - 6 : rect.bottom + 6) - offsetY;
    this.dropdownLeft = rect.left - offsetX;
    this.dropdownWidth = rect.width;
  }

  onFocus(): void {
    if (this.disabled) return;
    this.open = true;
    this.search = '';
    this.highlight = -1;
    this.actualizarPosicion();
  }

  onInput(event: Event): void {
    if (this.disabled) return;
    this.search = (event.target as HTMLInputElement | null)?.value ?? '';
    this.open = true;
    this.highlight = -1;
    this.actualizarPosicion();
  }

  toggle(): void {
    if (this.disabled) return;
    if (this.open) {
      this.close();
      return;
    }
    this.open = true;
    this.search = '';
    this.highlight = -1;
    this.actualizarPosicion();
    setTimeout(() => this.inputRef?.nativeElement.focus());
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      this.close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.open) {
        this.open = true;
        this.actualizarPosicion();
      }
      this.highlight = Math.min(this.highlight + 1, this.filtered.length - 1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.highlight = Math.max(this.highlight - 1, 0);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = this.filtered[this.highlight >= 0 ? this.highlight : 0];
      if (item) this.select(item);
    }
  }

  select(item: any): void {
    const nextValue = this.valorItem(item);
    this.value = nextValue;
    this.onChange(nextValue);
    this.onTouched();
    this.valueChange.emit(nextValue);
    this.close();
  }

  clear(): void {
    this.value = this.clearValue;
    this.onChange(this.clearValue);
    this.onTouched();
    this.valueChange.emit(this.clearValue);
    this.close();
  }

  writeValue(v: any): void {
    this.value = v;
  }

  registerOnChange(fn: (v: any) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.open) this.actualizarPosicion();
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (this.open) this.actualizarPosicion();
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: Event): void {
    this.cerrarSiFuera(event);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    this.cerrarSiFuera(event);
  }

  @HostListener('document:focusin', ['$event'])
  onDocumentFocusIn(event: Event): void {
    this.cerrarSiFuera(event);
  }

  private cerrarSiFuera(event: Event): void {
    if (!this.open) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.close();
    }
  }
}
