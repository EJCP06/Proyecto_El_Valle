import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, BookOpen, Eye, Edit2, Power, RotateCcw, Trash2, GripVertical } from 'lucide-angular';
import { apiErrorMessage } from '../../core/utils/http-error';
import {
  CatalogoDefinicion,
  CatalogoElementoInput,
  CatalogoService,
} from '../../core/services/catalogo.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { PaginatePipe } from '../../shared/pipes/paginate.pipe';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';

@Component({
  selector: 'app-catalogos-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    PaginationComponent,
    PaginatePipe,
    CabeceraPaginaComponent,
  ],
  templateUrl: './catalogos-list.component.html',
})
export class CatalogosListComponent implements OnInit {
  private readonly catSvc = inject(CatalogoService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);

  readonly BookOpen = BookOpen;
  readonly Eye = Eye;
  readonly Edit2 = Edit2;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;
  readonly Trash2 = Trash2;
  readonly GripVertical = GripVertical;

  pageSize = 6;
  currentPage = 1;

  catalogos = signal<CatalogoDefinicion[]>([]);
  loading = signal(true);
  mostrarDesactivados = signal(false);

  searchQuery = '';
  searchFilter = 'todo';

  // Builder Modal (Crear / Editar)
  showBuilderModal = signal(false);
  builderEditingId = signal<number | null>(null);
  builderSaving = signal(false);
  builderError = signal('');
  builderTitulo = '';
  builderDescripcion = '';
  builderActivo = signal(true);
  builderElementos = signal<CatalogoElementoInput[]>([]);
  dragArmedIndex = signal<number | null>(null);
  draggingElementoIndex = signal<number | null>(null);
  dragOverElementoIndex = signal<number | null>(null);

  // View Modal (Observación)
  showViewModal = signal(false);
  viewCatalogo = signal<CatalogoDefinicion | null>(null);

  readonly filtros: FiltroCabecera[] = [
    {
      clave: 'campo',
      etiqueta: 'Buscar por',
      valor: () => this.searchFilter,
      opciones: [
        { valor: 'todo', etiqueta: 'Todos' },
        { valor: 'nombre', etiqueta: 'Nombre' },
        { valor: 'descripcion', etiqueta: 'Descripción' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
        this.currentPage = 1;
      },
    },
  ];

  get catalogosFiltrados(): CatalogoDefinicion[] {
    const verDesactivados = this.mostrarDesactivados();
    const q = (this.searchQuery || '').trim().toLowerCase();
    return this.catalogos().filter((c) => {
      if (verDesactivados ? c.activo !== false : c.activo === false) return false;
      if (!q) return true;
      const matchNombre = (c.nombre || '').toLowerCase().includes(q);
      const matchDesc = (c.descripcion || '').toLowerCase().includes(q);
      if (this.searchFilter === 'nombre') return matchNombre;
      if (this.searchFilter === 'descripcion') return matchDesc;
      return matchNombre || matchDesc;
    });
  }

  canCreate(): boolean {
    return this.auth.hasPermission('catalogos', 'crear');
  }

  canEdit(): boolean {
    return this.auth.hasPermission('catalogos', 'editar');
  }

  canDeactivate(): boolean {
    return this.auth.hasPermission('catalogos', 'desactivar');
  }

  canReactivate(): boolean {
    return this.auth.hasPermission('catalogos', 'reactivar');
  }

  canDelete(): boolean {
    return this.auth.hasPermission('catalogos', 'eliminar');
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.catSvc.listarDefiniciones().subscribe({
      next: (r) => {
        this.catalogos.set(r.data ?? []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  toggleMostrarDesactivados(): void {
    this.mostrarDesactivados.update((v) => !v);
    this.currentPage = 1;
  }

  onSearchChange(value: string | undefined): void {
    this.searchQuery = value || '';
    this.currentPage = 1;
  }

  // ── Builder Modal ──────────────────────────────────────────────────────

  openBuilderModal(c?: CatalogoDefinicion): void {
    this.builderError.set('');
    if (c) {
      this.builderEditingId.set(c.id);
      this.builderTitulo = c.nombre;
      this.builderDescripcion = c.descripcion ?? '';
      this.builderActivo.set(c.activo ?? true);
      this.builderElementos.set([]);
      this.showBuilderModal.set(true);
      this.catSvc.obtenerDefinicionPorId(c.id).subscribe({
        next: (r) => {
          const items = (r.data?.elementos ?? []).map((el) => ({
            id: el.id,
            uid: `el-${el.id}`,
            nombre: el.nombre,
          }));
          this.builderElementos.set(items);
        },
        error: () => {},
      });
    } else {
      this.builderEditingId.set(null);
      this.builderTitulo = '';
      this.builderDescripcion = '';
      this.builderActivo.set(true);
      this.builderElementos.set([]);
      this.showBuilderModal.set(true);
    }
  }

  closeBuilderModal(): void {
    this.showBuilderModal.set(false);
    this.builderSaving.set(false);
    this.builderError.set('');
  }

  addElemento(): void {
    this.builderElementos.update((list) => [
      ...list,
      { uid: crypto.randomUUID(), nombre: '' },
    ]);
  }

  removeElemento(index: number): void {
    this.builderElementos.update((list) => list.filter((_, i) => i !== index));
  }

  onElementoDragStart(index: number, event: DragEvent): void {
    this.draggingElementoIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onElementoDragOver(index: number, event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.draggingElementoIndex() !== null && this.dragOverElementoIndex() !== index) {
      this.dragOverElementoIndex.set(index);
    }
  }

  onElementoDrop(targetIndex: number, event: DragEvent): void {
    event.preventDefault();
    const fromIndex = this.draggingElementoIndex();
    if (fromIndex !== null && fromIndex !== targetIndex) {
      this.builderElementos.update((list) => {
        const next = [...list];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(targetIndex, 0, moved);
        return next;
      });
    }
    this.onElementoDragEnd();
  }

  onElementoDragEnd(): void {
    this.dragArmedIndex.set(null);
    this.draggingElementoIndex.set(null);
    this.dragOverElementoIndex.set(null);
  }

  saveBuilder(): void {
    if (!this.builderTitulo.trim()) {
      this.builderError.set('El título del catálogo es requerido.');
      return;
    }
    const elementos = this.builderElementos();
    if (elementos.some((el) => !el.nombre?.trim())) {
      this.builderError.set('Todos los elementos agregados deben tener un nombre.');
      return;
    }

    this.builderSaving.set(true);
    this.builderError.set('');

    const payload = {
      nombre: this.builderTitulo.trim(),
      descripcion: this.builderDescripcion.trim(),
      activo: this.builderActivo(),
      elementos: elementos.map((el) => ({
        ...(el.id ? { id: el.id } : {}),
        nombre: el.nombre.trim(),
      })),
    };

    const id = this.builderEditingId();
    const obs = id
      ? this.catSvc.actualizarDefinicion(id, payload)
      : this.catSvc.crearDefinicion(payload);

    obs.subscribe({
      next: () => {
        this.builderSaving.set(false);
        this.closeBuilderModal();
        this.notify.success(
          id ? 'Catálogo actualizado' : 'Catálogo creado',
          'Los cambios se han guardado correctamente.',
        );
        this.load();
      },
      error: (e) => {
        this.builderSaving.set(false);
        this.builderError.set(apiErrorMessage(e, 'No se pudo guardar el catálogo.'));
      },
    });
  }

  // ── View Modal ─────────────────────────────────────────────────────────

  openView(c: CatalogoDefinicion): void {
    this.viewCatalogo.set(c);
    this.showViewModal.set(true);
    this.catSvc.obtenerDefinicionPorId(c.id).subscribe({
      next: (r) => this.viewCatalogo.set(r.data),
      error: () => {},
    });
  }

  closeViewModal(): void {
    this.showViewModal.set(false);
    this.viewCatalogo.set(null);
  }

  // ── Estado y Eliminación ───────────────────────────────────────────────

  async toggleActivo(c: CatalogoDefinicion): Promise<void> {
    const desactivar = c.activo;
    const ok = await this.confirm.ask({
      titulo: desactivar ? '¿Desactivar catálogo?' : '¿Reactivar catálogo?',
      mensaje: desactivar
        ? `El catálogo "${c.nombre}" pasará a la lista de desactivados.`
        : `El catálogo "${c.nombre}" volverá a estar activo.`,
      confirmarTexto: desactivar ? 'Desactivar' : 'Reactivar',
      tone: desactivar ? 'warning' : 'info',
    });
    if (!ok) return;

    this.catSvc.actualizarDefinicion(c.id, { activo: !c.activo }).subscribe({
      next: () => {
        this.notify.success(
          desactivar ? 'Catálogo desactivado' : 'Catálogo reactivado',
          'El estado se ha actualizado.',
        );
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'No se pudo cambiar el estado.')),
    });
  }

  async deleteCatalogo(c: CatalogoDefinicion): Promise<void> {
    const ok = await this.confirm.ask({
      titulo: '¿Eliminar catálogo?',
      mensaje: `Se eliminará "${c.nombre}" y no se podrá deshacer.`,
      confirmarTexto: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;

    this.catSvc.eliminarDefinicion(c.id).subscribe({
      next: () => {
        this.notify.success('Catálogo eliminado', 'El catálogo se ha eliminado correctamente.');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'No se pudo eliminar el catálogo.')),
    });
  }
}
