import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { CatalogoService, CatalogoItem } from '../../core/services/catalogo.service';
import { AutocompleteSelectComponent } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import {
  LucideAngularModule,
  KeyRound,
  ShieldQuestion,
  Shield,
  User,
  Mail,
  Save,
  Plus,
  X,
  UserCog,
  Eye,
  EyeOff,
} from 'lucide-angular';

interface PreguntaRow {
  id: number | null;
  preguntaId: number | null;
  preguntaIdOriginal: number | null;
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
  readonly Save = Save;
  readonly Plus = Plus;
  readonly X = X;
  readonly UserCog = UserCog;
  readonly Eye = Eye;
  readonly EyeOff = EyeOff;

  private authSvc = inject(AuthService);
  readonly auth = this.authSvc;
  private notify = inject(NotificationService);
  private catSvc = inject(CatalogoService);

  user = this.authSvc.currentUser;

  cuentaForm = { nombre: '', email: '' };
  cuentaSaving = signal(false);

  passForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  passSaving = signal(false);
  showCurrentPassword = signal(false);
  showNewPassword = signal(false);
  showConfirmPassword = signal(false);

  preguntasCatalogo = signal<CatalogoItem[]>([]);
  preguntas: PreguntaRow[] = [];
  qLoading = signal(true);
  qSaving = signal(false);
  qError = signal('');

  ngOnInit() {
    const u = this.user();
    if (u) {
      this.cuentaForm = { nombre: u.nombre, email: u.email };
    }
    this.catSvc.getActive('preguntas-seguridad').subscribe({
      next: (r) => this.preguntasCatalogo.set(r.data),
    });
    this.loadMisPreguntas();
  }

  resetCuenta() {
    const u = this.user();
    if (u) {
      this.cuentaForm = { nombre: u.nombre, email: u.email };
    }
  }

  guardarCuenta() {
    const nombre = this.cuentaForm.nombre.trim();
    const email = this.cuentaForm.email.trim();

    if (!nombre) {
      this.notify.errorToast('Nombre requerido', 'El nombre completo no puede estar vacío.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.notify.errorToast('Correo inválido', 'Ingresa un correo electrónico válido.');
      return;
    }

    this.cuentaSaving.set(true);
    this.authSvc.updateProfile(nombre, email).subscribe({
      next: () => {
        this.cuentaSaving.set(false);
        this.cuentaForm = { nombre, email };
        this.notify.success('Perfil actualizado', 'Tus datos de cuenta se guardaron correctamente.');
      },
      error: (e) => {
        this.cuentaSaving.set(false);
        this.notify.errorToast('Error', apiErrorMessage(e, 'No se pudo actualizar el perfil.'));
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

  preguntaOptions(index: number): { value: number | null; label: string }[] {
    return this.preguntasDisponibles(index).map((q) => ({ value: q.id, label: q.nombre }));
  }

  preguntasDisponibles(index: number): CatalogoItem[] {
    const seleccionadas = new Set(
      this.preguntas.map((p, i) => (i === index ? null : p.preguntaId)).filter((id): id is number => id != null),
    );
    return this.preguntasCatalogo().filter((q) => !seleccionadas.has(q.id));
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

    const filas = this.preguntas.filter((p) => p.preguntaId != null || p.respuesta.trim() !== '');
    // Una fila necesita respuesta cuando: es nueva (sin id), el usuario escribió una,
    // o se cambió la pregunta seleccionada. Las filas existentes sin cambios y con
    // respuesta vacía se conservan tal cual (siguen encriptadas).
    const incompletas = filas.some((p) => {
      if (p.preguntaId == null) return true;
      if (p.id == null && p.respuesta.trim() === '') return true;
      if (p.preguntaIdOriginal != null && p.preguntaId !== p.preguntaIdOriginal && p.respuesta.trim() === '') return true;
      return false;
    });
    if (incompletas) {
      this.qError.set('Cada pregunta nueva o con nueva respuesta debe tener una pregunta seleccionada y su respuesta escrita.');
      return;
    }
    const payload = filas.map((p) => ({
      id: p.id,
      preguntaId: p.preguntaId!,
      respuesta: p.respuesta.trim(),
    }));

    this.qSaving.set(true);
    this.authSvc.updateMisPreguntas(payload).subscribe({
      next: () => {
        this.qSaving.set(false);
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
