import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { FormulariosService } from '../../core/services/formularios.service';
import { MiembrosService } from '../../core/services/miembros.service';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { DatePickerComponent } from '../../shared/components/date-picker/date-picker.component';
import { TimePickerComponent } from '../../shared/components/time-picker/time-picker.component';
import { NotificationService } from '../../core/services/notification.service';
import { Formulario, Miembro } from '../../core/models/usuario.model';

@Component({
  selector: 'app-formulario-responder',
  standalone: true,
  imports: [FormsModule, AutocompleteSelectComponent, DatePickerComponent, TimePickerComponent],
  templateUrl: './formulario-responder.component.html',
  styleUrl: './formulario-responder.component.css',
})
export class FormularioResponderComponent implements OnInit {
  private svc = inject(FormulariosService);
  private miembSvc = inject(MiembrosService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private notify = inject(NotificationService);

  formulario = signal<Formulario | null>(null);
  respuestas: Record<string, any> = {};
  saving = signal(false);
  submitted = signal(false);
  error = signal('');
  asignacionId = 0;

  miembros = signal<Miembro[]>([]);
  loadingMiembros = signal(false);
  selectedMiembroId = signal<number | null>(null);

  ngOnInit() {
    const id = +this.route.snapshot.paramMap.get('id')!;
    this.svc.getAsignacionById(id).subscribe({
      next: (r) => {
        const asig: any = r.data;
        this.formulario.set(asig.formulario);
        this.asignacionId = asig.id!;
        const qMiembro = this.route.snapshot.queryParamMap.get('miembro');
        if (qMiembro) {
          this.selectedMiembroId.set(+qMiembro);
        } else if (asig.miembroId) {
          this.selectedMiembroId.set(asig.miembroId);
        } else if (asig.familiaId) {
          this.loadingMiembros.set(true);
          this.miembSvc.getByFamilia(asig.familiaId).subscribe({
            next: (mr) => {
              this.miembros.set(mr.data ?? []);
              this.loadingMiembros.set(false);
            },
            error: () => this.loadingMiembros.set(false),
          });
        }
      },
      error: (e) => {
        this.error.set(apiErrorMessage(e, 'No se pudo cargar el formulario.'));
      },
    });
  }

  selectMiembro(m: Miembro) {
    this.selectedMiembroId.set(m.id!);
  }

  campoOpciones(campo: any): { value: any; label: string }[] {
    return (campo.opciones ?? []).map((op: string) => ({ value: op, label: op }));
  }

  isCheckboxSelected(campoId: string, opcion: string): boolean {
    const val = this.respuestas[campoId];
    return Array.isArray(val) && val.includes(opcion);
  }

  toggleCheckbox(campoId: string, opcion: string, checked: boolean): void {
    const actual: string[] = Array.isArray(this.respuestas[campoId]) ? [...this.respuestas[campoId]] : [];
    if (checked) {
      if (!actual.includes(opcion)) actual.push(opcion);
    } else {
      const idx = actual.indexOf(opcion);
      if (idx >= 0) actual.splice(idx, 1);
    }
    this.respuestas[campoId] = actual;
  }

  readonly horas12Options = Array.from({ length: 12 }, (_, i) => {
    const h = String(i + 1).padStart(2, '0');
    return { value: h, label: h };
  });
  readonly minutosOptions = Array.from({ length: 60 }, (_, i) => {
    const m = String(i).padStart(2, '0');
    return { value: m, label: m };
  });
  readonly periodoOptions: { value: 'AM' | 'PM'; label: string }[] = [
    { value: 'AM', label: 'AM' },
    { value: 'PM', label: 'PM' },
  ];

  getHora12Parte(campoId: string, parte: 'hora' | 'minuto' | 'periodo'): string {
    const raw = String(this.respuestas[campoId] ?? '').trim();
    const match = raw.match(/^(\d{2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return parte === 'periodo' ? 'AM' : '';
    if (parte === 'hora') return match[1];
    if (parte === 'minuto') return match[2];
    return match[3].toUpperCase();
  }

  setHora12Parte(campoId: string, parte: 'hora' | 'minuto' | 'periodo', valor: string): void {
    const hora = parte === 'hora' ? valor : (this.getHora12Parte(campoId, 'hora') || '12');
    const minuto = parte === 'minuto' ? valor : (this.getHora12Parte(campoId, 'minuto') || '00');
    const periodo = parte === 'periodo' ? valor : (this.getHora12Parte(campoId, 'periodo') || 'AM');
    if (!hora && !minuto) {
      this.respuestas[campoId] = '';
      return;
    }
    this.respuestas[campoId] = `${hora || '12'}:${minuto || '00'} ${periodo || 'AM'}`;
  }

  submit() {
    this.error.set('');
    this.saving.set(true);
    this.svc.responder(this.asignacionId, this.respuestas, this.selectedMiembroId() ?? undefined).subscribe({
      next: () => {
        this.submitted.set(true);
        this.saving.set(false);
        this.notify.success('Respuestas enviadas', 'Las respuestas se han registrado correctamente.');
      },
      error: (e) => {
        this.error.set(apiErrorMessage(e, 'Error.'));
        this.saving.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'Error al enviar respuestas.'));
      },
    });
  }

  goBack() {
    this.router.navigate(['/app/familias']);
  }
}
