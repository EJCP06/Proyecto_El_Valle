import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Eye, Edit2, Trash2, Power, RotateCcw, Building2, CreditCard, Phone, MapPin, Map, Globe, Mail } from 'lucide-angular';
import { ConsejosService } from '../../core/services/consejos.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { ConsejoComunal } from '../../core/models/usuario.model';
import { ConfirmService } from '../../shared/services/confirm.service';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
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
  selector: 'app-consejo-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
    ModalFormularioComponent,
  ],
  templateUrl: './consejo-list.component.html',
})
export class ConsejoListComponent implements OnInit {
  readonly Eye = Eye;
  readonly Edit2 = Edit2;
  readonly Trash2 = Trash2;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;
  readonly Building2 = Building2;
  readonly CreditCard = CreditCard;
  readonly Phone = Phone;
  readonly MapPin = MapPin;
  readonly Map = Map;
  readonly Globe = Globe;
  readonly Mail = Mail;

  private svc = inject(ConsejosService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);
  private confirm = inject(ConfirmService);

  readonly columnas: ColumnaTabla<ConsejoComunal>[] = [
    { clave: 'nombre', titulo: 'Nombre' },
    { clave: 'rif', titulo: 'RIF' },
    { clave: 'direccion', titulo: 'Dirección' },
    { clave: 'parroquia', titulo: 'Parroquia' },
    { clave: 'activo', titulo: 'Estado', tipo: 'estado' },
  ];

  readonly camposFormulario: CampoFormulario<Partial<ConsejoComunal>>[] = [
    {
      clave: 'nombre',
      etiqueta: 'Nombre del consejo',
      requerido: true,
      placeholder: 'Ej: Consejo Comunal Patria Querida',
      colSpan: 2,
    },
    { clave: 'rif', etiqueta: 'RIF', requerido: true, placeholder: 'J-12345678-9' },
    { clave: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', placeholder: 'Ej: 0212-5555555' },
    {
      clave: 'direccion',
      etiqueta: 'Dirección detallada',
      requerido: true,
      placeholder: 'Ej: Calle Principal Sector 3, casa N-12',
      colSpan: 2,
    },
    { clave: 'parroquia', etiqueta: 'Parroquia', requerido: true, placeholder: 'Ej: El Valle' },
    { clave: 'municipio', etiqueta: 'Municipio', requerido: true, placeholder: 'Ej: Libertador' },
    { clave: 'estado', etiqueta: 'Estado', requerido: true, placeholder: 'Ej: Distrito Capital' },
    { clave: 'email', etiqueta: 'Email institucional', tipo: 'email', placeholder: 'ejemplo@consejo.com' },
    { clave: 'activo', etiqueta: 'Estado del consejo', tipo: 'checkbox', colSpan: 2 },
  ];

  readonly filtros: FiltroCabecera[] = [
    {
      clave: 'campo',
      etiqueta: 'Buscar por',
      valor: () => this.searchFilter,
      opciones: [
        { valor: 'todo', etiqueta: 'Todos' },
        { valor: 'nombre', etiqueta: 'Nombre' },
        { valor: 'rif', etiqueta: 'RIF' },
        { valor: 'parroquia', etiqueta: 'Parroquia' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
      },
    },
  ];

  consejos = signal<ConsejoComunal[]>([]);
  loading = signal(true);

  searchQuery = '';
  searchFilter = 'todo';

  showModal = signal(false);
  editingId = signal<number | null>(null);
  saving = signal(false);

  showViewModal = signal(false);
  viewConsejo = signal<ConsejoComunal | null>(null);

  form: Partial<ConsejoComunal> = {
    nombre: '',
    rif: '',
    direccion: '',
    parroquia: '',
    municipio: '',
    estado: '',
    telefono: '',
    email: '',
    activo: true,
  };

  mostrarDesactivados = signal(false);

  toggleMostrarDesactivados() {
    this.mostrarDesactivados.update((v) => !v);
  }

  get consejosFiltrados(): ConsejoComunal[] {
    return this.consejos().filter((c) => {
      if (!this.mostrarDesactivados() && c.activo === false) return false;
      const q = (this.searchQuery || '').trim().toLowerCase();
      if (!q) return true;
      const matchNombre = (c.nombre || '').toLowerCase().includes(q);
      const matchRif = (c.rif || '').toLowerCase().includes(q);
      const matchParroquia = (c.parroquia || '').toLowerCase().includes(q);
      if (this.searchFilter === 'nombre') return matchNombre;
      if (this.searchFilter === 'rif') return matchRif;
      if (this.searchFilter === 'parroquia') return matchParroquia;
      return matchNombre || matchRif || matchParroquia;
    });
  }

  canObserveCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'observacion') || this.auth.hasPermission('consejos', 'ver');
  }

  canCreateCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'crear');
  }

  canEditCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'editar');
  }

  canDeactivateCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'desactivar');
  }

  canReactivateCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'reactivar');
  }

  canDeleteCouncil(): boolean {
    return this.auth.hasPermission('consejos', 'eliminar');
  }

  ngOnInit() {
    this.load();
  }

  private load() {
    this.loading.set(true);
    this.svc.getAll().subscribe({
      next: (r) => {
        this.consejos.set(r.data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  openModal() {
    this.form = {
      nombre: '',
      rif: '',
      direccion: '',
      parroquia: '',
      municipio: '',
      estado: '',
      telefono: '',
      email: '',
      activo: true,
    };
    this.editingId.set(null);
    this.showModal.set(true);
  }

  openEdit(c: ConsejoComunal) {
    this.form = { ...c };
    this.editingId.set(c.id!);
    this.showModal.set(true);
  }

  closeModal() {
    this.showModal.set(false);
    this.saving.set(false);
  }

  openView(c: ConsejoComunal) {
    this.viewConsejo.set(c);
    this.showViewModal.set(true);
  }

  closeViewModal() {
    this.showViewModal.set(false);
    this.viewConsejo.set(null);
  }

  async toggleActivoConsejo(c: ConsejoComunal) {
    const activar = c.activo === false;
    const ok = await this.confirm.ask({
      tone: activar ? 'success' : 'warning',
      titulo: activar ? 'Reactivar consejo' : 'Desactivar consejo',
      mensaje: activar
        ? `Se reactivará el consejo comunal "${c.nombre}".`
        : `Se desactivará el consejo comunal "${c.nombre}". Podrás volver a activarlo desde "Mostrar desactivados".`,
      resaltado: c.nombre,
      confirmarTexto: activar ? 'Reactivar' : 'Desactivar',
    });
    if (!ok) return;
    this.svc.update(c.id!, { activo: activar }).subscribe({
      next: () => {
        this.notify.success(
          activar ? 'Consejo reactivado' : 'Consejo desactivado',
          `"${c.nombre}" ahora está ${activar ? 'activo' : 'inactivo'}.`,
        );
        this.load();
      },
      error: (e) => {
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo cambiar el estado del consejo.'));
      },
    });
  }

  save() {
    const campos = [
      { label: 'Nombre', value: this.form.nombre },
      { label: 'RIF', value: this.form.rif },
      { label: 'Dirección', value: this.form.direccion },
      { label: 'Parroquia', value: this.form.parroquia },
      { label: 'Estado', value: this.form.estado },
    ];
    const faltantes = campos.filter((c) => !c.value?.trim()).map((c) => c.label);
    if (faltantes.length > 0) {
      this.notify.warning('Campos obligatorios', 'Faltan algunos campos obligatorios por llenar');
      return;
    }

    this.saving.set(true);
    const id = this.editingId();
    const obs = id ? this.svc.update(id, this.form) : this.svc.create(this.form);

    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success(id ? 'Consejo actualizado' : 'Consejo creado', 'El consejo comunal se ha guardado correctamente.');
        this.closeModal();
        this.load();
      },
      error: (e) => {
        this.saving.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'Error al guardar el consejo.'));
      },
    });
  }

  async deleteConsejo(c: ConsejoComunal) {
    const confirmed = await this.confirm.ask({
      tone: 'danger',
      titulo: 'Eliminar consejo',
      mensaje: `Se eliminará "${c.nombre}" y toda su información asociada.`,
      resaltado: c.nombre,
      confirmarTexto: 'Eliminar',
    });
    if (!confirmed) return;
    this.svc.delete(c.id!).subscribe({
      next: () => {
        this.notify.success('Consejo eliminado');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar.')),
    });
  }
}
