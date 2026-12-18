import { Injectable, inject } from '@angular/core';
import Swal from 'sweetalert2';
import { ConfirmService } from '../../shared/services/confirm.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly confirmService = inject(ConfirmService);

  success(title: string, message?: string) {
    Swal.fire({
      icon: 'success',
      iconColor: '#0D9488',
      title,
      text: message,
      timer: 2500,
      showConfirmButton: false,
      toast: true,
      position: 'top-end',
    });
  }

  error(title: string, message?: string) {
    Swal.fire({
      icon: 'error',
      iconColor: '#1B365D',
      title,
      text: message,
      confirmButtonColor: '#1B365D',
    });
  }

  errorToast(title: string, message?: string) {
    Swal.fire({
      icon: 'error',
      iconColor: '#D82777',
      title,
      text: message,
      timer: 4000,
      showConfirmButton: false,
      toast: true,
      position: 'top-end',
    });
  }

  warning(title: string, message?: string) {
    Swal.fire({
      icon: 'warning',
      iconColor: '#D97706',
      title,
      text: message,
      timer: 3000,
      showConfirmButton: false,
      toast: true,
      position: 'top-end',
    });
  }

  /**
   * Pide confirmación antes de una acción destructiva.
   * Usa el modal propio de la app (ConfirmService) con la paleta institucional.
   */
  confirm(title: string, text: string): Promise<boolean> {
    const limpio = title.replace(/^¿/, '').replace(/\?$/, '').trim();
    const primera = limpio.split(/\s+/)[0] || 'Confirmar';
    const accion = primera.charAt(0).toUpperCase() + primera.slice(1).toLowerCase();
    return this.confirmService.ask({
      tone: 'danger',
      titulo: limpio,
      mensaje: text,
      resaltado: text.match(/"([^"]+)"/)?.[1],
      confirmarTexto: accion,
    });
  }

  loading() {
    return Swal.fire({ title: 'Guardando...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  }

  close() {
    Swal.close();
  }
}
