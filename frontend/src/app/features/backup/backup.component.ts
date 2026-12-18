import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule, DatePipe } from '@angular/common';
import { LucideAngularModule, Database, HardDrive, Download, Trash2, RefreshCw, Upload, Wrench, CheckCircle2, XCircle, AlertTriangle, Save, Archive } from 'lucide-angular';
import { BackupService, BackupItem, BackupStats, BackupVerificacion } from '../../core/services/backup.service';
import { NotificationService } from '../../core/services/notification.service';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaCeldaDirective,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

type TabId = 'respaldo' | 'restaurar' | 'utilidades';

@Component({
  selector: 'app-backup',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DatePipe,
    LucideAngularModule,
    AutocompleteSelectComponent,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
  ],
  templateUrl: './backup.component.html'
})
export class BackupComponent implements OnInit {
  private svc = inject(BackupService);
  private notify = inject(NotificationService);

  readonly Database = Database;
  readonly HardDrive = HardDrive;
  readonly Download = Download;
  readonly Trash2 = Trash2;
  readonly RefreshCw = RefreshCw;
  readonly Upload = Upload;
  readonly Wrench = Wrench;
  readonly CheckCircle2 = CheckCircle2;
  readonly XCircle = XCircle;
  readonly AlertTriangle = AlertTriangle;
  readonly Save = Save;
  readonly Archive = Archive;

  tabActiva = signal<TabId>('respaldo');
  loading = signal(true);
  backups = signal<BackupItem[]>([]);
  stats = signal<BackupStats | null>(null);
  creando = signal(false);
  restaurando = signal(false);

  tipoRespaldo = 'completo';
  tablasRespaldo = '';

  tipoRespaldoOptions = [
    { value: 'completo', label: 'COMPLETO (DATOS + ESTRUCTURA)' },
    { value: 'estructura', label: 'SOLO ESTRUCTURA (ESQUEMA)' },
    { value: 'tablas', label: 'TABLAS ESPECÍFICAS' },
  ];

  get archivosOptions() {
    return this.backups().map((b) => ({ value: b.archivo, label: b.archivo }));
  }

  archivoRestaurar = '';
  archivoSubido = signal<File | null>(null);
  limpiarBd = false;
  recrearBd = false;
  tablasRestore = '';
  restoreResult = signal<{ exito: boolean; mensaje: string } | null>(null);

  archivoVerificar = '';
  verifResult = signal<BackupVerificacion | null>(null);

  tabs: { id: TabId; label: string; icon: any }[] = [
    { id: 'respaldo', label: 'Respaldo', icon: Database },
    { id: 'restaurar', label: 'Restauración', icon: Upload },
    { id: 'utilidades', label: 'Utilidades', icon: Wrench },
  ];

  readonly columnasBackup: ColumnaTabla<BackupItem>[] = [
    { clave: 'archivo', titulo: 'Archivo', alineacion: 'left' },
    { clave: 'formato', titulo: 'Formato', alineacion: 'left' },
    { clave: 'tamano', titulo: 'Tamaño', alineacion: 'left' },
    { clave: 'creado_en', titulo: 'Fecha', alineacion: 'left' },
    { clave: 'acciones', titulo: 'Acciones', alineacion: 'right' },
  ];

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.svc.stats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.notify.errorToast('Error', 'No se pudieron cargar las estadísticas.');
      },
    });
    this.svc.listar().subscribe({
      next: (res) => {
        this.backups.set(res.data);
        const nombres = new Set(res.data.map((b) => b.archivo));
        if (!this.archivoRestaurar || !nombres.has(this.archivoRestaurar)) {
          this.archivoRestaurar = res.data[0]?.archivo ?? '';
        }
        if (!this.archivoVerificar || !nombres.has(this.archivoVerificar)) {
          this.archivoVerificar = res.data[0]?.archivo ?? '';
        }
      },
      error: () => this.notify.errorToast('Error', 'No se pudieron cargar los respaldos.'),
    });
  }

  private parseTablas(texto: string): string[] {
    return texto.split(',').map((t) => t.trim()).filter(Boolean);
  }

  crearRespaldo(): void {
    const tablas = this.parseTablas(this.tablasRespaldo);
    if (this.tipoRespaldo === 'tablas' && tablas.length === 0) {
      this.notify.error('Error', 'Indica al menos una tabla para el respaldo por tablas.');
      return;
    }
    this.creando.set(true);
    this.notify.loading();
    this.svc.crear(this.tipoRespaldo, tablas).subscribe({
      next: () => {
        this.creando.set(false);
        this.notify.close();
        this.notify.success('Respaldo creado', 'El respaldo se generó correctamente.');
        this.refresh();
      },
      error: (e) => {
        this.creando.set(false);
        this.notify.close();
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo crear el respaldo.'));
      },
    });
  }

  descargar(item: BackupItem): void {
    this.svc.descargar(item.archivo).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = item.archivo;
        a.click();
        URL.revokeObjectURL(url);
        this.notify.success('Descargado', `${item.archivo} descargado correctamente.`);
      },
      error: () => this.notify.error('Error', 'No se pudo descargar el respaldo.'),
    });
  }

  verificar(item: BackupItem): void {
    this.svc.verificar(item.archivo).subscribe({
      next: (res) => {
        const v = res.data;
        if (v.valido) {
          this.notify.success('Respaldo válido', v.mensaje);
        } else {
          this.notify.error('Respaldo inválido', v.mensaje);
        }
      },
      error: () => this.notify.error('Error', 'No se pudo verificar el respaldo.'),
    });
  }

  verificarSeleccionado(): void {
    if (!this.archivoVerificar) return;
    this.svc.verificar(this.archivoVerificar).subscribe({
      next: (res) => this.verifResult.set(res.data),
      error: () => this.notify.error('Error', 'No se pudo verificar el respaldo.'),
    });
  }

  async eliminar(item: BackupItem): Promise<void> {
    const ok = await this.notify.confirm('¿Eliminar respaldo?', `Se eliminará definitivamente "${item.archivo}".`);
    if (!ok) return;
    this.svc.eliminar(item.archivo).subscribe({
      next: () => {
        this.notify.success('Eliminado', 'El respaldo fue eliminado.');
        this.refresh();
      },
      error: () => this.notify.error('Error', 'No se pudo eliminar el respaldo.'),
    });
  }

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.archivoSubido.set(input.files?.[0] ?? null);
  }

  private opcionesRestore(): { limpiar: boolean; recrear: boolean; tablas: string[]; confirmar: boolean } {
    return {
      limpiar: this.limpiarBd,
      recrear: this.recrearBd,
      tablas: this.parseTablas(this.tablasRestore),
      confirmar: true,
    };
  }

  async restaurarExistente(): Promise<void> {
    if (!this.archivoRestaurar) {
      this.notify.error('Error', 'Selecciona un respaldo para restaurar.');
      return;
    }
    const ok = await this.notify.confirm(
      '¿Restaurar base de datos?',
      `Se sobrescribirá la base de datos desde "${this.archivoRestaurar}". Esta acción no se puede deshacer.`
    );
    if (!ok) return;

    this.restaurando.set(true);
    this.notify.loading();
    this.svc.restaurar({ archivo: this.archivoRestaurar, ...this.opcionesRestore() }).subscribe({
      next: (res) => {
        this.restaurando.set(false);
        this.notify.close();
        this.restoreResult.set({ exito: res.data.exito, mensaje: res.data.salida || res.data.mensaje });
        this.notify.success('Restauración completada', res.data.mensaje);
      },
      error: (e) => {
        this.restaurando.set(false);
        this.notify.close();
        this.restoreResult.set({ exito: false, mensaje: apiErrorMessage(e, 'No se pudo restaurar.') });
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo restaurar.'));
      },
    });
  }

  async restaurarSubido(): Promise<void> {
    const file = this.archivoSubido();
    if (!file) {
      this.notify.error('Error', 'Adjunta un archivo de respaldo.');
      return;
    }
    const ok = await this.notify.confirm(
      '¿Restaurar base de datos?',
      `Se sobrescribirá la base de datos desde "${file.name}". Esta acción no se puede deshacer.`
    );
    if (!ok) return;

    this.restaurando.set(true);
    this.notify.loading();
    this.svc.restaurarUpload(file, this.opcionesRestore()).subscribe({
      next: (res) => {
        this.restaurando.set(false);
        this.notify.close();
        this.restoreResult.set({ exito: res.data.exito, mensaje: res.data.salida || res.data.mensaje });
        this.notify.success('Restauración completada', res.data.mensaje);
      },
      error: (e) => {
        this.restaurando.set(false);
        this.notify.close();
        this.restoreResult.set({ exito: false, mensaje: apiErrorMessage(e, 'No se pudo restaurar.') });
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo restaurar.'));
      },
    });
  }
}
