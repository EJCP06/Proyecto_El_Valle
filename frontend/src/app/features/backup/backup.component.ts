import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, ElementRef, HostListener, OnDestroy, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule, DatePipe } from '@angular/common';
import {
  LucideAngularModule,
  Database,
  HardDrive,
  Download,
  Trash2,
  RefreshCw,
  Upload,
  Wrench,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Archive,
  Search,
  ArrowUpDown,
  RotateCcw,
  Clock,
  Info,
  ChevronDown,
  X,
  Check,
} from 'lucide-angular';
import { BackupService, BackupItem, BackupStats, BackupVerificacion } from '../../core/services/backup.service';
import { NotificationService } from '../../core/services/notification.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaCeldaDirective,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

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
  templateUrl: './backup.component.html',
})
export class BackupComponent implements OnInit, OnDestroy {
  private svc = inject(BackupService);
  private notify = inject(NotificationService);
  private notificacionesSvc = inject(NotificacionesService);
  private confirm = inject(ConfirmService);
  private elRef = inject(ElementRef<HTMLElement>);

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
  readonly Archive = Archive;
  readonly Search = Search;
  readonly ArrowUpDown = ArrowUpDown;
  readonly RotateCcw = RotateCcw;
  readonly Clock = Clock;
  readonly Info = Info;
  readonly ChevronDown = ChevronDown;
  readonly X = X;
  readonly Check = Check;

  loading = signal(true);
  backups = signal<BackupItem[]>([]);
  stats = signal<BackupStats | null>(null);
  creando = signal(false);
  restaurando = signal(false);
  verificando = signal(false);

  // Filtros de la tabla de respaldos guardados
  busquedaArchivo = signal('');
  filtroFormato = signal('');
  ordenDesc = signal(true);
  page = 1;
  readonly pageSize = 4;

  readonly formatoOptions = [
    { value: '', label: 'Todos los formatos' },
    { value: 'sql', label: 'SQL (.sql)' },
    { value: 'custom', label: 'DUMP (.dump)' },
  ];

  readonly backupsFiltrados = computed(() => {
    const q = this.busquedaArchivo().trim().toLowerCase();
    const fmt = this.filtroFormato().toLowerCase();
    const desc = this.ordenDesc();
    return this.backups()
      .filter((b) => {
        if (q && !b.archivo.toLowerCase().includes(q)) return false;
        if (fmt && String(b.formato || '').toLowerCase() !== fmt) return false;
        return true;
      })
      .sort((a, b) => {
        const ta = new Date(a.creado_en).getTime() || 0;
        const tb = new Date(b.creado_en).getTime() || 0;
        return desc ? tb - ta : ta - tb;
      });
  });

  // Crear respaldo
  tipoRespaldo = '';
  formatoRespaldo = '';
  tablasDisponibles = signal<string[]>([]);
  tablasSeleccionadas = signal<string[]>([]);
  tablasDropdownAbierto = signal(false);
  busquedaTabla = signal('');

  readonly tablasFiltradas = computed(() => {
    const q = this.busquedaTabla().trim().toLowerCase();
    return this.tablasDisponibles().filter((t) => !q || t.toLowerCase().includes(q));
  });

  readonly tipoRespaldoOptions = [
    { value: 'completo', label: 'COMPLETO (DATOS + ESTRUCTURA)' },
    { value: 'datos', label: 'SOLO DATOS' },
    { value: 'estructura', label: 'SOLO ESTRUCTURA (ESQUEMA)' },
    { value: 'tablas', label: 'TABLAS ESPECÍFICAS' },
  ];

  readonly formatoRespaldoOptions = [
    { value: 'dump', label: 'DUMP (.dump — Recomendado)' },
    { value: 'sql', label: 'SQL (.sql — Texto plano)' },
  ];

  // Restauración
  modoRestauracion = signal<'existente' | 'subir'>('existente');
  archivoRestaurar = '';
  archivoSubido = signal<File | null>(null);
  limpiarBd = false;
  recrearBd = false;
  restoreResult = signal<{ exito: boolean; mensaje: string } | null>(null);

  // Utilidades / Verificación
  archivoVerificar = '';
  verifResult = signal<BackupVerificacion | null>(null);
  private verifTimer: ReturnType<typeof setTimeout> | null = null;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;

  get archivosOptions() {
    return this.backups().map((b) => ({ value: b.archivo, label: b.archivo }));
  }

  readonly columnasBackup: ColumnaTabla<BackupItem>[] = [
    { clave: 'archivo', titulo: 'Archivo', alineacion: 'left' },
    { clave: 'tipo', titulo: 'Tipo', alineacion: 'center' },
    { clave: 'formato', titulo: 'Formato', alineacion: 'center' },
    { clave: 'tamano', titulo: 'Tamaño', alineacion: 'center' },
    { clave: 'creado_en', titulo: 'Fecha', alineacion: 'center' },
    { clave: 'acciones', titulo: 'Acciones', alineacion: 'right' },
  ];

  etiquetaTipo(tipo: string): string {
    switch ((tipo || '').toLowerCase()) {
      case 'completo':
        return 'Completo';
      case 'datos':
        return 'Solo datos';
      case 'estructura':
        return 'Estructura';
      case 'tablas':
        return 'Tablas';
      default:
        return tipo || 'Completo';
    }
  }

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    if (this.verifTimer) clearTimeout(this.verifTimer);
    if (this.restoreTimer) clearTimeout(this.restoreTimer);
  }

  private mostrarVerifResult(v: BackupVerificacion): void {
    this.verifResult.set(v);
    if (this.verifTimer) clearTimeout(this.verifTimer);
    this.verifTimer = setTimeout(() => {
      this.verifResult.set(null);
      this.verifTimer = null;
    }, 5000);
  }

  private mostrarRestoreResult(r: { exito: boolean; mensaje: string }): void {
    this.restoreResult.set(r);
    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = setTimeout(() => {
      this.restoreResult.set(null);
      this.restoreTimer = null;
    }, 6000);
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
        if (this.archivoRestaurar && !nombres.has(this.archivoRestaurar)) {
          this.archivoRestaurar = '';
        }
        if (this.archivoVerificar && !nombres.has(this.archivoVerificar)) {
          this.archivoVerificar = '';
        }
      },
      error: () => this.notify.errorToast('Error', 'No se pudieron cargar los respaldos.'),
    });
    this.svc.listarTablas().subscribe({
      next: (res) => this.tablasDisponibles.set(res.data ?? []),
      error: () => {},
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.tablasDropdownAbierto()) return;
    const container = this.elRef.nativeElement.querySelector('.tablas-multiselect-container');
    if (container && !container.contains(event.target as Node)) {
      this.tablasDropdownAbierto.set(false);
    }
  }

  estaTablaSeleccionada(tabla: string): boolean {
    return this.tablasSeleccionadas().includes(tabla);
  }

  toggleTabla(tabla: string): void {
    const actual = this.tablasSeleccionadas();
    if (actual.includes(tabla)) {
      this.tablasSeleccionadas.set(actual.filter((t) => t !== tabla));
    } else {
      this.tablasSeleccionadas.set([...actual, tabla]);
    }
  }

  quitarTabla(tabla: string, event?: Event): void {
    event?.stopPropagation();
    this.tablasSeleccionadas.set(this.tablasSeleccionadas().filter((t) => t !== tabla));
  }

  limpiarTablas(event?: Event): void {
    event?.stopPropagation();
    this.tablasSeleccionadas.set([]);
  }

  get esArchivoSqlRestaurar(): boolean {
    if (this.modoRestauracion() === 'existente') {
      return this.archivoRestaurar.toLowerCase().endsWith('.sql');
    }
    return (this.archivoSubido()?.name ?? '').toLowerCase().endsWith('.sql');
  }

  onArchivoRestaurarChange(val: string): void {
    this.archivoRestaurar = val || '';
    if (this.esArchivoSqlRestaurar) {
      this.limpiarBd = false;
      this.recrearBd = false;
    }
  }

  get puedeCrearRespaldo(): boolean {
    if (this.creando() || !this.tipoRespaldo || !this.formatoRespaldo) return false;
    if (this.tipoRespaldo === 'tablas' && this.tablasSeleccionadas().length === 0) return false;
    return true;
  }

  toggleOrden(): void {
    this.ordenDesc.update((v) => !v);
    this.page = 1;
  }

  private parseTablas(texto: string): string[] {
    return texto.split(',').map((t) => t.trim()).filter(Boolean);
  }

  crearRespaldo(): void {
    if (!this.tipoRespaldo) {
      this.notify.error('Error', 'Selecciona un tipo de respaldo.');
      return;
    }
    if (!this.formatoRespaldo) {
      this.notify.error('Error', 'Selecciona el formato del respaldo (.dump o .sql).');
      return;
    }
    const tablas = this.tipoRespaldo === 'tablas' ? this.tablasSeleccionadas() : [];
    if (this.tipoRespaldo === 'tablas' && tablas.length === 0) {
      this.notify.error('Error', 'Selecciona al menos una tabla para el respaldo por tablas.');
      return;
    }
    this.creando.set(true);
    this.svc.crear(this.tipoRespaldo, tablas, this.formatoRespaldo).subscribe({
      next: () => {
        this.creando.set(false);
        this.tipoRespaldo = '';
        this.formatoRespaldo = '';
        this.tablasSeleccionadas.set([]);
        this.busquedaTabla.set('');
        this.tablasDropdownAbierto.set(false);
        this.notify.success('Respaldo creado', 'El respaldo se generó correctamente.');
        this.refresh();
        this.notificacionesSvc.refresh();
      },
      error: (e) => {
        this.creando.set(false);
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

  verificarSeleccionado(): void {
    if (!this.archivoVerificar) return;
    this.verificando.set(true);
    this.svc.verificar(this.archivoVerificar).subscribe({
      next: (res) => {
        this.verificando.set(false);
        this.archivoVerificar = '';
        this.mostrarVerifResult(res.data);
      },
      error: () => {
        this.verificando.set(false);
        this.notify.error('Error', 'No se pudo verificar el respaldo.');
      },
    });
  }

  async eliminar(item: BackupItem): Promise<void> {
    const ok = await this.confirm.ask({
      titulo: '¿Eliminar respaldo?',
      mensaje: `Se eliminará definitivamente el archivo "${item.archivo}". Esta acción no se puede deshacer.`,
      confirmarTexto: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    this.svc.eliminar(item.archivo).subscribe({
      next: () => {
        this.notify.success('Eliminado', 'El respaldo fue eliminado.');
        this.refresh();
        this.notificacionesSvc.refresh();
      },
      error: () => this.notify.error('Error', 'No se pudo eliminar el respaldo.'),
    });
  }

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.archivoSubido.set(file);
    if (file && file.name.toLowerCase().endsWith('.sql')) {
      this.limpiarBd = false;
      this.recrearBd = false;
    }
  }

  private opcionesRestore(): { limpiar: boolean; recrear: boolean; tablas: string[]; confirmar: boolean } {
    return {
      limpiar: this.limpiarBd,
      recrear: this.recrearBd,
      tablas: [],
      confirmar: true,
    };
  }

  async restaurarExistente(): Promise<void> {
    if (!this.archivoRestaurar) {
      this.notify.error('Error', 'Selecciona un respaldo para restaurar.');
      return;
    }
    const ok = await this.confirm.ask({
      titulo: '¿Restaurar base de datos?',
      mensaje: `Se sobrescribirá la base de datos actual usando "${this.archivoRestaurar}". Esta acción no se puede deshacer.`,
      confirmarTexto: 'Restaurar',
      tone: 'danger',
    });
    if (!ok) return;

    this.restaurando.set(true);
    this.svc.restaurar({ archivo: this.archivoRestaurar, ...this.opcionesRestore() }).subscribe({
      next: (res) => {
        this.restaurando.set(false);
        this.archivoRestaurar = '';
        this.mostrarRestoreResult({
          exito: res.data.exito,
          mensaje: res.data.mensaje || 'Restauración completada',
        });
        this.notify.success('Restauración completada', res.data.mensaje);
      },
      error: (e) => {
        this.restaurando.set(false);
        this.mostrarRestoreResult({ exito: false, mensaje: apiErrorMessage(e, 'No se pudo restaurar.') });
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
    const ok = await this.confirm.ask({
      titulo: '¿Restaurar base de datos?',
      mensaje: `Se sobrescribirá la base de datos actual usando "${file.name}". Esta acción no se puede deshacer.`,
      confirmarTexto: 'Subir y restaurar',
      tone: 'danger',
    });
    if (!ok) return;

    this.restaurando.set(true);
    this.svc.restaurarUpload(file, this.opcionesRestore()).subscribe({
      next: (res) => {
        this.restaurando.set(false);
        this.archivoSubido.set(null);
        this.mostrarRestoreResult({
          exito: res.data.exito,
          mensaje: res.data.mensaje || 'Restauración completada',
        });
        this.notify.success('Restauración completada', res.data.mensaje);
      },
      error: (e) => {
        this.restaurando.set(false);
        this.mostrarRestoreResult({ exito: false, mensaje: apiErrorMessage(e, 'No se pudo restaurar.') });
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo restaurar.'));
      },
    });
  }
}
