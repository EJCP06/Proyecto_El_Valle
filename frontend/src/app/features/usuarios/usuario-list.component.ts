import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UsuariosService } from '../../core/services/usuarios.service';
import { ConsejosService } from '../../core/services/consejos.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogoService, CatalogoItem } from '../../core/services/catalogo.service';
import { Usuario } from '../../core/models/usuario.model';
import {
  LucideAngularModule,
  Eye,
  EyeOff,
  Edit2,
  Trash2,
  Send,
  Power,
  RotateCcw,
  User,
  CreditCard,
  Mail,
  Phone,
  Shield,
  Building2,
  KeyRound,
  Check,
  ChevronDown,
  CheckCircle2,
} from 'lucide-angular';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import {
  CabeceraPaginaComponent,
  FiltroCabecera,
} from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  TablaDinamicaComponent,
  TablaCeldaDirective,
  ColumnaTabla,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

interface UsuarioConsejo {
  id: number;
  nombre: string;
  rif?: string | null;
  activo?: boolean;
  createdAt?: string;
}

interface UsuarioPermiso {
  id: number;
  modulo: string;
  accion: 'ver' | 'crear' | 'editar' | 'eliminar';
}

@Component({
  selector: 'app-usuario-list',
  standalone: true,
  imports: [
    FormsModule,
    LucideAngularModule,
    AutocompleteSelectComponent,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
  ],
  templateUrl: './usuario-list.component.html'
})
export class UsuarioListComponent implements OnInit {
  readonly Eye = Eye;
  readonly EyeOff = EyeOff;
  readonly Edit2 = Edit2;
  readonly Trash2 = Trash2;
  readonly Send = Send;
  readonly Power = Power;
  readonly RotateCcw = RotateCcw;
  readonly User = User;
  readonly CreditCard = CreditCard;
  readonly Mail = Mail;
  readonly Phone = Phone;
  readonly Shield = Shield;
  readonly Building2 = Building2;
  readonly KeyRound = KeyRound;
  readonly Check = Check;
  readonly ChevronDown = ChevronDown;
  readonly CheckCircle2 = CheckCircle2;

  private svc    = inject(UsuariosService);
  private consejosSvc = inject(ConsejosService);
  private notify = inject(NotificationService);
  private confirm = inject(ConfirmService);
  private catSvc = inject(CatalogoService);
  private authSvc = inject(AuthService);

  readonly columnas: ColumnaTabla<Usuario>[] = [
    {
      clave: 'nombres',
      titulo: 'Nombres',
      valor: (u) => {
        const n = (u.nombres || '').trim();
        if (n) return n;
        return (u.nombre || '').trim().split(/\s+/)[0] || '—';
      },
    },
    {
      clave: 'apellidos',
      titulo: 'Apellidos',
      valor: (u) => {
        const a = (u.apellidos || '').trim();
        if (a) return a;
        const parts = (u.nombre || '').trim().split(/\s+/);
        return parts.slice(1).join(' ') || '—';
      },
    },
    {
      clave: 'cedula',
      titulo: 'Cédula/Documento',
      valor: (u) => {
        const ced = (u.cedula || '').trim();
        if (!ced) return '—';
        return u.tipoDocumento ? `${u.tipoDocumento}-${ced}` : ced;
      },
    },
    { clave: 'email', titulo: 'Correo' },
    {
      clave: 'telefono',
      titulo: 'Teléfono',
      valor: (u) => (u.telefono || '').trim() || '—',
    },
    { clave: 'rol', titulo: 'Rol' },
    { clave: 'activo', titulo: 'Estado', tipo: 'estado' },
  ];

  usuarios = signal<Usuario[]>([]);
  loading  = signal(true);
  mostrarDesactivados = signal(false);

  toggleMostrarDesactivados() {
    this.mostrarDesactivados.update((v) => !v);
  }

  canObserveUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'observacion') || this.authSvc.hasPermission('usuarios', 'ver');
  }

  canEditUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'editar');
  }

  canTelegramUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'telegram') || this.authSvc.hasPermission('usuarios', 'editar');
  }

  canDeactivateUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'desactivar');
  }

  canReactivateUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'reactivar');
  }

  canDeleteUser(): boolean {
    return this.authSvc.hasPermission('usuarios', 'eliminar');
  }

  usuarioConsejos = signal<UsuarioConsejo[]>([]);
  usuarioPermisos = signal<UsuarioPermiso[]>([]);
  todosLosConsejos = signal<UsuarioConsejo[]>([]);
  consejosSeleccionados = signal<number[]>([]);

  toggleConsejo(consejoId: number) {
  const actuales = this.consejosSeleccionados();

    if (actuales.includes(consejoId)) {
      this.consejosSeleccionados.set(
        actuales.filter((id) => id !== consejoId)
      );
      return;
    }

    this.consejosSeleccionados.set([
      ...actuales,
      consejoId,
    ]);
  }

  togglePermiso(permisoId: number) {
  const actuales = this.permisosSeleccionados();

    if (actuales.includes(permisoId)) {
      this.permisosSeleccionados.set(
        actuales.filter((id) => id !== permisoId)
      );
      return;
    }

    this.permisosSeleccionados.set([
      ...actuales,
      permisoId,
    ]);
  }

  saveConsejos() {
  const usuario = this.accessUsuario();

    if (!usuario) {
      return;
    }

    this.svc.setUserConsejos(
      usuario.id,
      this.consejosSeleccionados()
    ).subscribe({
      next: (r) => {
        this.usuarioConsejos.set(r.data ?? []);

        this.notify.success(
          'Acceso actualizado',
          'Los consejos comunales fueron actualizados correctamente.'
        );
        this.showAccessModal.set(false);
      },
      error: (e) => {
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudieron actualizar los consejos comunales.')
        );
      },
    });
  }

  savePermisos() {
  const usuario = this.accessUsuario();

    if (!usuario) {
      return;
    }

    this.svc.setUserPermisos(
      usuario.id,
      this.permisosSeleccionados()
    ).subscribe({
      next: (r) => {
        this.usuarioPermisos.set(r.data ?? []);

        this.notify.success(
          'Permisos actualizados',
          'Los permisos del usuario fueron actualizados correctamente.'
        );
      },
      error: (e) => {
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudieron actualizar los permisos del usuario.')
        );
      },
    });
  }

  permisosCatalogo = signal<UsuarioPermiso[]>([]);
  permisosSeleccionados = signal<number[]>([]);

  usuarioAccesoId = signal<number | null>(null);

  searchQuery = '';
  searchFilter = 'todo';

  readonly filtros: FiltroCabecera[] = [
    {
      clave: 'campo',
      etiqueta: 'Buscar por',
      valor: () => this.searchFilter,
      opciones: [
        { valor: 'todo', etiqueta: 'Todos' },
        { valor: 'nombres', etiqueta: 'Nombres' },
        { valor: 'apellidos', etiqueta: 'Apellidos' },
        { valor: 'cedula', etiqueta: 'Cédula/Documento' },
        { valor: 'email', etiqueta: 'Correo' },
        { valor: 'telefono', etiqueta: 'Teléfono' },
        { valor: 'rol', etiqueta: 'Rol' },
      ],
      alCambiar: (valor) => {
        this.searchFilter = valor || 'todo';
      },
    },
  ];

  get usuariosFiltrados(): Usuario[] {
    const verDesactivados = this.mostrarDesactivados();
    return this.usuarios().filter(u => {
      if (verDesactivados ? u.activo !== false : u.activo === false) {
        return false;
      }
      const q = (this.searchQuery || '').trim().toLowerCase();
      if (!q) return true;
      const nombres = (u.nombres || u.nombre || '').toLowerCase();
      const apellidos = (u.apellidos || '').toLowerCase();
      const doc = `${u.tipoDocumento || ''}-${u.cedula || ''}`.toLowerCase();
      const matchNombres = nombres.includes(q);
      const matchApellidos = apellidos.includes(q);
      const matchCedula = doc.includes(q) || (u.cedula || '').toLowerCase().includes(q);
      const matchEmail = (u.email || '').toLowerCase().includes(q);
      const matchTelefono = (u.telefono || '').toLowerCase().includes(q);
      const matchRol = (u.rol || '').toLowerCase().includes(q);
      if (this.searchFilter === 'nombres') return matchNombres;
      if (this.searchFilter === 'apellidos') return matchApellidos;
      if (this.searchFilter === 'cedula') return matchCedula;
      if (this.searchFilter === 'email') return matchEmail;
      if (this.searchFilter === 'telefono') return matchTelefono;
      if (this.searchFilter === 'rol') return matchRol;
      return matchNombres || matchApellidos || matchCedula || matchEmail || matchTelefono || matchRol;
    });
  }

  showModal  = signal(false);
  editingId  = signal<number | null>(null);
  saving     = signal(false);
  modalError = signal('');
  password   = '';
  showPassword = signal(false);
  showTipoDocDropdown = signal(false);

  readonly tipoDocOptions: { value: 'V' | 'E' | 'P'; label: string }[] = [
    { value: 'V', label: 'V · Venezolana' },
    { value: 'E', label: 'E · Extranjero' },
    { value: 'P', label: 'P · Pasaporte' },
  ];

  selectTipoDocumento(tipo: 'V' | 'E' | 'P') {
    this.form.tipoDocumento = tipo;
    this.showTipoDocDropdown.set(false);
  }

  // View modal
  showViewModal = signal(false);
  viewUsuario   = signal<Usuario | null>(null);
  viewConsejoNombre = signal<string>('');
  viewPreguntas = signal<string[]>([]);
  showAccessModal = signal(false);
  accessUsuario = signal<Usuario | null>(null);

  // Telegram link modal
  showTelegramLinkModal = signal(false);
  telegramLinkUsuario   = signal<Usuario | null>(null);
  telegramLinkCodigo    = '';
  telegramLinkCargando  = signal(false);
  telegramLinkError     = signal('');

  form: Partial<Usuario> = {
    nombre: '',
    nombres: '',
    apellidos: '',
    tipoDocumento: 'V',
    cedula: '',
    email: '',
    telefono: '',
    rol: 'vocero',
    activo: true,
  };

  rolLabel(rol?: string): string {
    const r = (rol || '').toLowerCase();
    if (r === 'administrador') return 'Administrador';
    if (r === 'coordinador') return 'Coordinador';
    return 'Vocero';
  }

  preguntasCatalogo = signal<CatalogoItem[]>([]);

  formConsejoId: number | null = null;

  get rolOptions(): { value: string; label: string }[] {
    if (this.authSvc.isAdmin()) {
      return [
        { value: 'vocero', label: 'Vocero' },
        { value: 'coordinador', label: 'Coordinador' },
        { value: 'administrador', label: 'Administrador' },
      ];
    }
    return [
      { value: 'vocero', label: 'Vocero' },
      { value: 'coordinador', label: 'Coordinador' },
    ];
  }

  get consejoOptions(): { value: number; label: string }[] {
    return this.todosLosConsejos().map((c) => ({ value: c.id!, label: c.nombre }));
  }

  get preguntaOptions(): { value: number; label: string }[] {
    return this.preguntasCatalogo().map((q) => ({ value: q.id, label: q.nombre }));
  }

  preguntaOptionsPara(index: number): { value: number; label: string }[] {
    const seleccionadas = new Set(
      this.preguntasForm
        .map((p, i) => (i === index ? null : p.preguntaId))
        .filter((id) => id !== null && id !== undefined && String(id) !== '')
        .map((id) => Number(id)),
    );
    return this.preguntasCatalogo()
      .filter((q) => !seleccionadas.has(Number(q.id)))
      .map((q) => ({ value: q.id, label: q.nombre }));
  }
  preguntasForm: { preguntaId: number | null; respuesta: string }[] = [
    { preguntaId: null, respuesta: '' },
    { preguntaId: null, respuesta: '' },
    { preguntaId: null, respuesta: '' },
  ];

  onSearchChange(value: string | undefined) {
    this.searchQuery = value || '';
  }

  ngOnInit() {
    this.load();
    this.loadPermisosCatalogo();
    this.catSvc.getActive('preguntas-seguridad').subscribe((r) => this.preguntasCatalogo.set(r.data));
  }

  load() {
    this.svc.getAll().subscribe({
      next: (r) => { this.usuarios.set(r.data); this.loading.set(false); },
      error: ()  => this.loading.set(false),
    });
  }

  loadUserConsejos(id: number) {
    this.svc.getUserConsejos(id).subscribe({
      next: (r) => {
        this.usuarioConsejos.set(r.data ?? []);
        this.consejosSeleccionados.set(
          (r.data ?? []).map((consejo) => consejo.id)
        );
        this.usuarioAccesoId.set(id);
      },
      error: (e) => {
        this.usuarioConsejos.set([]);
        this.usuarioAccesoId.set(id);
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudieron cargar los consejos del usuario.')
        );
      },
    });
  }

  loadTodosLosConsejos() {
    this.consejosSvc.getAll(1, 100, true).subscribe({
      next: (r) => {
        this.todosLosConsejos.set((r.data ?? []).filter((c) => c.activo !== false));
      },
      error: (e) => {
        this.todosLosConsejos.set([]);
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudieron cargar los consejos comunales.')
        );
      },
    });
  }

  loadUserPermisos(id: number) {
    this.svc.getUserPermisos(id).subscribe({
      next: (r) => {
        this.usuarioPermisos.set(r.data ?? []);

        this.permisosSeleccionados.set(
          (r.data ?? []).map((permiso) => permiso.id)
        );

        this.usuarioAccesoId.set(id);
      },
      error: (e) => {
        this.usuarioPermisos.set([]);
        this.usuarioAccesoId.set(id);
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudieron cargar los permisos del usuario.')
        );
      },
    });
  }

  loadPermisosCatalogo() {
    this.svc.getPermisosCatalogo().subscribe({
      next: (r) => {
        this.permisosCatalogo.set(r.data ?? []);
      },
      error: (e) => {
        this.permisosCatalogo.set([]);
        this.notify.error(
          'Error',
          apiErrorMessage(e, 'No se pudo cargar el catálogo de permisos.')
        );
      },
    });
  }

  openModal() {
    this.form = {
      nombre: '',
      nombres: '',
      apellidos: '',
      tipoDocumento: 'V',
      cedula: '',
      email: '',
      telefono: '',
      rol: undefined,
      activo: true,
    };
    this.password = '';
    this.showPassword.set(false);
    this.editingId.set(null);
    this.modalError.set('');
    this.formConsejoId = null;
    this.loadTodosLosConsejos();
    this.resetPreguntasForm();
    this.showModal.set(true);
  }

  openEdit(u: Usuario) {
    const parts = (u.nombre || '').trim().split(/\s+/);
    this.form = {
      ...u,
      nombres: u.nombres ?? parts[0] ?? '',
      apellidos: u.apellidos ?? parts.slice(1).join(' '),
      tipoDocumento: u.tipoDocumento || 'V',
      cedula: u.cedula || '',
      telefono: u.telefono || '',
    };
    this.password = '';
    this.showPassword.set(false);
    this.editingId.set(u.id!);
    this.modalError.set('');
    this.formConsejoId = null;
    this.loadTodosLosConsejos();
    this.svc.getUserConsejos(u.id!).subscribe({
      next: (r) => {
        const primero = (r.data ?? [])[0];
        this.formConsejoId = primero?.id ? Number(primero.id) : null;
      },
      error: () => { this.formConsejoId = null; },
    });
    this.resetPreguntasForm();
    this.showModal.set(true);
  }

  onActivoChange(checked: boolean) {
    const selfId = this.authSvc.currentUser()?.id;
    if (this.editingId() === selfId && !checked) {
      this.modalError.set('No puedes desactivar tu propia cuenta.');
      this.form.activo = true;
      return;
    }
    this.form.activo = checked;
    this.modalError.set('');
  }

  private resetPreguntasForm() {
    this.preguntasForm = [
      { preguntaId: null, respuesta: '' },
      { preguntaId: null, respuesta: '' },
      { preguntaId: null, respuesta: '' },
    ];
  }

  private loadPreguntasUsuario(usuarioId: number) {
    this.authSvc.getPreguntasByUsuario(usuarioId).subscribe({
      next: (r) => {
        const data: { pregunta_id: number | null }[] = r.data ?? [];
        this.preguntasForm = [0, 1, 2].map(i => ({
          preguntaId: data[i]?.pregunta_id ?? null,
          respuesta: '',
        }));
      },
      error: () => this.resetPreguntasForm(),
    });
  }

  private buildPreguntasPayload(isEditing: boolean): { preguntaId: number; respuesta: string }[] | null | 'invalid' {
    const hasSelection = this.preguntasForm.some(p => p.preguntaId != null);
    const hasAnswer = this.preguntasForm.some(p => p.respuesta.trim() !== '');
    if (isEditing && !hasAnswer) return null;
    if (!hasSelection && !hasAnswer) return null;

    const complete = this.preguntasForm.every(p => p.preguntaId != null && p.respuesta.trim() !== '');
    if (!complete) {
      this.modalError.set('Debes seleccionar las 3 preguntas de seguridad y escribir sus respuestas.');
      return 'invalid';
    }
    return this.preguntasForm.map(p => ({ preguntaId: p.preguntaId!, respuesta: p.respuesta.trim() }));
  }

  closeModal() {
    this.showModal.set(false);
    this.saving.set(false);
    this.modalError.set('');
  }

  openView(u: Usuario) {
    const parts = (u.nombre || '').trim().split(/\s+/);
    this.viewUsuario.set({
      ...u,
      nombres: u.nombres ?? parts[0] ?? '',
      apellidos: u.apellidos ?? parts.slice(1).join(' '),
      tipoDocumento: u.tipoDocumento || null,
      cedula: u.cedula || '',
      telefono: u.telefono || '',
    });
    this.viewConsejoNombre.set(u.rol === 'administrador' ? 'Todos (Global)' : 'Cargando...');
    this.viewPreguntas.set([]);
    this.showViewModal.set(true);

    if (u.rol !== 'administrador') {
      this.svc.getUserConsejos(u.id).subscribe({
        next: (r) => {
          const lista = r.data ?? [];
          this.viewConsejoNombre.set(
            lista.length > 0 ? lista.map((c) => c.nombre).join(', ') : 'Sin consejo asignado',
          );
        },
        error: () => this.viewConsejoNombre.set('Sin consejo asignado'),
      });
    }

    this.authSvc.getPreguntasByUsuario(u.id).subscribe({
      next: (r) => {
        const data: { pregunta?: string }[] = r.data ?? [];
        this.viewPreguntas.set(data.map((p) => p.pregunta || '').filter(Boolean));
      },
      error: () => this.viewPreguntas.set([]),
    });
  }

  openAccess(u: Usuario) {
    this.accessUsuario.set(u);
    this.usuarioAccesoId.set(u.id);
    this.usuarioConsejos.set([]);
    this.usuarioPermisos.set([]);
    this.consejosSeleccionados.set([]);
    this.permisosSeleccionados.set([]);

    this.loadTodosLosConsejos();
    this.loadUserConsejos(u.id);
    this.loadUserPermisos(u.id);

    this.showAccessModal.set(true);
  }

  closeViewModal() {
    this.showViewModal.set(false);
    this.viewUsuario.set(null);
  }

  openTelegramLink(u: Usuario) {
    this.telegramLinkUsuario.set(u);
    this.telegramLinkCodigo = '';
    this.telegramLinkError.set('');
    this.showTelegramLinkModal.set(true);
  }

  closeTelegramLinkModal() {
    this.showTelegramLinkModal.set(false);
    this.telegramLinkUsuario.set(null);
    this.telegramLinkCodigo = '';
    this.telegramLinkError.set('');
  }

  vincularTelegram() {
    const usuario = this.telegramLinkUsuario();
    if (!usuario || !this.telegramLinkCodigo.trim()) {
      this.telegramLinkError.set('Ingresa el código de 6 dígitos.');
      return;
    }
    this.telegramLinkCargando.set(true);
    this.svc.vincularTelegram(usuario.email, this.telegramLinkCodigo.trim()).subscribe({
      next: () => {
        this.telegramLinkCargando.set(false);
        this.notify.success('Telegram vinculado', `La cuenta de ${usuario.nombre} está vinculada a Telegram.`);
        this.closeTelegramLinkModal();
        this.load();
      },
      error: (e) => {
        this.telegramLinkCargando.set(false);
        this.telegramLinkError.set(apiErrorMessage(e, 'Error al vincular Telegram.'));
      },
    });
  }

  save() {
    this.modalError.set('');
    const id = this.editingId();
    const nombres = (this.form.nombres || '').trim();
    const apellidos = (this.form.apellidos || '').trim();
    const cedula = (this.form.cedula || '').trim();
    const telefono = (this.form.telefono || '').trim();
    const tipoDocumento = (this.form.tipoDocumento || 'V') as 'V' | 'E' | 'P';

    if (!nombres || !apellidos) {
      this.modalError.set('Nombres y apellidos son obligatorios.');
      return;
    }
    if (!cedula) {
      this.modalError.set('La cédula o documento de identidad es obligatorio.');
      return;
    }
    if (!telefono) {
      this.modalError.set('El número de teléfono es obligatorio.');
      return;
    }
    if (!this.form.rol) {
      this.modalError.set('Debes seleccionar el rol del sistema.');
      return;
    }

    const preguntas = !id ? this.buildPreguntasPayload(false) : null;
    if (preguntas === 'invalid') {
      return;
    }
    if (!preguntas && !id) {
      this.modalError.set('Debes asignar las 3 preguntas de seguridad al crear el usuario.');
      return;
    }
    if (!id) {
      if (!this.password) {
        this.modalError.set('La contraseña es requerida.');
        return;
      }
      const erroresPass = this.validarPassword(this.password);
      if (erroresPass.length > 0) {
        this.modalError.set(`La contraseña no cumple los requisitos: ${erroresPass.join(', ')}.`);
        return;
      }
    } else if (this.password) {
      const erroresPass = this.validarPassword(this.password);
      if (erroresPass.length > 0) {
        this.modalError.set(`La contraseña no cumple los requisitos: ${erroresPass.join(', ')}.`);
        return;
      }
    }

    if (this.form.rol !== 'administrador' && this.todosLosConsejos().length > 0 && !this.formConsejoId) {
      this.modalError.set('Debes seleccionar el consejo comunal asignado para este rol.');
      return;
    }

    this.saving.set(true);
    const basePayload: any = {
      ...this.form,
      nombres,
      apellidos,
      nombre: `${nombres} ${apellidos}`.trim(),
      tipoDocumento,
      cedula,
      telefono: (this.form.telefono || '').trim(),
    };
    if (this.password) basePayload.password = this.password;
    if (this.form.rol !== 'administrador') {
      basePayload.consejoIds = this.formConsejoId ? [this.formConsejoId] : [];
    }
    const payload: any = preguntas ? { ...basePayload, preguntasSeguridad: preguntas } : basePayload;
    const obs = id ? this.svc.update(id, payload) : this.svc.create(payload);
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.notify.success(id ? 'Usuario actualizado' : 'Usuario creado', 'La cuenta de usuario se ha guardado correctamente.');
        this.closeModal();
        this.load();
      },
      error: (e) => { this.modalError.set(apiErrorMessage(e, 'Error.')); this.saving.set(false); this.notify.error('Error', apiErrorMessage(e, 'Error al guardar el usuario.')); },
    });
  }

  async toggleActivoUsuario(u: Usuario) {
    if (this.authSvc.currentUser()?.id === u.id) {
      this.notify.warning('Acción no permitida', 'No puedes desactivar tu propia cuenta.');
      return;
    }
    const nuevoEstado = u.activo === false;
    const confirmed = await this.confirm.ask({
      tone: nuevoEstado ? 'info' : 'warning',
      titulo: nuevoEstado ? 'Reactivar usuario' : 'Desactivar usuario',
      mensaje: nuevoEstado
        ? `La cuenta de "${u.nombre}" podrá volver a iniciar sesión en el sistema.`
        : `La cuenta de "${u.nombre}" será desactivada y no podrá iniciar sesión hasta reactivarla.`,
      resaltado: u.nombre,
      confirmarTexto: nuevoEstado ? 'Reactivar' : 'Desactivar',
    });
    if (!confirmed) return;
    this.svc.update(u.id, { activo: nuevoEstado }).subscribe({
      next: () => {
        this.notify.success(nuevoEstado ? 'Usuario reactivado' : 'Usuario desactivado');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'No se pudo actualizar el estado del usuario.')),
    });
  }

  async deleteUsuario(u: Usuario) {
    if (this.authSvc.currentUser()?.id === u.id) {
      this.notify.warning('Acción no permitida', 'No puedes eliminar tu propia cuenta.');
      return;
    }
    const confirmed = await this.confirm.ask({
      tone: 'danger',
      titulo: 'Eliminar usuario',
      mensaje: `Se eliminará permanentemente la cuenta de "${u.nombre}" y no se podrá deshacer.`,
      resaltado: u.nombre,
      confirmarTexto: 'Eliminar',
    });
    if (!confirmed) return;
    this.svc.delete(u.id).subscribe({
      next: () => {
        this.notify.success('Usuario eliminado', 'La cuenta del usuario se eliminó correctamente.');
        this.load();
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'Error al eliminar el usuario.')),
    });
  }

  soloNumeros(event: KeyboardEvent) {
    if (!/^\d$/.test(event.key) && event.key !== 'Backspace' && event.key !== 'Delete' && event.key !== 'Tab' && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      event.preventDefault();
    }
  }

  private validarPassword(pw: string): string[] {
    const errors: string[] = [];
    if (pw.length < 8) errors.push('mínimo 8 caracteres');
    if (!/[A-Z]/.test(pw)) errors.push('una mayúscula');
    if (!/[a-z]/.test(pw)) errors.push('una minúscula');
    if (!/[0-9]/.test(pw)) errors.push('un número');
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pw)) errors.push('un símbolo');
    return errors;
  }

}

