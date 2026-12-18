import { Injectable, signal } from '@angular/core';

export type ConfirmTone = 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
  tone?: ConfirmTone;
  icono?: string;
  titulo: string;
  mensaje?: string;
  codigo?: string;
  resaltado?: string;
  nota?: string;
  confirmarTexto?: string;
  cancelarTexto?: string;
  soloAceptar?: boolean;
}

export interface ConfirmState {
  tone: ConfirmTone;
  icono?: string;
  titulo: string;
  mensaje: string;
  codigo?: string;
  resaltado?: string;
  nota?: string;
  confirmarTexto: string;
  cancelarTexto: string;
  soloAceptar: boolean;
  resolver: (valor: boolean) => void;
}

/**
 * Servicio global para pedir confirmación al usuario.
 * Uso: `if (!(await confirm.ask({ titulo: '...', mensaje: '...' }))) return;`
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly state = signal<ConfirmState | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    this.state()?.resolver(false);
    return new Promise<boolean>((resolver) => {
      this.state.set({
        tone: options.tone ?? 'warning',
        icono: options.icono,
        titulo: options.titulo,
        mensaje: options.mensaje ?? '',
        codigo: options.codigo,
        resaltado: options.resaltado,
        nota: options.nota,
        confirmarTexto: options.confirmarTexto ?? 'Confirmar',
        cancelarTexto: options.cancelarTexto ?? 'Cancelar',
        soloAceptar: options.soloAceptar ?? false,
        resolver,
      });
    });
  }

  alert(options: Omit<ConfirmOptions, 'soloAceptar'>): Promise<boolean> {
    return this.ask({
      ...options,
      soloAceptar: true,
      confirmarTexto: options.confirmarTexto ?? 'Aceptar',
    });
  }

  aceptar(): void {
    const actual = this.state();
    this.state.set(null);
    actual?.resolver(true);
  }

  cancelar(): void {
    const actual = this.state();
    this.state.set(null);
    actual?.resolver(false);
  }
}
