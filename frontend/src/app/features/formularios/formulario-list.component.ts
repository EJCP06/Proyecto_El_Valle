import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormulariosService } from '../../core/services/formularios.service';
import { FamiliasService } from '../../core/services/familias.service';
import { MiembrosService } from '../../core/services/miembros.service';
import { ConsejosService } from '../../core/services/consejos.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { Formulario, Familia, Miembro, ConsejoComunal, CampoFormulario, TipoCampo } from '../../core/models/usuario.model';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { PaginatePipe } from '../../shared/pipes/paginate.pipe';
import { LucideAngularModule, Eye, Edit2, Users, Trash2, ClipboardList, Power, RotateCcw, ChevronDown, Search, Check, X, XCircle, GripVertical } from 'lucide-angular';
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
  readonly ChevronDown = ChevronDown;
  readonly Search = Search;
  readonly Check = Check;
  readonly X = X;
  readonly XCircle = XCircle;
  readonly GripVertical = GripVertical;

  private svc         = inject(FormulariosService);
  private famSvc      = inject(FamiliasService);
  private miembSvc    = inject(MiembrosService);
  private consejosSvc = inject(ConsejosService);
  private notify      = inject(NotificationService);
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

  tipos: TipoCampo[] = ['text', 'textarea', 'number', 'date', 'time', 'select', 'radio', 'checkbox', 'yes_no'];

  alcanceOptions: { value: string; label: string }[] = [
    { value: 'familiar', label: 'Familiar' },
    { value: 'individual', label: 'Individual' },
  ];

  get tipoOptions(): { value: TipoCampo; label: string }[] {
    return this.tipos.map((t) => ({ value: t, label: this.getTipoLabel(t) }));
  }

  getTipoLabel(t: TipoCampo): string {
    const labels: Record<TipoCampo, string> = {
      text: 'Texto corto',
      textarea: 'Texto largo',
      number: 'Número',
      date: 'Fecha',
      time: 'Hora',
      select: 'Lista desplegable',
      radio: 'Selección única',
      checkbox: 'Selección múltiple',
      file: 'Adjuntar archivo',
      yes_no: 'Sí - No',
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
  dragArmedIndex     = signal<number | null>(null);
  draggingCampoIndex = signal<number | null>(null);
  dragOverCampoIndex = signal<number | null>(null);

  // Asignar modal
  showAsignarModal       = signal(false);
  asignarFormulario      = signal<Formulario | null>(null);
  asignarConsejos        = signal<ConsejoComunal[]>([]);
  asignarConsejoId: number | '' = '';
  asignarFamilias        = signal<Familia[]>([]);
  asignarSelected        = signal<Set<number>>(new Set());
  // Multi-select familiar (consejos -> familias)
  asignarConsejosSelected      = signal<number[]>([]);
  consejosDropdownAbierto      = signal(false);
  busquedaConsejo              = signal('');
  familiasDropdownAbierto      = signal(false);
  busquedaFamilia              = signal('');
  asignarFamiliaId: number | '' = '';
  asignarMiembros        = signal<Miembro[]>([]);
  asignarLoadingMiembros = signal(false);
  asignarMiembroId: number | '' = '';
  asignarSaving          = signal(false);
  asignarError           = signal('');

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (!target.closest('.consejos-multiselect-container')) {
      this.consejosDropdownAbierto.set(false);
    }
    if (!target.closest('.familias-multiselect-container')) {
      this.familiasDropdownAbierto.set(false);
    }
  }

  get consejosFiltrados(): ConsejoComunal[] {
    const q = this.busquedaConsejo().trim().toLowerCase();
    return this.asignarConsejos().filter((c) => !q || c.nombre.toLowerCase().includes(q));
  }

  get familiasDeConsejosSeleccionados(): Familia[] {
    const ids = new Set(this.asignarConsejosSelected());
    if (ids.size === 0) return [];
    return this.asignarFamilias().filter((f) => ids.has(f.consejoId));
  }

  get familiasFiltradasMulti(): Familia[] {
    const q = this.busquedaFamilia().trim().toLowerCase();
    return this.familiasDeConsejosSeleccionados.filter(
      (f) =>
        !q ||
        f.nombre.toLowerCase().includes(q) ||
        (f.consejo?.nombre ?? '').toLowerCase().includes(q)
    );
  }

  get familiasSeleccionadasList(): Familia[] {
    const sel = this.asignarSelected();
    return this.asignarFamilias().filter((f) => sel.has(f.id));
  }

  get consejosSeleccionadosList(): ConsejoComunal[] {
    const sel = new Set(this.asignarConsejosSelected());
    return this.asignarConsejos().filter((c) => sel.has(c.id));
  }

  estaConsejoSeleccionado(id: number): boolean {
    return this.asignarConsejosSelected().includes(id);
  }

  toggleConsejoMulti(id: number) {
    this.asignarConsejosSelected.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );
    const allowed = new Set(this.asignarConsejosSelected());
    this.asignarSelected.update((sel) => {
      const next = new Set<number>();
      for (const f of this.asignarFamilias()) {
        if (sel.has(f.id) && allowed.has(f.consejoId)) next.add(f.id);
      }
      return next;
    });
    if (allowed.size === 0) {
      this.familiasDropdownAbierto.set(false);
    }
  }

  quitarConsejoMulti(id: number, event: Event) {
    event.stopPropagation();
    this.toggleConsejoMulti(id);
  }

  limpiarConsejosMulti(event: Event) {
    event.stopPropagation();
    this.asignarConsejosSelected.set([]);
    this.asignarSelected.set(new Set());
    this.familiasDropdownAbierto.set(false);
  }

  toggleFamiliaMulti(id: number) {
    this.asignarSelected.update((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  quitarFamiliaMulti(id: number, event: Event) {
    event.stopPropagation();
    this.toggleFamiliaMulti(id);
  }

  limpiarFamiliasMulti(event: Event) {
    event.stopPropagation();
    this.asignarSelected.set(new Set());
  }

  get asignarConsejoOptions(): { value: number; label: string }[] {
    return this.asignarConsejos().map((c) => ({
      value: c.id,
      label: c.nombre,
    }));
  }

  get asignarFamiliaOptions(): { value: number; label: string }[] {
    if (!this.asignarConsejoId) return [];
    const consejoId = Number(this.asignarConsejoId);
    return this.asignarFamilias()
      .filter((f) => f.consejoId === consejoId)
      .map((f) => ({
        value: f.id,
        label: f.nombre,
      }));
  }

  get asignarMiembroOptions(): { value: number; label: string }[] {
    return this.asignarMiembros().map((m) => ({
      value: m.id!,
      label: `${m.nombre} ${m.apellido}${m.cedula ? ' (' + m.cedula + ')' : ''}`,
    }));
  }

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
    this.builderCampos.update((c) => [...c, { id: crypto.randomUUID(), label: '', tipo: '' as TipoCampo, requerido: false, orden: c.length }]);
  }

  removeCampo(index: number) {
    this.builderCampos.update((c) => c.filter((_, i) => i !== index).map((item, i) => ({ ...item, orden: i })));
  }

  onCampoDragStart(index: number, event: DragEvent) {
    this.draggingCampoIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onCampoDragOver(index: number, event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.draggingCampoIndex() !== null && this.dragOverCampoIndex() !== index) {
      this.dragOverCampoIndex.set(index);
    }
  }

  onCampoDrop(targetIndex: number, event: DragEvent) {
    event.preventDefault();
    const fromIndex = this.draggingCampoIndex();
    if (fromIndex !== null && fromIndex !== targetIndex) {
      this.builderCampos.update((campos) => {
        const next = [...campos];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(targetIndex, 0, moved);
        return next.map((c, i) => ({ ...c, orden: i }));
      });
    }
    this.onCampoDragEnd();
  }

  onCampoDragEnd() {
    this.dragArmedIndex.set(null);
    this.draggingCampoIndex.set(null);
    this.dragOverCampoIndex.set(null);
  }

  tipoTieneOpciones(tipo?: string): boolean {
    return tipo === 'select' || tipo === 'radio' || tipo === 'checkbox';
  }

  onCampoTipoChange(campo: CampoFormulario, nuevoTipo: TipoCampo): void {
    campo.tipo = nuevoTipo;
    if (this.tipoTieneOpciones(nuevoTipo)) {
      if (!Array.isArray(campo.opciones) || campo.opciones.length === 0) {
        campo.opciones = [''];
      }
    } else {
      campo.opciones = undefined;
    }
  }

  addOpcionCampo(campo: CampoFormulario): void {
    if (!Array.isArray(campo.opciones)) campo.opciones = [];
    campo.opciones.push('');
  }

  removeOpcionCampo(campo: CampoFormulario, idx: number): void {
    if (!Array.isArray(campo.opciones)) return;
    campo.opciones.splice(idx, 1);
  }

  trackByIndex(index: number): number {
    return index;
  }

  saveBuilder() {
    if (!this.builderTitulo.trim()) { this.builderError.set('El título es requerido.'); return; }
    if (!this.builderAlcance) { this.builderError.set('Debes seleccionar el alcance del formulario.'); return; }
    const camposActuales = this.builderCampos();
    if (camposActuales.some((c) => !c.label?.trim())) {
      this.builderError.set('Todos los campos deben tener una etiqueta.');
      return;
    }
    if (camposActuales.some((c) => !c.tipo)) {
      this.builderError.set('Debes seleccionar el tipo de dato para cada campo.');
      return;
    }
    for (const c of camposActuales) {
      if (this.tipoTieneOpciones(c.tipo)) {
        const limpias = (c.opciones ?? []).map((o) => String(o || '').trim()).filter(Boolean);
        if (limpias.length === 0) {
          this.builderError.set(`El campo "${c.label}" requiere al menos una opción.`);
          return;
        }
      }
    }
    this.builderSaving.set(true);
    this.builderError.set('');

    const payload: Partial<Formulario> = {
      titulo: this.builderTitulo,
      descripcion: this.builderDescripcion,
      alcance: this.builderAlcance,
      campos: camposActuales.map((c, i) => ({
        ...c,
        opciones: this.tipoTieneOpciones(c.tipo)
          ? (c.opciones ?? []).map((o) => String(o || '').trim()).filter(Boolean)
          : undefined,
        orden: i,
      })),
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
    this.asignarConsejosSelected.set([]);
    this.consejosDropdownAbierto.set(false);
    this.familiasDropdownAbierto.set(false);
    this.busquedaConsejo.set('');
    this.busquedaFamilia.set('');
    this.asignarConsejoId = '';
    this.asignarFamiliaId = '';
    this.asignarMiembroId = '';
    this.asignarMiembros.set([]);
    this.asignarLoadingMiembros.set(false);
    this.asignarError.set('');
    this.showAsignarModal.set(true);
    this.consejosSvc.getAll(1, 200, true).subscribe((r) => this.asignarConsejos.set(r.data ?? []));
    this.famSvc.getAll(1, 200).subscribe((r) => this.asignarFamilias.set(r.data ?? []));
  }

  onAsignarConsejoChange(val: number | '' | null) {
    this.asignarConsejoId = val ? Number(val) : '';
    this.asignarFamiliaId = '';
    this.asignarMiembroId = '';
    this.asignarMiembros.set([]);
    this.asignarError.set('');
  }

  onAsignarFamiliaChange(val: number | '' | null) {
    this.asignarFamiliaId = val ? Number(val) : '';
    this.asignarMiembroId = '';
    this.asignarMiembros.set([]);
    this.asignarError.set('');
    if (!this.asignarFamiliaId) return;
    this.asignarLoadingMiembros.set(true);
    this.miembSvc.getByFamilia(this.asignarFamiliaId).subscribe({
      next: (r) => {
        this.asignarMiembros.set(r.data ?? []);
        this.asignarLoadingMiembros.set(false);
      },
      error: () => {
        this.asignarMiembros.set([]);
        this.asignarLoadingMiembros.set(false);
      },
    });
  }

  closeAsignarModal() {
    this.showAsignarModal.set(false);
    this.asignarSaving.set(false);
    this.asignarError.set('');
    this.asignarConsejosSelected.set([]);
    this.consejosDropdownAbierto.set(false);
    this.familiasDropdownAbierto.set(false);
    this.busquedaConsejo.set('');
    this.busquedaFamilia.set('');
    this.asignarConsejoId = '';
    this.asignarFamiliaId = '';
    this.asignarMiembroId = '';
    this.asignarMiembros.set([]);
  }

  toggleAsignar(id: number, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.asignarSelected.update((s) => { const n = new Set(s); checked ? n.add(id) : n.delete(id); return n; });
  }

  saveAsignar() {
    const form = this.asignarFormulario();
    if (!form?.id) return;

    if (form.alcance === 'individual') {
      if (!this.asignarFamiliaId) {
        this.asignarError.set('Selecciona una familia.');
        return;
      }
      if (!this.asignarMiembroId) {
        this.asignarError.set('Selecciona el miembro de la familia.');
        return;
      }
      this.asignarError.set('');
      this.asignarSaving.set(true);
      this.svc.asignar(form.id, Number(this.asignarFamiliaId), Number(this.asignarMiembroId)).subscribe({
        next: () => {
          this.asignarSaving.set(false);
          this.notify.success('Formulario asignado', 'Asignado al miembro seleccionado correctamente.');
          this.closeAsignarModal();
        },
        error: (e) => {
          this.asignarSaving.set(false);
          const msg = apiErrorMessage(e, 'Error al asignar.');
          this.asignarError.set(msg);
          this.notify.error('Error', msg);
        },
      });
      return;
    }

    const ids = Array.from(this.asignarSelected());
    if (ids.length === 0) {
      this.asignarError.set('Selecciona al menos una familia.');
      return;
    }
    this.asignarError.set('');
    this.asignarSaving.set(true);
    const formularioId = form.id;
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

