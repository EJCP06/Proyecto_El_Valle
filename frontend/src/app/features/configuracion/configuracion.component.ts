import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { LucideAngularModule, Pencil, Trash2, Power, RotateCcw, ArrowLeft } from 'lucide-angular';
import { CatalogoService, CatalogoItem, CatalogoDefinicion, CatalogoNombre } from '../../core/services/catalogo.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaCeldaDirective,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';
import {
  CampoFormulario,
  ModalFormularioComponent,
} from '../../shared/components/modal-formulario/modal-formulario.component';

@Component({
  selector: 'app-configuracion',
  standalone: true,
  imports: [
    FormsModule,
    CommonModule,
    RouterLink,
    LucideAngularModule,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
    ModalFormularioComponent,
  ],
  templateUrl: './configuracion.component.html',
})
export class ConfiguracionComponent implements OnInit, OnDestroy {
  private catSvc = inject(CatalogoService);
  private notify = inject(NotificationService);
  private route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  private sub?: Subscription;

  seccion = signal('parentescos');
  definicionActual = signal<CatalogoDefinicion | null>(null);

  readonly Pencil = Pencil;
  readonly Trash2 = Trash2;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;
  readonly ArrowLeft = ArrowLeft;

  readonly columnas: ColumnaTabla<CatalogoItem>[] = [
    { clave: 'nombre', titulo: 'Nombre', claseCelda: 'font-bold text-slate-800 dark:text-white' },
    { clave: 'activo', titulo: 'Estado', tipo: 'estado' },
  ];

  get esPreguntasSeguridad(): boolean {
    return this.seccion() === 'preguntas-seguridad';
  }

  get camposFormulario(): CampoFormulario<{ nombre: string }>[] {
    return [
      {
        clave: 'nombre',
        etiqueta: this.esPreguntasSeguridad ? 'Pregunta' : 'Nombre',
        requerido: true,
        placeholder: this.esPreguntasSeguridad
          ? 'Escribe la nueva pregunta de seguridad...'
          : 'Nombre del nuevo elemento',
        maxlength: 150,
      },
    ];
  }

  get textoBotonCrear(): string {
    if (!this.canCreateCatalogo()) return '';
    const map: Record<string, string> = {
      parentescos: '+ Nuevo parentesco',
      'estados-civiles': '+ Nuevo estado civil',
      'niveles-educativos': '+ Nuevo nivel educativo',
      ocupaciones: '+ Nueva ocupación',
      'tipos-vivienda': '+ Nuevo tipo de vivienda',
      'tipos-discapacidad': '+ Nuevo tipo de discapacidad',
      'preguntas-seguridad': '+ Nueva pregunta',
    };
    return map[this.seccion()] || '+ Nuevo elemento';
  }

  get tituloModal(): string {
    const singular: Record<string, { nuevo: string; editar: string }> = {
      parentescos: { nuevo: 'Nuevo parentesco', editar: 'Editar parentesco' },
      'estados-civiles': { nuevo: 'Nuevo estado civil', editar: 'Editar estado civil' },
      'niveles-educativos': { nuevo: 'Nuevo nivel educativo', editar: 'Editar nivel educativo' },
      ocupaciones: { nuevo: 'Nueva ocupación', editar: 'Editar ocupación' },
      'tipos-vivienda': { nuevo: 'Nuevo tipo de vivienda', editar: 'Editar tipo de vivienda' },
      'tipos-discapacidad': { nuevo: 'Nuevo tipo de discapacidad', editar: 'Editar tipo de discapacidad' },
      'preguntas-seguridad': { nuevo: 'Nueva pregunta', editar: 'Editar pregunta' },
    };
    const cfg = singular[this.seccion()] || { nuevo: 'Nuevo elemento', editar: 'Editar elemento' };
    return this.editingId() ? cfg.editar : cfg.nuevo;
  }

  catalogoItems = signal<CatalogoItem[]>([]);
  loadingCatalogo = signal(false);
  mostrarDesactivados = signal(false);
  showForm = signal(false);
  saving = signal(false);
  editingId = signal<number | null>(null);

  searchQuery = '';
  form: { nombre: string } = { nombre: '' };

  get catalogoFiltrados(): CatalogoItem[] {
    const verDesactivados = this.mostrarDesactivados();
    const q = (this.searchQuery || '').trim().toLowerCase();
    return this.catalogoItems().filter((i) => {
      if (verDesactivados ? i.activo !== false : i.activo === false) return false;
      if (!q) return true;
      return (i.nombre || '').toLowerCase().includes(q);
    });
  }

  toggleMostrarDesactivados() {
    this.mostrarDesactivados.update((v) => !v);
  }

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  subtituloSeccion(): string {
    if (this.seccion() === 'preguntas-seguridad') {
      return 'Define las preguntas de seguridad disponibles para recuperar la contraseña de los usuarios.';
    }
    return this.definicionActual()?.descripcion || 'Administra los elementos de este catálogo.';
  }

  tituloCatalogo(): string {
    const defNombre = this.definicionActual()?.nombre;
    if (defNombre) return defNombre;
    const map: Record<string, string> = {
      parentescos: 'Parentescos',
      'estados-civiles': 'Estados Civiles',
      'niveles-educativos': 'Niveles Educativos',
      ocupaciones: 'Ocupaciones',
      'tipos-vivienda': 'Tipos de Vivienda',
      'tipos-discapacidad': 'Tipos de Discapacidad',
      'preguntas-seguridad': 'Preguntas de Seguridad',
    };
    return map[this.seccion()] || 'Catálogo';
  }

  ngOnInit() {
    this.sub = this.route.params.subscribe((params) => {
      const esRutaPreguntas = this.route.snapshot.routeConfig?.path === 'preguntas-seguridad';
      const slug = params['seccion'] || (esRutaPreguntas ? 'preguntas-seguridad' : 'parentescos');
      this.seccion.set(slug);
      this.definicionActual.set(null);
      this.searchQuery = '';
      this.catSvc.obtenerDefinicion(slug).subscribe({
        next: (r) => this.definicionActual.set(r.data ?? null),
        error: () => this.definicionActual.set(null),
      });
      this.loadCatalogo();
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  loadCatalogo() {
    const catalogo = this.seccion() as CatalogoNombre;
    this.loadingCatalogo.set(true);
    this.catSvc.getAll(catalogo).subscribe({
      next: (r) => {
        this.catalogoItems.set(r.data);
        this.loadingCatalogo.set(false);
      },
      error: () => this.loadingCatalogo.set(false),
    });
  }

  private get moduloPermiso(): string {
    return this.esPreguntasSeguridad ? 'preguntas_seguridad' : 'catalogos';
  }

  canCreateCatalogo(): boolean {
    return this.auth.hasPermission(this.moduloPermiso, 'crear');
  }

  canEditCatalogo(): boolean {
    return this.auth.hasPermission(this.moduloPermiso, 'editar');
  }

  canDeactivateCatalogo(): boolean {
    return this.auth.hasPermission(this.moduloPermiso, 'desactivar');
  }

  canReactivateCatalogo(): boolean {
    return this.auth.hasPermission(this.moduloPermiso, 'reactivar');
  }

  canDeleteCatalogo(): boolean {
    return this.auth.hasPermission(this.moduloPermiso, 'eliminar');
  }

  openCreate() {
    this.form = { nombre: '' };
    this.editingId.set(null);
    this.showForm.set(true);
  }

  openEdit(item: CatalogoItem) {
    this.form = { nombre: item.nombre };
    this.editingId.set(item.id);
    this.showForm.set(true);
  }

  cancelNew() {
    this.showForm.set(false);
    this.editingId.set(null);
    this.saving.set(false);
    this.form = { nombre: '' };
  }

  save() {
    const nombre = (this.form.nombre || '').trim();
    if (!nombre) return;
    this.saving.set(true);
    const id = this.editingId();
    const obs = id
      ? this.catSvc.update(this.seccion() as CatalogoNombre, id, { nombre })
      : this.catSvc.create(this.seccion() as CatalogoNombre, nombre);

    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.showForm.set(false);
        this.editingId.set(null);
        this.notify.success(id ? 'Elemento actualizado' : 'Elemento agregado');
        this.loadCatalogo();
      },
      error: (e) => {
        this.saving.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'Error al guardar.'));
      },
    });
  }

  async toggleActivo(item: CatalogoItem) {
    const nuevoEstado = !item.activo;
    const confirmed = await this.confirm.ask({
      tone: nuevoEstado ? 'info' : 'warning',
      titulo: nuevoEstado ? 'Reactivar elemento' : 'Desactivar elemento',
      mensaje: nuevoEstado
        ? `"${item.nombre}" volverá a aparecer en los selectores del sistema.`
        : `"${item.nombre}" dejará de aparecer en los selectores del sistema.`,
      resaltado: item.nombre,
      confirmarTexto: nuevoEstado ? 'Reactivar' : 'Desactivar',
    });
    if (!confirmed) return;
    this.catSvc.update(this.seccion() as CatalogoNombre, item.id, { activo: nuevoEstado }).subscribe({
      next: () => {
        this.notify.success(nuevoEstado ? 'Elemento reactivado' : 'Elemento desactivado');
        this.loadCatalogo();
      },
      error: (e) => {
        this.notify.error('Error', apiErrorMessage(e, 'Error al actualizar.'));
      },
    });
  }

  async deleteItem(item: CatalogoItem) {
    const confirmed = await this.confirm.ask({
      tone: 'danger',
      titulo: 'Eliminar elemento',
      mensaje: `Se eliminará "${item.nombre}" de forma permanente.`,
      resaltado: item.nombre,
      confirmarTexto: 'Eliminar',
    });
    if (!confirmed) return;
    this.catSvc.delete(this.seccion() as CatalogoNombre, item.id).subscribe({
      next: () => {
        this.notify.success('Elemento eliminado');
        this.loadCatalogo();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }
}
