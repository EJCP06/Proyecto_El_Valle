import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { FamiliasService } from '../../core/services/familias.service';
import { ConsejosService } from '../../core/services/consejos.service';
import { MiembrosService } from '../../core/services/miembros.service';
import { CatalogoService, CatalogoItem, CatalogoDefinicion } from '../../core/services/catalogo.service';
import { NotificationService } from '../../core/services/notification.service';
import { FormulariosService } from '../../core/services/formularios.service';
import { AuthService } from '../../core/services/auth.service';
import { Familia, Miembro, ConsejoComunal, FormularioAsignacionFamilia, CampoFormulario } from '../../core/models/usuario.model';
import { LucideAngularModule, Eye, Edit2, Trash2, ClipboardList, Power, RotateCcw, ChevronDown, CheckCircle2, CreditCard } from 'lucide-angular';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { DatePickerComponent } from '../../shared/components/date-picker/date-picker.component';
import { TimePickerComponent } from '../../shared/components/time-picker/time-picker.component';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  TablaDinamicaComponent,
  TablaCeldaDirective,
  ColumnaTabla,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

@Component({
  selector: 'app-familia-list',
  standalone: true,
  imports: [
    FormsModule,
    LucideAngularModule,
    AutocompleteSelectComponent,
    DatePickerComponent,
    TimePickerComponent,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
  ],
  templateUrl: './familia-list.component.html'
})
export class FamiliaListComponent implements OnInit {
  readonly Eye = Eye;
  readonly Edit2 = Edit2;
  readonly Trash2 = Trash2;
  readonly ClipboardList = ClipboardList;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;
  readonly ChevronDown = ChevronDown;
  readonly CheckCircle2 = CheckCircle2;
  readonly CreditCard = CreditCard;

  readonly tipoDocOptions = [
    { value: 'V', label: 'V · Venezolano' },
    { value: 'E', label: 'E · Extranjero' },
    { value: 'P', label: 'P · Pasaporte' },
  ];
  miembroTipoDoc = 'V';
  miembroCedulaNumero = '';
  showMiembroTipoDocDropdown = signal(false);

  private famSvc  = inject(FamiliasService);
  private conSvc  = inject(ConsejosService);
  private miembSvc = inject(MiembrosService);
  private catSvc  = inject(CatalogoService);
  private notify = inject(NotificationService);
  private formulariosSvc = inject(FormulariosService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly isVocero = this.auth.isVocero;

  readonly columnas: ColumnaTabla<Familia>[] = [
    { clave: 'nombre', titulo: 'Nombre' },
    { clave: 'direccion', titulo: 'Dirección' },
    { clave: 'consejo', titulo: 'Consejo', valor: (f) => f.consejo?.nombre ?? '—' },
    { clave: 'miembrosCount', titulo: 'Miembros' },
  ];

  familias = signal<Familia[]>([]);
  loading  = signal(true);
  mostrarDesactivados = signal(false);
  consejos = signal<ConsejoComunal[]>([]);

  showFormulariosModal = signal(false);
  formulariosAsignados = signal<FormularioAsignacionFamilia[]>([]);
  formulariosLoading = signal(false);
  formulariosFamilia = signal<Familia | null>(null);

  showResponderModal = signal(false);
  responderAsignacion = signal<any>(null);
  responderFormulario = signal<any>(null);
  responderLoading = signal(false);
  responderSubmitting = signal(false);
  responderMiembroId = signal<number | null>(null);
  responderRespuestas: Record<string, unknown> = {};
  responderError = signal('');

  sexoOptions: { value: string; label: string }[] = [
    { value: 'M', label: 'Masculino' },
    { value: 'F', label: 'Femenino' },
  ];

  get consejoOptions(): { value: number; label: string }[] {
    return this.consejos().map((c) => ({ value: c.id, label: c.nombre }));
  }

  get parentescoOptions(): { value: string; label: string }[] {
    return this.parentescos().map((p) => ({ value: p.nombre, label: p.nombre }));
  }

  get estadoCivilOptions(): { value: string; label: string }[] {
    return this.estadosCiviles().map((e) => ({ value: e.nombre, label: e.nombre }));
  }

  get nivelEducativoOptions(): { value: string; label: string }[] {
    return this.nivelesEducativos().map((n) => ({ value: n.nombre, label: n.nombre }));
  }

  get ocupacionOptions(): { value: string; label: string }[] {
    return this.ocupaciones().map((o) => ({ value: o.nombre, label: o.nombre }));
  }

  campoSelectOptions(campo: CampoFormulario): { value: string; label: string }[] {
    return (campo.opciones ?? []).map((op) => ({ value: op, label: op }));
  }
  responderMiembros = signal<Miembro[]>([]);

  searchQuery = '';
  searchFilter = 'todo';

  readonly filtros: FiltroCabecera[] = [
    {
      clave: 'campo',
      etiqueta: 'Buscar por',
      valor: () => this.searchFilter,
      opciones: [
        { valor: 'todo', etiqueta: 'Todos' },
        { valor: 'nombre', etiqueta: 'Nombre' },
        { valor: 'direccion', etiqueta: 'Dirección' },
        { valor: 'consejo', etiqueta: 'Consejo' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
      },
    },
  ];

  get familiasFiltradas(): Familia[] {
    return this.familias().filter(f => {
      const q = (this.searchQuery || '').trim().toLowerCase();
      if (!q) return true;
      const matchNombre = (f.nombre || '').toLowerCase().includes(q);
      const matchDireccion = (f.direccion || '').toLowerCase().includes(q);
      const matchConsejo = (f.consejo?.nombre || '').toLowerCase().includes(q);
      if (this.searchFilter === 'nombre') return matchNombre;
      if (this.searchFilter === 'direccion') return matchDireccion;
      if (this.searchFilter === 'consejo') return matchConsejo;
      return matchNombre || matchDireccion || matchConsejo;
    });
  }

  showModal  = signal(false);
  editingId  = signal<number | null>(null);
  saving     = signal(false);
  modalError = signal('');

  // View modal
  showViewModal = signal(false);
  viewFamilia   = signal<Familia | null>(null);

  // Miembro modal
  showMiembroModal  = signal(false);
  miembroEditingId  = signal<number | null>(null);
  miembroSaving     = signal(false);
  miembroError      = signal('');
  miembroForm: Partial<Miembro> = { nombre: '', apellido: '', cedula: '', jefeFamilia: false };
  currentFamiliaId  = signal<number | null>(null);

  // Catalogs
  parentescos       = signal<CatalogoItem[]>([]);
  estadosCiviles    = signal<CatalogoItem[]>([]);
  nivelesEducativos = signal<CatalogoItem[]>([]);
  ocupaciones       = signal<CatalogoItem[]>([]);
  catalogosDinamicos = signal<CatalogoDefinicion[]>([]);

  form: Partial<Familia> = { nombre: '', direccion: '', consejoId: undefined };

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  canObserveFamily(): boolean {
    return this.auth.hasPermission('familias', 'observacion') || this.auth.hasPermission('familias', 'ver');
  }

  canViewFormularios(): boolean {
    return this.auth.hasPermission('familias', 'formularios') || this.auth.hasPermission('formularios', 'ver');
  }

  canResponderFormularios(): boolean {
    return this.auth.hasPermission('familias', 'responder');
  }

  canCreateFamily(): boolean {
    return this.auth.hasPermission('familias', 'crear');
  }

  canEditFamily(): boolean {
    return this.auth.hasPermission('familias', 'editar');
  }

  canDeactivateFamily(): boolean {
    return this.auth.hasPermission('familias', 'desactivar');
  }

  canReactivateFamily(): boolean {
    return this.auth.hasPermission('familias', 'reactivar');
  }

  canDeleteFamily(): boolean {
    return this.auth.hasPermission('familias', 'eliminar');
  }

  canCreateMember(): boolean {
    return this.auth.hasPermission('miembros', 'crear');
  }

  canEditMember(): boolean {
    return this.auth.hasPermission('miembros', 'editar');
  }

  canDeleteMember(): boolean {
    return this.auth.hasPermission('miembros', 'eliminar');
  }

  ngOnInit() {
    this.conSvc.getAll(1, 100, true).subscribe((r) => this.consejos.set((r.data ?? []).filter((c) => c.activo !== false)));
    this.cargarFamilias();
    this.catSvc.getActive('parentescos').subscribe((r) => this.parentescos.set(r.data));
    this.catSvc.getActive('estados-civiles').subscribe((r) => this.estadosCiviles.set(r.data));
    this.catSvc.getActive('niveles-educativos').subscribe((r) => this.nivelesEducativos.set(r.data));
    this.catSvc.getActive('ocupaciones').subscribe((r) => this.ocupaciones.set(r.data));
    this.cargarCatalogosDinamicos();

    this.route.queryParamMap.subscribe((params) => {
      const asigIdRaw = params.get('responderAsignacion');
      const asigId = asigIdRaw ? Number(asigIdRaw) : 0;
      const famIdRaw = params.get('formulariosFamilia');
      const famId = famIdRaw ? Number(famIdRaw) : 0;

      if (asigId && this.canResponderFormularios()) {
        this.openResponder({ id: asigId, familiaId: famId || undefined });
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { responderAsignacion: null, formulariosFamilia: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }

      if (!famId || !this.canViewFormularios()) return;
      this.famSvc.getById(famId).subscribe({
        next: (r) => {
          if (r.data) {
            this.openFormularios(r.data);
          }
          this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { formulariosFamilia: null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        },
        error: () => {},
      });
    });
  }

  cargarFamilias() {
    this.loading.set(true);
    const activo = !this.mostrarDesactivados();
    this.famSvc.getAll(1, 200, undefined, activo).subscribe({
      next: (r) => { this.familias.set(r.data); this.loading.set(false); },
      error: ()  => this.loading.set(false),
    });
  }

  toggleMostrarDesactivados() {
    this.mostrarDesactivados.update((v) => !v);
    this.cargarFamilias();
  }

  async toggleActivoFamilia(f: Familia) {
    const nuevoEstado = f.activo === false;
    const confirmed = await this.notify.confirm(
      nuevoEstado ? '¿Reactivar familia?' : '¿Desactivar familia?',
      nuevoEstado
        ? `La familia "${f.nombre}" volverá a estar activa en el consejo comunal.`
        : `La familia "${f.nombre}" quedará desactivada y dejará de aparecer en el listado activo.`,
    );
    if (!confirmed) return;
    this.famSvc.update(f.id!, { activo: nuevoEstado }).subscribe({
      next: () => {
        this.notify.success(
          nuevoEstado ? 'Familia reactivada' : 'Familia desactivada',
          nuevoEstado ? 'La familia ha sido reactivada.' : 'La familia ha sido desactivada.',
        );
        this.cargarFamilias();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'No se pudo actualizar el estado de la familia.')),
    });
  }

  openModal() {
    this.form = { nombre: '', direccion: '', consejoId: undefined };
    this.editingId.set(null);
    this.modalError.set('');
    this.pendingMiembros.set([]);
    this.pendingMiembroIndex.set(-1);
    this.showModal.set(true);
  }

  openEdit(f: Familia) {
    this.form = { ...f };
    this.editingId.set(f.id!);
    this.modalError.set('');
    this.showModal.set(true);
    this.loadEditingMiembros(f.id!);
  }

  editingFamiliaMiembros = signal<Miembro[]>([]);
  pendingMiembros = signal<Partial<Miembro>[]>([]);
  pendingMiembroIndex = signal(-1);

  private loadEditingMiembros(familiaId: number) {
    this.miembSvc.getByFamilia(familiaId).subscribe({
      next: (r) => this.editingFamiliaMiembros.set(r.data),
      error: () => this.editingFamiliaMiembros.set([]),
    });
  }

  closeModal() {
    this.showModal.set(false);
    this.saving.set(false);
    this.modalError.set('');
    this.editingFamiliaMiembros.set([]);
    this.pendingMiembros.set([]);
    this.pendingMiembroIndex.set(-1);
  }

  openView(f: Familia) {
    this.showViewModal.set(true);
    this.viewFamilia.set({ ...f, miembros: [] });
    this.famSvc.getById(f.id!).subscribe({
      next: (r) => this.viewFamilia.set(r.data),
      error: () => this.viewFamilia.set(f),
    });
  }

  closeViewModal() {
    this.showViewModal.set(false);
    this.viewFamilia.set(null);
  }

  openFormularios(f: Familia) {
    this.formulariosFamilia.set(f);
    this.formulariosLoading.set(true);
    this.formulariosAsignados.set([]);
    this.showFormulariosModal.set(true);

    this.formulariosSvc.getByFamilia(f.id!).subscribe({
      next: (r) => {
        this.formulariosAsignados.set(r.data);
        this.formulariosLoading.set(false);
      },
      error: () => {
        this.formulariosLoading.set(false);
      }
    });
  }

  closeFormulariosModal() {
    this.showFormulariosModal.set(false);
    this.formulariosAsignados.set([]);
    this.formulariosFamilia.set(null);
  }

  openResponder(a: any) {
    if (!this.canResponderFormularios()) return;
    this.responderAsignacion.set(a);
    this.responderLoading.set(true);
    this.responderError.set('');
    this.responderRespuestas = {};
    this.responderMiembroId.set(a.miembro?.id ?? a.miembroId ?? null);
    this.responderFormulario.set(null);
    this.responderMiembros.set([]);

    this.formulariosSvc.getAsignacionById(a.id).subscribe({
      next: (r) => {
        this.responderFormulario.set(r.data.formulario);
        this.responderLoading.set(false);

        if (!this.responderMiembroId() && r.data.miembroId) {
          this.responderMiembroId.set(r.data.miembroId);
        }
        if (!this.responderMiembroId()) {
          this.loadResponderMiembros(r.data.familiaId);
        }

        this.showResponderModal.set(true);
      },
      error: () => {
        this.responderLoading.set(false);
        this.responderError.set('Error al cargar el formulario');
      }
    });
  }

  loadResponderMiembros(familiaId: number) {
    this.miembSvc.getByFamilia(familiaId).subscribe({
      next: (r) => this.responderMiembros.set(r.data),
      error: () => this.responderMiembros.set([])
    });
  }

  closeResponderModal() {
    this.showResponderModal.set(false);
    this.responderAsignacion.set(null);
    this.responderFormulario.set(null);
    this.responderRespuestas = {};
    this.responderMiembroId.set(null);
    this.responderError.set('');
    this.responderMiembros.set([]);
  }

  selectResponderMiembro(m: Miembro) {
    this.responderMiembroId.set(m.id!);
  }

  submitResponder() {
    this.responderSubmitting.set(true);
    this.responderError.set('');
    
    const asignacionId = this.responderAsignacion()?.id;
    const miembroId = this.responderMiembroId() ?? undefined;
    
    this.formulariosSvc.responder(asignacionId, this.responderRespuestas, miembroId).subscribe({
      next: () => {
        this.responderSubmitting.set(false);
        this.notify.success('Respuestas enviadas', 'Las respuestas se han registrado correctamente.');
        this.closeResponderModal();
        const famActual = this.formulariosFamilia();
        this.cargarFamilias();
        if (famActual) {
          this.openFormularios(famActual);
        }
      },
      error: (e) => {
        this.responderSubmitting.set(false);
        this.responderError.set(apiErrorMessage(e, 'Error al enviar respuestas.'));
        this.notify.error('Error', apiErrorMessage(e, 'Error al enviar respuestas.'));
      }
    });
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
    const raw = String(this.responderRespuestas[campoId] ?? '').trim();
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
      this.responderRespuestas[campoId] = '';
      return;
    }
    this.responderRespuestas[campoId] = `${hora || '12'}:${minuto || '00'} ${periodo || 'AM'}`;
  }

  onCheckboxChange(campoId: string, opcion: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.responderRespuestas[campoId] as string[] || [];
    if (checked) {
      this.responderRespuestas[campoId] = [...current, opcion];
    } else {
      this.responderRespuestas[campoId] = current.filter(v => v !== opcion);
    }
  }

  private cargarCatalogosDinamicos() {
    this.catSvc.listarActivosConElementos().subscribe({
      next: (r) => this.catalogosDinamicos.set(r.data ?? []),
      error: () => {},
    });
  }

  opcionesDeCatalogo(cat: CatalogoDefinicion): { value: string; label: string }[] {
    const items = cat.elementos ?? [];
    if (cat.slug === 'sexos') {
      return items.map((el) => {
        const lower = el.nombre.trim().toLowerCase();
        if (lower === 'masculino') return { value: 'M', label: el.nombre };
        if (lower === 'femenino') return { value: 'F', label: el.nombre };
        return { value: el.nombre, label: el.nombre };
      });
    }
    return items.map((el) => ({ value: el.nombre, label: el.nombre }));
  }

  getValorCatalogoMiembro(slug: string): string {
    if (slug === 'sexos') return this.miembroForm.sexo ?? '';
    if (slug === 'parentescos') return this.miembroForm.parentesco ?? '';
    if (slug === 'estados-civiles') return this.miembroForm.estadoCivil ?? '';
    if (slug === 'niveles-educativos') return this.miembroForm.nivelEducativo ?? '';
    if (slug === 'ocupaciones') return this.miembroForm.ocupacion ?? '';
    return this.miembroForm.datosExtra?.[slug] ?? '';
  }

  setValorCatalogoMiembro(slug: string, valor: string): void {
    const limpio = valor || '';
    if (slug === 'sexos') { this.miembroForm.sexo = limpio || undefined; return; }
    if (slug === 'parentescos') { this.miembroForm.parentesco = limpio || undefined; return; }
    if (slug === 'estados-civiles') { this.miembroForm.estadoCivil = limpio || undefined; return; }
    if (slug === 'niveles-educativos') { this.miembroForm.nivelEducativo = limpio || undefined; return; }
    if (slug === 'ocupaciones') { this.miembroForm.ocupacion = limpio || undefined; return; }
    const next = { ...(this.miembroForm.datosExtra || {}) };
    if (limpio) {
      next[slug] = limpio;
    } else {
      delete next[slug];
    }
    this.miembroForm.datosExtra = next;
  }

  selectMiembroTipoDoc(valor: string): void {
    this.miembroTipoDoc = valor || 'V';
    this.showMiembroTipoDocDropdown.set(false);
  }

  private separarCedulaMiembro(raw?: string): void {
    const limpio = String(raw || '').trim();
    const match = limpio.match(/^([VEP])-?(.*)$/i);
    if (match) {
      this.miembroTipoDoc = match[1].toUpperCase();
      this.miembroCedulaNumero = match[2].trim();
    } else {
      this.miembroTipoDoc = 'V';
      this.miembroCedulaNumero = limpio;
    }
  }

  openMiembroModal(familiaId?: number, m?: Partial<Miembro>, pendingIdx?: number) {
    this.cargarCatalogosDinamicos();
    this.currentFamiliaId.set(familiaId ?? null);
    this.pendingMiembroIndex.set(pendingIdx ?? -1);
    this.showMiembroTipoDocDropdown.set(false);
    if (m) {
      this.miembroForm = { ...m, datosExtra: { ...(m.datosExtra || {}) } };
      this.separarCedulaMiembro(m.cedula);
      this.miembroEditingId.set(m.id ?? null);
    } else {
      this.miembroForm = { nombre: '', apellido: '', cedula: '', jefeFamilia: false, datosExtra: {} };
      this.miembroTipoDoc = 'V';
      this.miembroCedulaNumero = '';
      this.miembroEditingId.set(null);
    }
    this.miembroError.set('');
    this.showMiembroModal.set(true);
  }

  closeMiembroModal() {
    this.showMiembroModal.set(false);
    this.showMiembroTipoDocDropdown.set(false);
    this.miembroSaving.set(false);
    this.miembroError.set('');
  }

  saveMiembro() {
    const numCedula = (this.miembroCedulaNumero || '').trim();
    this.miembroForm.cedula = numCedula ? `${this.miembroTipoDoc || 'V'}-${numCedula}` : '';
    const campos = [
      { label: 'Nombre', value: this.miembroForm.nombre },
      { label: 'Apellido', value: this.miembroForm.apellido },
      { label: 'Cédula', value: this.miembroForm.cedula },
      { label: 'Fecha de nacimiento', value: this.miembroForm.fechaNacimiento },
    ];
    const faltantes = campos.filter(c => !c.value?.trim?.()).map(c => c.label);
    if (faltantes.length > 0) {
      this.notify.warning('Campos obligatorios', 'Faltan algunos campos obligatorios por llenar');
      return;
    }
    this.miembroSaving.set(true);
    this.miembroError.set('');
    const editingId = this.editingId();
    const pendingIdx = this.pendingMiembroIndex();

    if (editingId) {
      const id = this.miembroEditingId();
      const obs = id ? this.miembSvc.update(id, this.miembroForm) : this.miembSvc.create({ ...this.miembroForm, familiaId: editingId });
      obs.subscribe({
        next: () => {
          this.miembroSaving.set(false);
          this.notify.success(id ? 'Miembro actualizado' : 'Miembro creado', 'Los datos del miembro se han guardado.');
          this.closeMiembroModal();
          this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); });
          this.loadEditingMiembros(editingId);
        },
        error: (e) => { this.miembroError.set(apiErrorMessage(e, 'Error.')); this.miembroSaving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar el miembro.')); },
      });
    } else {
      if (pendingIdx >= 0) {
        const updated = [...this.pendingMiembros()];
        updated[pendingIdx] = { ...this.miembroForm };
        this.pendingMiembros.set(updated);
      } else {
        this.pendingMiembros.set([...this.pendingMiembros(), { ...this.miembroForm }]);
      }
      this.miembroSaving.set(false);
      this.notify.success('Miembro agregado', 'Se agregará al guardar la familia.');
      this.closeMiembroModal();
    }
  }

  async deleteMiembro(familiaId: number, m: Miembro) {
    const confirmed = await this.notify.confirm('¿Eliminar miembro?', `Se eliminará a "${m.nombre} ${m.apellido}" del núcleo familiar.`);
    if (!confirmed) return;
    this.miembSvc.delete(m.id!).subscribe({
      next: () => { this.notify.success('Miembro eliminado'); this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); }); this.loadEditingMiembros(familiaId); },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }

  async removePendingMiembro(index: number) {
    const m = this.pendingMiembros()[index];
    const confirmed = await this.notify.confirm('¿Eliminar miembro?', `Se eliminará a "${m.nombre} ${m.apellido}" de la lista.`);
    if (!confirmed) return;
    const updated = this.pendingMiembros().filter((_, i) => i !== index);
    this.pendingMiembros.set(updated);
    this.notify.success('Miembro removido');
  }

  save() {
    const campos = [
      { label: 'Nombre de la familia', value: this.form.nombre },
      { label: 'Dirección', value: this.form.direccion },
    ];
    if (!this.form.consejoId) {
      campos.push({ label: 'Consejo Comunal', value: '' });
    }
    const miembros = this.editingId() ? this.editingFamiliaMiembros() : this.pendingMiembros();
    if (!this.editingId() && miembros.length === 0) {
      campos.push({ label: 'Miembros', value: '' });
    }
    const faltantes = campos.filter(c => !c.value?.trim?.() && !c.value).map(c => c.label);
    if (faltantes.length > 0) {
      this.notify.warning('Campos obligatorios', `Faltan campos obligatorios: ${faltantes.join(', ')}`);
      return;
    }
    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const obs = id ? this.famSvc.update(id, this.form) : this.famSvc.create(this.form);
    obs.subscribe({
      next: (r) => {
        this.saving.set(false);
        if (id) {
          this.notify.success('Familia actualizada', 'La familia se ha guardado correctamente.');
          this.closeModal();
          this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); });
        } else {
          const newId = r.data.id!;
          const pending = this.pendingMiembros();
          if (pending.length > 0) {
            this.createPendingMiembros(newId, pending, true);
          } else {
            this.notify.success('Familia creada', 'La familia se ha creado.');
            this.closeModal();
            this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); });
          }
        }
      },
      error: (e) => { this.modalError.set(apiErrorMessage(e, 'Error.')); this.saving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar la familia.')); },
    });
  }

  private createPendingMiembros(familiaId: number, pending: Partial<Miembro>[], closeAfter = false) {
    let created = 0;
    let errors = 0;
    const total = pending.length;
    const refreshAndClose = () => {
      this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); });
      if (closeAfter) {
        this.closeModal();
      } else {
        this.loadEditingMiembros(familiaId);
      }
    };
    pending.forEach((m) => {
      this.miembSvc.create({ ...m, familiaId }).subscribe({
        next: () => {
          created++;
          if (created + errors === total) {
            this.pendingMiembros.set([]);
            if (errors > 0) {
              this.notify.success('Familia creada', `Se crearon ${created} de ${total} miembros.`);
            } else {
              this.notify.success('Familia y miembros creados', 'La familia y todos sus miembros se han registrado.');
            }
            refreshAndClose();
          }
        },
        error: () => {
          errors++;
          if (created + errors === total) {
            this.pendingMiembros.set([]);
            this.notify.success('Familia creada', `Se crearon ${created} de ${total} miembros.`);
            refreshAndClose();
          }
        },
      });
    });
  }

  async deleteFamilia(f: Familia) {
    const confirmed = await this.notify.confirm('¿Eliminar familia?', `Se eliminará "${f.nombre}" y todos sus miembros asociados.`);
    if (!confirmed) return;
    this.famSvc.delete(f.id!).subscribe({
      next: () => { this.notify.success('Familia eliminada'); this.famSvc.getAll().subscribe((r) => { this.familias.set(r.data); }); },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }

}

