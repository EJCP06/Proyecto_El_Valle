import { Injectable, signal } from '@angular/core';

/**
 * Servicio global de carga para operaciones de escritura (guardar, editar,
 * desactivar, eliminar, restaurar). Usa un contador de peticiones activas para
 * soportar múltiples peticiones concurrentes sin cerrar antes de tiempo.
 */
@Injectable({ providedIn: 'root' })
export class LoadingService {
  private pending = 0;

  private readonly _visible = signal(false);
  private readonly _mensaje = signal('Cargando...');

  readonly visible = this._visible.asReadonly();
  readonly mensaje = this._mensaje.asReadonly();

  show(mensaje = 'Cargando...'): void {
    this.pending += 1;
    this._mensaje.set(mensaje);
    this._visible.set(true);
  }

  hide(): void {
    this.pending = Math.max(0, this.pending - 1);
    if (this.pending === 0) {
      this._visible.set(false);
    }
  }
}
