import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { CatalogoService, CatalogoItem } from '../../core/services/catalogo.service';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import {
  LucideAngularModule,
  KeyRound,
  ShieldQuestion,
  Shield,
  User,
  Mail,
  Phone,
  Save,
  Plus,
  X,
  UserCog,
  Eye,
  EyeOff,
  Lock,
  Check,
  Edit2,
  CreditCard,
  ChevronDown,
  CheckCircle2,
  Send,
  Unlink,
} from 'lucide-angular';

interface PreguntaRow {
  id: number | null;
  preguntaId: number | null;
  preguntaIdOriginal: number | null;
  preguntaTexto?: string;
  respuesta: string;
}

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, AutocompleteSelectComponent],
  templateUrl: './perfil.component.html',
  styleUrl: './perfil.component.css',
})
export class PerfilComponent implements OnInit {
  readonly KeyRound = KeyRound;
  readonly ShieldQuestion = ShieldQuestion;
  readonly Shield = Shield;
  readonly User = User;
  readonly Mail = Mail;
  readonly Phone = Phone;
  readonly Save = Save;
  readonly Plus = Plus;
  readonly X = X;
  readonly UserCog = UserCog;
  readonly Eye = Eye;
  readonly EyeOff = EyeOff;
  readonly Lock = Lock;
  readonly Check = Check;
  readonly Edit2 = Edit2;
  readonly CreditCard = CreditCard;
  readonly ChevronDown = ChevronDown;
  readonly CheckCircle2 = CheckCircle2;
  readonly Send = Send;
  readonly Unlink = Unlink;

  private authSvc = inject(AuthService);
  readonly auth = this.authSvc;
  private notify = inject(NotificationService);
  private confirm = inject(ConfirmService);
  private catSvc = inject(CatalogoService);

  user = this.authSvc.currentUser;

  get userInitials(): string {
    const nombre = (this.user()?.nombre || '').trim();
    if (!nombre) return 'US';
    const parts = nombre.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  get rolLabel(): string {
    const rol = (this.user()?.rol || '').toLowerCase();
    if (rol === 'administrador' || rol === 'admin') return 'Administrador';
    if (rol === 'coordinador') return 'Coordinador';
    return 'Vocero';
  }

  get consejoAsignadoLabel(): string {
    if (this.auth.isAdmin()) return 'Todos (Global)';
    const councils = this.auth.councils();
    if (councils.length === 0) return 'Sin asignar';
    return councils.map((c) => c.nombre).join(', ');
  }

  canEditPerfil(): boolean {
    return this.auth.hasPermission('perfil', 'editar');
  }

  cuentaForm = { nombres: '', apellidos: '', tipoDocumento: 'V' as 'V' | 'E' | 'P', cedula: '', email: '', telefono: '', password: '' };
  cuentaSaving = signal(false);
  showEditModal = signal(false);
  modalError = signal('');
  showTipoDocDropdown = signal(false);
  showEditPassword = signal(false);

  readonly tipoDocOptions: { value: 'V' | 'E' | 'P'; label: string }[] = [
    { value: 'V', label: 'V · Venezolana' },
    { value: 'E', label: 'E · Extranjero' },
    { value: 'P', label: 'P · Pasaporte' },
  ];

  selectTipoDocumento(tipo: 'V' | 'E' | 'P') {
    this.cuentaForm.tipoDocumento = tipo;
    this.showTipoDocDropdown.set(false);
  }

  passForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  passSaving = signal(false);
  showCurrentPassword = signal(false);
  showNewPassword = signal(false);
  showConfirmPassword = signal(false);

  preguntasCatalogo = signal<CatalogoItem[]>([]);
  preguntas: PreguntaRow[] = [];
  preguntasEditForm: PreguntaRow[] = [];
  showPreguntasModal = signal(false);
  qLoading = signal(true);
  qSaving = signal(false);
  qError = signal('');

  // Modal Vincular Telegram
  showTelegramModal = signal(false);
  telegramCodigo = '';
  telegramCargando = signal(false);
  telegramError = signal('');

  get telegramVinculado(): boolean {
    return Boolean(this.user()?.telegramChatId);
  }

  openTelegramModal() {
    this.telegramCodigo = '';
    this.telegramError.set('');
    this.telegramCargando.set(false);
    this.showTelegramModal.set(true);
  }

  closeTelegramModal() {
    this.showTelegramModal.set(false);
    this.telegramCodigo = '';
    this.telegramError.set('');
    this.telegramCargando.set(false);
  }

  soloNumeros(event: KeyboardEvent) {
    if (!/[0-9]/.test(event.key)) {
      event.preventDefault();
    }
  }

  vincularTelegram() {
    const email = this.user()?.email || this.cuentaForm.email;
    const codigo = (this.telegramCodigo || '').trim();
    if (!email) {
      this.telegramError.set('No se encontró el correo de tu cuenta.');
      return;
    }
    if (codigo.length !== 6) {
      this.telegramError.set('Ingresa el código de 6 dígitos que te envió el bot.');
      return;
    }
    this.telegramCargando.set(true);
    this.telegramError.set('');
    this.authSvc.vincularTelegram(email, codigo).subscribe({
      next: () => {
        this.telegramCargando.set(false);
        this.closeTelegramModal();
        this.authSvc.refreshProfile().subscribe();
        this.notify.success('Telegram vinculado', 'Recibirás tus notificaciones y códigos por Telegram.');
      },
      error: (e) => {
        this.telegramCargando.set(false);
        this.telegramError.set(apiErrorMessage(e, 'No se pudo vincular Telegram.'));
      },
    });
  }

  async desvincularTelegram() {
    const ok = await this.confirm.ask({
      titulo: '¿Desvincular Telegram?',
      mensaje: 'Dejarás de recibir notificaciones y códigos de recuperación en tu cuenta de Telegram.',
      confirmarTexto: 'Desvincular',
      tone: 'warning',
    });
    if (!ok) return;
    this.authSvc.desvincularTelegram().subscribe({
      next: () => {
        this.authSvc.refreshProfile().subscribe();
        this.notify.success('Telegram desvinculado', 'Tu cuenta de Telegram fue desvinculada.');
      },
      error: (e) => this.notify.error('Error', apiErrorMessage(e, 'No se pudo desvincular Telegram.')),
    });
  }

  ngOnInit() {
    this.resetCuenta();
    this.authSvc.refreshProfile().subscribe({
      next: () => this.resetCuenta(),
      error: () => {},
    });
    this.catSvc.getActive('preguntas-seguridad').subscribe({
      next: (r) => this.preguntasCatalogo.set(r.data),
    });
    this.loadMisPreguntas();
  }

  resetCuenta() {
    const u = this.user();
    if (u) {
      const parts = (u.nombre || '').trim().split(/\s+/);
      this.cuentaForm = {
        nombres: u.nombres ?? parts[0] ?? '',
        apellidos: u.apellidos ?? parts.slice(1).join(' '),
        tipoDocumento: (u.tipoDocumento || 'V') as 'V' | 'E' | 'P',
        cedula: u.cedula || '',
        email: u.email,
        telefono: u.telefono || '',
        password: '',
      };
    }
  }

  openEditModal() {
    this.resetCuenta();
    this.modalError.set('');
    this.showTipoDocDropdown.set(false);
    this.showEditPassword.set(false);
    this.showEditModal.set(true);
  }

  closeEditModal() {
    this.showEditModal.set(false);
    this.showTipoDocDropdown.set(false);
    this.showEditPassword.set(false);
    this.modalError.set('');
    this.cuentaSaving.set(false);
  }

  guardarCuenta() {
    this.modalError.set('');
    const nombres = this.cuentaForm.nombres.trim();
    const apellidos = this.cuentaForm.apellidos.trim();
    const email = this.cuentaForm.email.trim();
    const telefono = this.cuentaForm.telefono.trim();
    const cedula = this.cuentaForm.cedula.trim();
    const tipoDocumento = this.cuentaForm.tipoDocumento || 'V';
    const password = this.cuentaForm.password;

    if (!nombres || !apellidos) {
      this.modalError.set('Nombres y apellidos son obligatorios.');
      return;
    }
    if (!cedula) {
      this.modalError.set('La cédula o documento de identidad es obligatorio.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.modalError.set('Ingresa un correo electrónico válido.');
      return;
    }
    if (!telefono) {
      this.modalError.set('El número de teléfono es obligatorio.');
      return;
    }
    if (password && password.trim().length > 0) {
      const erroresPass = this.validarPassword(password);
      if (erroresPass.length > 0) {
        this.modalError.set(`La contraseña no cumple los requisitos: ${erroresPass.join(', ')}.`);
        return;
      }
    }

    const nombreCompleto = `${nombres} ${apellidos}`.trim();
    this.cuentaSaving.set(true);
    this.authSvc
      .updateProfile(nombreCompleto, email, nombres, apellidos, tipoDocumento, cedula, password, telefono)
      .subscribe({
        next: () => {
          this.cuentaSaving.set(false);
          this.cuentaForm = { nombres, apellidos, tipoDocumento, cedula, email, telefono, password: '' };
          this.closeEditModal();
          this.notify.success('Perfil actualizado', 'Tus datos de cuenta se guardaron correctamente.');
        },
        error: (e) => {
          this.cuentaSaving.set(false);
          this.modalError.set(apiErrorMessage(e, 'No se pudo actualizar el perfil.'));
        },
      });
  }

  loadMisPreguntas() {
    this.qLoading.set(true);
    this.qError.set('');
    this.authSvc.getMisPreguntas().subscribe({
      next: (r) => {
        const data: { id?: number; pregunta_id: number | null; pregunta: string }[] = r.data ?? [];
        // La respuesta viene encriptada en el backend: se deja vacía.
        this.preguntas = data.map((p) => ({
          id: p.id ?? null,
          preguntaId: p.pregunta_id,
          preguntaIdOriginal: p.pregunta_id,
          preguntaTexto: p.pregunta,
          respuesta: '',
        }));
        this.qLoading.set(false);
      },
      error: () => {
        this.qLoading.set(false);
        this.qError.set('No se pudieron cargar tus preguntas de seguridad.');
      },
    });
  }

  openPreguntasModal() {
    this.qError.set('');
    this.preguntasEditForm = [0, 1, 2].map((i) => {
      const existing = this.preguntas[i];
      if (existing) {
        return { ...existing, respuesta: '' };
      }
      return { id: null, preguntaId: null, preguntaIdOriginal: null, respuesta: '' };
    });
    this.showPreguntasModal.set(true);
  }

  closePreguntasModal() {
    this.showPreguntasModal.set(false);
    this.qSaving.set(false);
    this.qError.set('');
  }

  preguntaLabel(row: PreguntaRow): string {
    if (row.preguntaTexto) return row.preguntaTexto;
    const found = this.preguntasCatalogo().find((q) => Number(q.id) === Number(row.preguntaId));
    return found?.nombre ?? '—';
  }

  preguntaOptions(index: number): { value: number | null; label: string }[] {
    return this.preguntasDisponibles(index).map((q) => ({ value: q.id, label: q.nombre }));
  }

  preguntasDisponibles(index: number): CatalogoItem[] {
    const seleccionadas = new Set(
      this.preguntasEditForm
        .map((p, i) => (i === index ? null : p.preguntaId))
        .filter((id) => id !== null && id !== undefined && String(id) !== '')
        .map((id) => Number(id)),
    );
    return this.preguntasCatalogo().filter((q) => !seleccionadas.has(Number(q.id)));
  }

  addPregunta() {
    if (this.preguntas.length < 3) {
      this.preguntas.push({ id: null, preguntaId: null, preguntaIdOriginal: null, respuesta: '' });
    }
  }

  removePregunta(index: number) {
    this.preguntas.splice(index, 1);
    this.qError.set('');
  }

  private validarPassword(pw: string): string[] {
    const errors: string[] = [];
    if (pw.length < 8) errors.push('Mínimo 8 caracteres');
    if (!/[A-Z]/.test(pw)) errors.push('Al menos 1 letra mayúscula');
    if (!/[a-z]/.test(pw)) errors.push('Al menos 1 letra minúscula');
    if (!/[0-9]/.test(pw)) errors.push('Al menos 1 número');
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pw)) errors.push('Al menos 1 carácter especial');
    return errors;
  }

  resetContrasena() {
    this.passForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  }

  cambiarContrasena() {
    const { currentPassword, newPassword, confirmPassword } = this.passForm;

    if (!currentPassword || !newPassword || !confirmPassword) {
      this.notify.warning('Completa todos los campos');
      return;
    }
    if (newPassword !== confirmPassword) {
      this.notify.errorToast('Las contraseñas no coinciden', 'La nueva contraseña y su confirmación deben ser iguales.');
      return;
    }
    if (newPassword === currentPassword) {
      this.notify.warning('Contraseña repetida', 'La nueva contraseña debe ser diferente a la actual.');
      return;
    }
    const errores = this.validarPassword(newPassword);
    if (errores.length > 0) {
      this.notify.errorToast('Contraseña no válida', `La contraseña no cumple los requisitos: ${errores.join(', ')}.`);
      return;
    }

    this.passSaving.set(true);
    this.authSvc.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.passSaving.set(false);
        this.passForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
        this.notify.success('Contraseña actualizada', 'Tu contraseña se cambió correctamente.');
      },
      error: (e) => {
        this.passSaving.set(false);
        this.notify.errorToast('Error', apiErrorMessage(e, 'No se pudo actualizar la contraseña.'));
      },
    });
  }

  guardarPreguntas() {
    this.qError.set('');

    const filas = this.preguntasEditForm.filter((p) => p.preguntaId != null || p.respuesta.trim() !== '');
    const incompletas = filas.some((p) => {
      if (p.preguntaId == null) return true;
      if (p.id == null && p.respuesta.trim() === '') return true;
      if (p.preguntaIdOriginal != null && Number(p.preguntaId) !== Number(p.preguntaIdOriginal) && p.respuesta.trim() === '') return true;
      return false;
    });
    if (incompletas) {
      this.qError.set('Cada pregunta nueva o modificada debe tener una pregunta seleccionada y su respuesta escrita.');
      return;
    }
    const payload = filas.map((p) => ({
      id: p.id,
      preguntaId: Number(p.preguntaId!),
      respuesta: p.respuesta.trim(),
    }));

    this.qSaving.set(true);
    this.authSvc.updateMisPreguntas(payload).subscribe({
      next: () => {
        this.qSaving.set(false);
        this.closePreguntasModal();
        this.notify.success(
          payload.length > 0 ? 'Preguntas guardadas' : 'Preguntas eliminadas',
          payload.length > 0 ? 'Tus preguntas de seguridad se actualizaron correctamente.' : 'Se eliminaron todas tus preguntas de seguridad.',
        );
        this.loadMisPreguntas();
      },
      error: (e) => {
        this.qSaving.set(false);
        this.qError.set(apiErrorMessage(e, 'No se pudieron guardar las preguntas de seguridad.'));
      },
    });
  }
}
