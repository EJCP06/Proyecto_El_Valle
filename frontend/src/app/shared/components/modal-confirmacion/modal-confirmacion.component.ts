import { Component, HostListener, inject } from '@angular/core';
import { LucideAngularModule, X, AlertTriangle, CheckCircle2, Info } from 'lucide-angular';
import { ConfirmService } from '../../services/confirm.service';

/**
 * Modal global de confirmación. Se monta una sola vez en la raíz (app.html)
 * y se controla con `ConfirmService.ask(...)`.
 */
@Component({
  selector: 'app-modal-confirmacion',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './modal-confirmacion.component.html',
})
export class ModalConfirmacionComponent {
  readonly confirm = inject(ConfirmService);

  readonly X = X;
  readonly AlertTriangle = AlertTriangle;
  readonly CheckCircle2 = CheckCircle2;
  readonly Info = Info;

  splitMessage(mensaje: string, resaltado?: string): { antes: string; resaltado: string; despues: string } | null {
    if (!resaltado) return null;
    const index = mensaje.indexOf(resaltado);
    if (index < 0) return null;
    return {
      antes: mensaje.slice(0, index),
      resaltado,
      despues: mensaje.slice(index + resaltado.length),
    };
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.state()) this.confirm.cancelar();
  }
}
