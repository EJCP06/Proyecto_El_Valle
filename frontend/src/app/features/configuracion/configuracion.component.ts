import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LucideAngularModule, Pencil, Trash2 } from 'lucide-angular';
import { CatalogoService, CatalogoItem, CatalogoNombre } from '../../core/services/catalogo.service';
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

  readonly Pencil = Pencil;
  readonly Trash2 = Trash2;

  readonly columnas: ColumnaTabla<CatalogoItem>[] = [
    { clave: 'nombre', titulo: 'Nombre', claseCelda: 'font-bold text-slate-800 dark:text-white' },
    { clave: 'activo', titulo: 'Estado', tipo: 'estado' },
  ];

  readonly camposFormulario: CampoFormulario<{ nombre: string }>[] = [
    {
      clave: 'nombre',
      etiqueta: 'Nombre',
      requerido: true,
      placeholder: 'Nombre del nuevo elemento',
      maxlength: 150,
    },
  ];

  catalogoItems = signal<CatalogoItem[]>([]);
  loadingCatalogo = signal(false);
  showForm = signal(false);
  saving = signal(false);
  editingId = signal<number | null>(null);

  searchQuery = '';
  form: { nombre: string } = { nombre: '' };

  get catalogoFiltrados(): CatalogoItem[] {
    const q = (this.searchQuery || '').trim().toLowerCase();
    if (!q) return this.catalogoItems();
    return this.catalogoItems().filter((i) => (i.nombre || '').toLowerCase().includes(q));
  }

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  subtituloSeccion(): string {
    if (this.seccion() === 'preguntas-seguridad') {
      return 'Define las preguntas de seguridad disponibles para recuperar la contraseña de los usuarios.';
    }
    return 'Administra los catálogos del sistema.';
  }

  tituloCatalogo(): string {
    const map: Record<string, string> = {
      parentescos: 'Parentescos',
      'estados-civiles': 'Estados Civiles',
      'niveles-educativos': 'Niveles Educativos',
      ocupaciones: 'Ocupaciones',
      'tipos-vivienda': 'Tipos de Vivienda',
      'tipos-discapacidad': 'Tipos de Discapacidad',
      'preguntas-seguridad': 'Preguntas de Seguridad',
    };
    return map[this.seccion()] || 'Catálogos';
  }

  ngOnInit() {
    this.sub = this.route.params.subscribe((params) => {
      this.seccion.set(params['seccion'] || 'parentescos');
      this.searchQuery = '';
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

  canManageCatalogos(): boolean {
    return this.auth.isAdmin();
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

  toggleActivo(item: CatalogoItem) {
    const prev = item.activo;
    item.activo = !item.activo;
    this.catSvc.update(this.seccion() as CatalogoNombre, item.id, { activo: item.activo }).subscribe({
      next: () => {},
      error: (e) => {
        item.activo = prev;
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
