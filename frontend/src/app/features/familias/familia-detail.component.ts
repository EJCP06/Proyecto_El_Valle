import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { FamiliasService } from '../../core/services/familias.service';
import { MiembrosService } from '../../core/services/miembros.service';
import { CatalogoService, CatalogoItem, CatalogoDefinicion } from '../../core/services/catalogo.service';
import { FormulariosService } from '../../core/services/formularios.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { Familia, Miembro, FormularioAsignacionFamilia } from '../../core/models/usuario.model';
import { LucideAngularModule, Edit2, Trash2, ChevronDown, CheckCircle2, CreditCard } from 'lucide-angular';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { DatePickerComponent } from '../../shared/components/date-picker/date-picker.component';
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
  selector: 'app-familia-detail',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    LucideAngularModule,
    AutocompleteSelectComponent,
    DatePickerComponent,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
  ],
  templateUrl: './familia-detail.component.html'
})
export class FamiliaDetailComponent implements OnInit {
  readonly Edit2 = Edit2;
  readonly Trash2 = Trash2;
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

  private svc     = inject(FamiliasService);
  private miembSvc = inject(MiembrosService);
  private catSvc  = inject(CatalogoService);
  private formSvc = inject(FormulariosService);
  private auth    = inject(AuthService);
  private route   = inject(ActivatedRoute);
  private router  = inject(Router);
  private notify  = inject(NotificationService);

  readonly isAdmin = this.auth.isAdmin;
  readonly isVocero = this.auth.isVocero;

  canResponderFormularios(): boolean {
    return this.auth.hasPermission('familias', 'responder');
  }

  readonly columnas: ColumnaTabla<Miembro>[] = [
    { clave: 'nombre', titulo: 'Nombres', valor: (m) => m.nombre || '---' },
    { clave: 'apellido', titulo: 'Apellidos', valor: (m) => m.apellido || '---' },
    { clave: 'cedula', titulo: 'Cédula', valor: (m) => m.cedula || '---' },
    { clave: 'telefono', titulo: 'Teléfono', valor: (m) => m.telefono || '---' },
    { clave: 'jefeFamilia', titulo: 'Rol' },
  ];

  familia = signal<Familia | null>(null);
  loading = signal(true);
  familiaId = 0;

  parentescos       = signal<CatalogoItem[]>([]);
  estadosCiviles    = signal<CatalogoItem[]>([]);
  nivelesEducativos = signal<CatalogoItem[]>([]);
  ocupaciones       = signal<CatalogoItem[]>([]);
  catalogosDinamicos = signal<CatalogoDefinicion[]>([]);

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
        { valor: 'cedula', etiqueta: 'Cédula' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
      },
    },
  ];

  get miembrosFiltrados(): Miembro[] {
    return (this.familia()?.miembros ?? []).filter(m => {
      const q = (this.searchQuery || '').trim().toLowerCase();
      if (!q) return true;
      const matchNombre = (m.nombre + ' ' + (m.apellido || '')).toLowerCase().includes(q);
      const matchCedula = (m.cedula || '').toLowerCase().includes(q);
      if (this.searchFilter === 'nombre') return matchNombre;
      if (this.searchFilter === 'cedula') return matchCedula;
      return matchNombre || matchCedula;
    });
  }

  // Miembro modal
  showMiembroModal  = signal(false);
  miembroEditingId  = signal<number | null>(null);
  miembroSaving     = signal(false);
  miembroError      = signal('');
  miembroForm: Partial<Miembro> = { nombre: '', apellido: '', cedula: '', jefeFamilia: false };

  // Familia edit modal
  showFamiliaModal = signal(false);
  familiaSaving    = signal(false);
  familiaError     = signal('');
  familiaForm: Partial<Familia> = { nombre: '', direccion: '' };

  // Formularios asignados
  formulariosAsignados = signal<FormularioAsignacionFamilia[]>([]);

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.familiaId = +id;

    this.catSvc.getActive('parentescos').subscribe((r) => this.parentescos.set(r.data));
    this.catSvc.getActive('estados-civiles').subscribe((r) => this.estadosCiviles.set(r.data));
    this.catSvc.getActive('niveles-educativos').subscribe((r) => this.nivelesEducativos.set(r.data));
    this.catSvc.getActive('ocupaciones').subscribe((r) => this.ocupaciones.set(r.data));
    this.cargarCatalogosDinamicos();

    this.loadFamilia();
    this.loadFormularios();
  }

  private loadFamilia() {
    this.svc.getById(this.familiaId).subscribe({
      next: (r) => { this.familia.set(r.data); this.loading.set(false); },
      error: ()  => this.loading.set(false),
    });
  }

  private loadFormularios() {
    this.formSvc.getByFamilia(this.familiaId).subscribe({
      next: (r) => this.formulariosAsignados.set(r.data),
      error: () => {},
    });
  }

  openEditFamilia() {
    const f = this.familia();
    if (!f) return;
    this.familiaForm = { nombre: f.nombre, direccion: f.direccion, consejoId: f.consejoId };
    this.familiaError.set('');
    this.showFamiliaModal.set(true);
  }

  closeFamiliaModal() {
    this.showFamiliaModal.set(false);
    this.familiaSaving.set(false);
    this.familiaError.set('');
  }

  saveFamilia() {
    const campos = [
      { label: 'Nombre', value: this.familiaForm.nombre },
      { label: 'Dirección', value: this.familiaForm.direccion },
    ];
    const faltantes = campos.filter(c => !c.value?.trim?.()).map(c => c.label);
    if (faltantes.length > 0) {
      this.notify.warning('Campos obligatorios', 'Faltan algunos campos obligatorios');
      return;
    }
    this.familiaSaving.set(true);
    this.familiaError.set('');
    this.svc.update(this.familiaId, this.familiaForm).subscribe({
      next: () => {
        this.familiaSaving.set(false);
        this.notify.success('Familia actualizada', 'La familia se ha guardado correctamente.');
        this.closeFamiliaModal();
        this.loadFamilia();
      },
      error: (e) => { this.familiaError.set(apiErrorMessage(e, 'Error.')); this.familiaSaving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar la familia.')); },
    });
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

  openMiembroModal(m?: Miembro) {
    this.cargarCatalogosDinamicos();
    this.showMiembroTipoDocDropdown.set(false);
    if (m) {
      this.miembroForm = { ...m, datosExtra: { ...(m.datosExtra || {}) } };
      this.separarCedulaMiembro(m.cedula);
      this.miembroEditingId.set(m.id!);
    } else {
      this.miembroForm = { nombre: '', apellido: '', cedula: '', jefeFamilia: false, familiaId: this.familiaId, datosExtra: {} };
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

  sexoOptions: { value: string; label: string }[] = [
    { value: 'M', label: 'Masculino' },
    { value: 'F', label: 'Femenino' },
  ];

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
      this.notify.warning('Campos obligatorios', 'Faltan algunos campos obligatorios');
      return;
    }
    this.miembroSaving.set(true);
    this.miembroError.set('');
    const id = this.miembroEditingId();
    const obs = id ? this.miembSvc.update(id, this.miembroForm) : this.miembSvc.create(this.miembroForm);
    obs.subscribe({
      next: () => {
        this.miembroSaving.set(false);
        this.notify.success(id ? 'Miembro actualizado' : 'Miembro creado', 'Los datos del miembro se han guardado.');
        this.closeMiembroModal();
        this.loadFamilia();
      },
      error: (e) => { this.miembroError.set(apiErrorMessage(e, 'Error.')); this.miembroSaving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar el miembro.')); },
    });
  }

  async deleteMiembro(m: Miembro) {
    const confirmed = await this.notify.confirm('¿Eliminar miembro?', `Se eliminará a "${m.nombre} ${m.apellido}" del núcleo familiar.`);
    if (!confirmed) return;
    this.miembSvc.delete(m.id!).subscribe({
      next: () => { this.notify.success('Miembro eliminado'); this.loadFamilia(); },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }

  responderFormulario(fa: FormularioAsignacionFamilia) {
    if (!this.isVocero()) return;
    if (fa.asignaciones.length > 0) {
      const a = fa.asignaciones[0];
      this.router.navigate(['/app/formularios', a.id, 'responder'], { queryParams: { familia: this.familiaId } });
    }
  }
}

