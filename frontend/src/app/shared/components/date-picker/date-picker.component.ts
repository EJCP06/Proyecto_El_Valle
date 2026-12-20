import {
  Component,
  ElementRef,
  HostListener,
  Input,
  forwardRef,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import {
  LucideAngularModule,
  Calendar,
  ChevronLeft,
  ChevronRight,
  XCircle,
} from 'lucide-angular';

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MESES_CORTOS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const DIAS_SEMANA = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

interface CeldaDia {
  dia: number;
  iso: string;
  esMesActual: boolean;
  esHoy: boolean;
}

@Component({
  selector: 'app-date-picker',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DatePickerComponent),
      multi: true,
    },
  ],
  templateUrl: './date-picker.component.html',
})
export class DatePickerComponent implements ControlValueAccessor {
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  readonly Calendar = Calendar;
  readonly ChevronLeft = ChevronLeft;
  readonly ChevronRight = ChevronRight;
  readonly XCircle = XCircle;
  readonly diasSemana = DIAS_SEMANA;
  readonly mesesCortos = MESES_CORTOS;
  readonly todayYear = new Date().getFullYear();
  readonly todayMonth = new Date().getMonth();

  @Input() placeholder = 'Fecha';
  @Input() ariaLabel = 'Seleccionar fecha';
  @Input() disabled = false;
  @Input() alignRight = false;
  @Input() fullWidth = false;

  value = '';
  inputText = '';
  open = false;
  viewMode: 'days' | 'months' | 'years' = 'days';
  viewYear = new Date().getFullYear();
  viewMonth = new Date().getMonth();
  yearPageStart = new Date().getFullYear() - 5;

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};

  get mesNombre(): string {
    return MESES[this.viewMonth];
  }

  get aniosLista(): number[] {
    return Array.from({ length: 12 }, (_, i) => this.yearPageStart + i);
  }

  get displayText(): string {
    if (!this.value) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.value);
    if (!m) return this.value;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  get celdas(): CeldaDia[] {
    const todayIso = this.toIso(new Date());
    const first = new Date(this.viewYear, this.viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // lunes = 0
    const daysInMonth = new Date(this.viewYear, this.viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(this.viewYear, this.viewMonth, 0).getDate();

    const list: CeldaDia[] = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(this.viewYear, this.viewMonth - 1, prevMonthDays - i);
      const iso = this.toIso(d);
      list.push({ dia: d.getDate(), iso, esMesActual: false, esHoy: iso === todayIso });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(this.viewYear, this.viewMonth, day);
      const iso = this.toIso(d);
      list.push({ dia: day, iso, esMesActual: true, esHoy: iso === todayIso });
    }

    const remaining = (7 - (list.length % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(this.viewYear, this.viewMonth + 1, day);
      const iso = this.toIso(d);
      list.push({ dia: day, iso, esMesActual: false, esHoy: iso === todayIso });
    }

    return list;
  }

  private toIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  toggle() {
    if (this.disabled) return;
    if (!this.open) {
      if (this.value) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.value);
        if (m) {
          this.viewYear = Number(m[1]);
          this.viewMonth = Number(m[2]) - 1;
        }
      }
      this.viewMode = 'days';
      this.yearPageStart = this.viewYear - 5;
    }
    this.open = !this.open;
  }

  toggleMonths() {
    this.viewMode = this.viewMode === 'months' ? 'days' : 'months';
  }

  toggleYears() {
    if (this.viewMode === 'years') {
      this.viewMode = 'days';
    } else {
      this.yearPageStart = this.viewYear - 5;
      this.viewMode = 'years';
    }
  }

  selectMonth(monthIndex: number) {
    this.viewMonth = monthIndex;
    this.viewMode = 'days';
  }

  selectYear(year: number) {
    this.viewYear = year;
    this.viewMode = 'days';
  }

  prevNav() {
    if (this.viewMode === 'years') {
      this.yearPageStart -= 12;
      return;
    }
    if (this.viewMode === 'months') {
      this.viewYear -= 1;
      return;
    }
    if (this.viewMonth === 0) {
      this.viewMonth = 11;
      this.viewYear -= 1;
    } else {
      this.viewMonth -= 1;
    }
  }

  nextNav() {
    if (this.viewMode === 'years') {
      this.yearPageStart += 12;
      return;
    }
    if (this.viewMode === 'months') {
      this.viewYear += 1;
      return;
    }
    if (this.viewMonth === 11) {
      this.viewMonth = 0;
      this.viewYear += 1;
    } else {
      this.viewMonth += 1;
    }
  }

  onInputText(event: Event) {
    if (this.disabled) return;
    const input = event.target as HTMLInputElement;
    const digits = (input.value || '').replace(/\D/g, '').slice(0, 8);

    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }

    this.inputText = formatted;
    if (input.value !== formatted) {
      input.value = formatted;
    }

    if (digits.length === 0) {
      if (this.value !== '') {
        this.value = '';
        this.onChange('');
      }
      return;
    }

    if (digits.length === 8) {
      const day = Number(digits.slice(0, 2));
      const month = Number(digits.slice(2, 4));
      const year = Number(digits.slice(4, 8));
      const d = new Date(year, month - 1, day);
      const valida =
        year >= 1900 &&
        year <= 2100 &&
        month >= 1 &&
        month <= 12 &&
        d.getFullYear() === year &&
        d.getMonth() === month - 1 &&
        d.getDate() === day;
      if (valida) {
        const iso = this.toIso(d);
        this.value = iso;
        this.viewYear = year;
        this.viewMonth = month - 1;
        this.onChange(iso);
      }
    }
  }

  onInputBlur() {
    this.onTouched();
    this.inputText = this.displayText;
  }

  selectDate(iso: string) {
    this.value = iso;
    this.inputText = this.displayText;
    this.onChange(iso);
    this.onTouched();
    this.viewMode = 'days';
    this.open = false;
  }

  selectToday() {
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth();
    this.selectDate(this.toIso(now));
  }

  clear(event?: Event) {
    event?.stopPropagation();
    this.value = '';
    this.inputText = '';
    this.onChange('');
    this.onTouched();
    this.viewMode = 'days';
    this.open = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.open && !this.hostRef.nativeElement.contains(event.target as Node)) {
      this.viewMode = 'days';
      this.open = false;
    }
  }

  writeValue(val: string | null | undefined): void {
    const raw = (val ?? '').trim();
    // Si viene ISO con hora (ej. 1995-08-15T00:00:00.000Z), quedarse con YYYY-MM-DD
    this.value = raw.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    this.inputText = this.displayText;
  }

  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }
}
