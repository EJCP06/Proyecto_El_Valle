import {
  Component,
  ElementRef,
  Input,
  ViewChild,
  forwardRef,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import {
  LucideAngularModule,
  Clock,
  ChevronUp,
  ChevronDown,
  XCircle,
} from 'lucide-angular';

@Component({
  selector: 'app-time-picker',
  standalone: true,
  imports: [LucideAngularModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TimePickerComponent),
      multi: true,
    },
  ],
  templateUrl: './time-picker.component.html',
})
export class TimePickerComponent implements ControlValueAccessor {
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  @ViewChild('triggerBox') triggerRef?: ElementRef<HTMLElement>;

  readonly Clock = Clock;
  readonly ChevronUp = ChevronUp;
  readonly ChevronDown = ChevronDown;
  readonly XCircle = XCircle;

  @Input() placeholder = 'hh:mm a. m.';
  @Input() ariaLabel = 'Seleccionar hora';
  @Input() disabled = false;

  value = '';
  inputText = '';
  open = false;

  selectedHour = 12; // 1..12
  selectedMinute = 0; // 0..59
  selectedPeriod: 'a. m.' | 'p. m.' = 'a. m.';

  popupTop = 0;
  popupLeft = 0;
  openUpward = false;

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};

  get visibleHours(): number[] {
    const res: number[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      let h = ((this.selectedHour - 1 + offset) % 12 + 12) % 12 + 1;
      res.push(h);
    }
    return res;
  }

  get visibleMinutes(): number[] {
    const res: number[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const m = ((this.selectedMinute + offset) % 60 + 60) % 60;
      res.push(m);
    }
    return res;
  }

  pad2(n: number): string {
    return String(n).padStart(2, '0');
  }

  private formatValue(h: number, m: number, p: 'a. m.' | 'p. m.'): string {
    return `${this.pad2(h)}:${this.pad2(m)} ${p}`;
  }

  private actualizarPosicion(): void {
    const el = this.triggerRef?.nativeElement || this.hostRef.nativeElement;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    this.openUpward = spaceBelow < 290 && spaceAbove > spaceBelow;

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

    this.popupTop = (this.openUpward ? rect.top - 6 : rect.bottom + 6) - offsetY;
    this.popupLeft = Math.max(8, rect.left - offsetX);
  }

  toggle(): void {
    if (this.disabled) return;
    if (!this.open) {
      if (!this.value) {
        const now = new Date();
        const h24 = now.getHours();
        this.selectedPeriod = h24 >= 12 ? 'p. m.' : 'a. m.';
        this.selectedHour = h24 % 12 === 0 ? 12 : h24 % 12;
        this.selectedMinute = now.getMinutes();
      }
      this.actualizarPosicion();
    }
    this.open = !this.open;
  }

  close(): void {
    this.open = false;
  }

  private emitSelection(): void {
    const formatted = this.formatValue(this.selectedHour, this.selectedMinute, this.selectedPeriod);
    this.value = formatted;
    this.inputText = formatted;
    this.onChange(formatted);
    this.onTouched();
  }

  selectHour(h: number): void {
    this.selectedHour = h;
    this.emitSelection();
  }

  stepHour(delta: number): void {
    this.selectedHour = ((this.selectedHour - 1 + delta) % 12 + 12) % 12 + 1;
    this.emitSelection();
  }

  selectMinute(m: number): void {
    this.selectedMinute = m;
    this.emitSelection();
  }

  stepMinute(delta: number): void {
    this.selectedMinute = ((this.selectedMinute + delta) % 60 + 60) % 60;
    this.emitSelection();
  }

  selectPeriod(p: 'a. m.' | 'p. m.'): void {
    this.selectedPeriod = p;
    this.emitSelection();
  }

  onHourWheel(event: WheelEvent): void {
    event.preventDefault();
    this.stepHour(event.deltaY > 0 ? 1 : -1);
  }

  onMinuteWheel(event: WheelEvent): void {
    event.preventDefault();
    this.stepMinute(event.deltaY > 0 ? 1 : -1);
  }

  onInputText(event: Event): void {
    if (this.disabled) return;
    const input = event.target as HTMLInputElement;
    const raw = input.value || '';
    this.inputText = raw;

    if (!raw.trim()) {
      this.value = '';
      this.onChange('');
      return;
    }

    const parsed = this.parseText(raw);
    if (parsed) {
      this.selectedHour = parsed.hour;
      this.selectedMinute = parsed.minute;
      this.selectedPeriod = parsed.period;
      this.value = this.formatValue(parsed.hour, parsed.minute, parsed.period);
      this.onChange(this.value);
    }
  }

  onInputBlur(): void {
    this.onTouched();
    if (!this.inputText.trim()) {
      this.value = '';
      this.inputText = '';
      this.onChange('');
      return;
    }
    const parsed = this.parseText(this.inputText);
    if (parsed) {
      this.selectedHour = parsed.hour;
      this.selectedMinute = parsed.minute;
      this.selectedPeriod = parsed.period;
      const formatted = this.formatValue(parsed.hour, parsed.minute, parsed.period);
      this.value = formatted;
      this.inputText = formatted;
      this.onChange(formatted);
    } else {
      this.inputText = this.value;
    }
  }

  private parseText(raw: string): { hour: number; minute: number; period: 'a. m.' | 'p. m.' } | null {
    const s = raw.trim().toLowerCase();
    const hasPm = /\bp\.?\s*m\.?\b|pm|p$/i.test(s);
    const hasAm = /\ba\.?\s*m\.?\b|am|a$/i.test(s);
    const match = s.match(/(\d{1,2})\s*:?\s*(\d{2})/);
    if (!match) return null;

    let h = Number(match[1]);
    const m = Number(match[2]);
    if (m < 0 || m > 59) return null;

    let period: 'a. m.' | 'p. m.' = this.selectedPeriod;
    if (hasPm) {
      period = 'p. m.';
    } else if (hasAm) {
      period = 'a. m.';
    } else if (h >= 13 && h <= 23) {
      period = 'p. m.';
      h = h - 12;
    } else if (h === 0) {
      period = 'a. m.';
      h = 12;
    }

    if (h < 1 || h > 12) return null;
    return { hour: h, minute: m, period };
  }

  clear(event?: Event): void {
    event?.stopPropagation();
    this.value = '';
    this.inputText = '';
    this.onChange('');
    this.onTouched();
    this.open = false;
  }

  writeValue(val: string | null | undefined): void {
    const raw = (val ?? '').trim();
    if (!raw) {
      this.value = '';
      this.inputText = '';
      return;
    }
    const parsed = this.parseText(raw);
    if (parsed) {
      this.selectedHour = parsed.hour;
      this.selectedMinute = parsed.minute;
      this.selectedPeriod = parsed.period;
      const formatted = this.formatValue(parsed.hour, parsed.minute, parsed.period);
      this.value = formatted;
      this.inputText = formatted;
    } else {
      this.value = raw;
      this.inputText = raw;
    }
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
