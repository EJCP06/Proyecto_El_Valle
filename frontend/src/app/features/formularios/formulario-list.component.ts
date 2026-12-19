import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormulariosService } from '../../core/services/formularios.service';
import { FamiliasService } from '../../core/services/familias.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { Formulario, Familia, CampoFormulario, TipoCampo } from '../../core/models/usuario.model';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { PaginatePipe } from '../../shared/pipes/paginate.pipe';
import { LucideAngularModule, Eye, Edit2, Users, Trash2, ClipboardList, Power, RotateCcw } from 'lucide-angular';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';

@Component({
  selector: 'app-formulario-list',
  standalone: true,
  imports: [
    FormsModule,
    PaginationComponent,
    PaginatePipe,
    LucideAngularModule,
    AutocompleteSelectComponent,
    CabeceraPaginaComponent,
  ],
  templateUrl: './formulario-list.component.html'
})
export class FormularioListComponent implements OnInit {
  readonly Eye = Eye;
  readonly Edit2 = Edit2;
  readonly Users = Users;
  readonly Trash2 = Trash2;
  readonly ClipboardList = ClipboardList;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;

  private svc     = inject(FormulariosService);
  private famSvc  = inject(FamiliasService);
  private notify  = inject(NotificationService);
  private auth    = inject(AuthService);

  readonly isAdmin = this.auth.isAdmin;

  canObserveForm(): boolean {
    return this.auth.hasPermission('formularios', 'observacion') || this.auth.hasPermission('formularios', 'ver');
  }

  canCreateForm(): boolean {
    return this.auth.hasPermission('formularios', 'crear');
  }

  canEditForm(): boolean {
    return this.auth.hasPermission('formularios', 'editar');
  }

  canDeactivateForm(): boolean {
    return this.auth.hasPermission('formularios', 'desactivar');
  }

  canReactivateForm(): boolean {
    return this.auth.hasPermission('formularios', 'reactivar');
  }

  canAssignForm(): boolean {
    return this.auth.hasPermission('formularios', 'asignar') || this.auth.hasPermission('formularios', 'crear');
  }

  canDeleteForm(): boolean {
    return this.auth.hasPermission('formularios', 'eliminar');
  }

  mostrarDesactivados = signal(false);

  toggleMostrarDesactivados() {
    this.mostrarDesactivados.update((v) => !v);
    this.currentPage = 1;
  }

  pageSize = 6;
  currentPage = 1;

  formularios = signal<Formulario[]>([]);
  loading     = signal(true);

  searchQuery = '';
  searchFilter = 'todo';

  readonly filtros: FiltroCabecera[] = [
    {
      clave: 'campo',
      etiqueta: 'Buscar por',
      valor: () => this.searchFilter,
      opciones: [
        { valor: 'todo', etiqueta: 'Todos' },
        { valor: 'titulo', etiqueta: 'Título' },
        { valor: 'descripcion', etiqueta: 'Descripción' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
        this.currentPage = 1;
      },
    },
  ];

  get formulariosFiltrados(): Formulario[] {
    const verDesactivados = this.mostrarDesactivados();
    return this.formularios().filter(f => {
      if (verDesactivados ? f.activo !== false : f.activo === false) {
        return false;
      }
      const q = (this.searchQuery || '').trim().toLowerCase();
      if (!q) return true;
      const matchTitulo = (f.titulo || '').toLowerCase().includes(q);
      const matchDesc = (f.descripcion || '').toLowerCase().includes(q);
      if (this.searchFilter === 'titulo') return matchTitulo;
      if (this.searchFilter === 'descripcion') return matchDesc;
      return matchTitulo || matchDesc;
    });
  }

  tipos: TipoCampo[] = ['text', 'textarea', 'number', 'date', 'time', 'select', 'radio', 'checkbox', 'file', 'yes_no'];

  alcanceOptions: { value: string; label: string }[] = [
    { value: 'familiar', label: 'Familiar' },
    { value: 'individual', label: 'Individual' },
  ];

  get tipoOptions(): { value: TipoCampo; label: string }[] {
    return this.tipos.map((t) => ({ value: t, label: this.getTipoLabel(t) }));
  }

  getTipoLabel(t: TipoCampo): string {
    const labels: Record<TipoCampo, string> = {
      text: 'text', textarea: 'textarea', number: 'number', date: 'date', time: 'time',
      select: 'select', radio: 'radio', checkbox: 'checkbox', file: 'file', yes_no: 'Sí/No'
    };
    return labels[t] ?? t;
  }

  // Builder modal
  showBuilderModal  = signal(false);
  builderEditingId  = signal<number | null>(null);
  builderSaving     = signal(false);
  builderError      = signal('');
  builderTitulo      = '';
  builderDescripcion = '';
  builderAlcance: 'familiar' | 'individual' | '' = '';
  builderCampos      = signal<CampoFormulario[]>([]);
  builderActivo      = signal(true);

  // Asignar modal
  showAsignarModal  = signal(false);
  asignarFormulario = signal<Formulario | null>(null);
  asignarFamilias   = signal<Familia[]>([]);
  asignarSelected   = signal<Set<number>>(new Set());
  asignarSaving     = signal(false);
  asignarError      = signal('');

  // View modal
  showViewModal  = signal(false);
  viewFormulario = signal<Formulario | null>(null);

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
    this.currentPage = 1;
  }

  ngOnInit() {
    this.load();
  }

  load() {
    this.svc.getAll().subscribe({
      next: (r) => { this.formularios.set(r.data); this.loading.set(false); },
      error: ()  => this.loading.set(false),
    });
  }

  // Builder methods
  openBuilderModal(f?: Formulario) {
    this.builderError.set('');
    if (f) {
      this.builderEditingId.set(f.id!);
      this.builderTitulo = f.titulo;
      this.builderDescripcion = f.descripcion ?? '';
      this.builderAlcance = f.alcance ?? 'familiar';
      this.builderCampos.set(f.campos ?? []);
      this.builderActivo.set(f.activo ?? true);
      this.showBuilderModal.set(true);
      this.svc.getById(f.id!).subscribe({
        next: (r) => this.builderCampos.set(r.data.campos ?? []),
        error: () => {}
      });
    } else {
      this.builderEditingId.set(null);
      this.builderTitulo = '';
      this.builderDescripcion = '';
      this.builderAlcance = '';
      this.builderCampos.set([]);
      this.builderActivo.set(true);
      this.showBuilderModal.set(true);
    }
  }

  closeBuilderModal() {
    this.showBuilderModal.set(false);
    this.builderSaving.set(false);
    this.builderError.set('');
  }

  addCampo() {
    this.builderCampos.update((c) => [...c, { id: crypto.randomUUID(), label: '', tipo: 'text', requerido: false, orden: c.length }]);
  }

  removeCampo(index: number) {
    this.builderCampos.update((c) => c.filter((_, i) => i !== index));
  }

  saveBuilder() {
    if (!this.builderTitulo.trim()) { this.builderError.set('El título es requerido.'); return; }
    if (!this.builderAlcance) { this.builderError.set('Debes seleccionar el alcance del formulario.'); return; }
    this.builderSaving.set(true);
    this.builderError.set('');

    const payload: Partial<Formulario> = {
      titulo: this.builderTitulo,
      descripcion: this.builderDescripcion,
      alcance: this.builderAlcance,
      campos: this.builderCampos().map((c, i) => ({ ...c, orden: i })),
      activo: this.builderActivo(),
    };

    const id  = this.builderEditingId();
    const obs = id ? this.svc.update(id, payload) : this.svc.create(payload);
    obs.subscribe({
      next: () => {
        this.builderSaving.set(false);
        this.notify.success(id ? 'Formulario actualizado' : 'Formulario creado', 'El formulario se ha guardado correctamente.');
        this.closeBuilderModal();
        this.load();
      },
      error: (e) => { this.builderError.set(apiErrorMessage(e, 'Error al guardar.')); this.builderSaving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar el formulario.')); },
    });
  }

  toggleActivo(f: Formulario) {
    this.svc.update(f.id!, { activo: !f.activo } as Partial<Formulario>).subscribe({
      next: () => {
        this.notify.success(f.activo ? 'Formulario despublicado' : 'Formulario publicado', 'El estado se ha actualizado.');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al cambiar estado.')),
    });
  }

  // View methods
  openView(f: Formulario) {
    this.viewFormulario.set(f); // show modal immediately with what we have
    this.showViewModal.set(true);
    // fetch full data (including campos) from the API
    this.svc.getById(f.id!).subscribe({
      next: (r) => this.viewFormulario.set(r.data),
      error: () => {} // keep what we have if request fails
    });
  }

  closeViewModal() {
    this.showViewModal.set(false);
    this.viewFormulario.set(null);
  }

  // Delete
  async deleteFormulario(f: Formulario) {
    const confirmed = await this.notify.confirm('¿Eliminar formulario?', `Se eliminará "${f.titulo}" y no se podrá deshacer.`);
    if (!confirmed) return;
    this.svc.delete(f.id!).subscribe({
      next: () => {
        this.notify.success('Formulario eliminado', 'El formulario se ha eliminado correctamente.');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }

  // Asignar methods
  openAsignarModal(f: Formulario) {
    this.asignarFormulario.set(f);
    this.asignarSelected.set(new Set());
    this.asignarError.set('');
    this.showAsignarModal.set(true);
    this.famSvc.getAll(1, 200).subscribe((r) => this.asignarFamilias.set(r.data));
  }

  closeAsignarModal() {
    this.showAsignarModal.set(false);
    this.asignarSaving.set(false);
    this.asignarError.set('');
  }

  toggleAsignar(id: number, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.asignarSelected.update((s) => { const n = new Set(s); checked ? n.add(id) : n.delete(id); return n; });
  }

  saveAsignar() {
    const ids = Array.from(this.asignarSelected());
    if (ids.length === 0) {
      this.asignarError.set('Selecciona al menos una familia.');
      return;
    }
    this.asignarError.set('');
    this.asignarSaving.set(true);
    const formularioId = this.asignarFormulario()!.id!;
    let ok = 0;
    let finished = 0;
    let lastErr = '';
    const finishOne = () => {
      finished++;
      if (finished === ids.length) {
        this.asignarSaving.set(false);
        if (ok === ids.length) {
          this.notify.success('Formulario asignado', `Asignado a ${ok} familia(s) correctamente.`);
          this.closeAsignarModal();
        } else if (ok > 0) {
          this.notify.warning('Asignación parcial', `Asignado a ${ok} de ${ids.length} familias. ${lastErr}`);
        } else {
          this.asignarError.set(lastErr || 'Error al asignar.');
          this.notify.error('Error', lastErr || 'Error al asignar.');
        }
      }
    };
    ids.forEach((familiaId) => {
      this.svc.asignar(formularioId, familiaId).subscribe({
        next: () => { ok++; finishOne(); },
        error: (e) => { lastErr = apiErrorMessage(e, 'Error al asignar.'); finishOne(); },
      });
    });
  }
}

