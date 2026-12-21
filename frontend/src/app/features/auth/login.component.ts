import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, HostListener, inject, signal, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { NotificationService } from '../../core/services/notification.service';
import {
  LucideAngularModule,
  Eye,
  EyeOff,
  Mail,
  Lock,
  Sun,
  Moon,
  LogIn,
  ShieldCheck,
  AlertCircle,
  KeyRound,
  ArrowLeft,
  ArrowRight,
  Shield,
  Clock,
  CheckCircle2,
  HelpCircle,
  Send,
  Wrench,
  Settings,
} from 'lucide-angular';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  templateUrl: './login.component.html'
})
export class LoginComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private router = inject(Router);
  private notify = inject(NotificationService);
  themeService = inject(ThemeService);

  email = '';
  password = '';
  loading = signal(false);
  error = signal('');
  showPassword = signal(false);

  modoMantenimiento = signal(false);
  verificandoEstado = signal(true);
  accesoAdminMantenimiento = signal(false);
  private intervaloMantenimiento: ReturnType<typeof setInterval> | null = null;
  private clicksAccesoAdmin = 0;
  private timerAccesoAdmin: ReturnType<typeof setTimeout> | null = null;

  mostrarRecuperacion = signal(false);
  metodoRecuperacion = signal<'correo' | 'preguntas' | 'telegram' | null>(null);
  recuperacionEmail = '';
  recuperacionCodigo = '';
  newPassword = '';
  confirmPassword = '';
  mostrarNewPassword = signal(false);
  mostrarConfirmPassword = signal(false);
  cargandoReset = signal(false);
  forgotHover = false;
  paso = 1;
  tiempoRestante = 0;
  mostrarFallbackPreguntas = signal(false);
  private intervaloTemporizador: ReturnType<typeof setInterval> | null = null;

  preguntasSeguridad: { id: number; pregunta: string }[] = [];
  respuestasPreguntas: string[] = ['', '', ''];

  // Expose icons
  readonly Sun = Sun;
  readonly Moon = Moon;
  readonly Mail = Mail;
  readonly Lock = Lock;
  readonly Eye = Eye;
  readonly EyeOff = EyeOff;
  readonly LogIn = LogIn;
  readonly ShieldCheck = ShieldCheck;
  readonly AlertCircle = AlertCircle;
  readonly KeyRound = KeyRound;
  readonly ArrowLeft = ArrowLeft;
  readonly ArrowRight = ArrowRight;
  readonly Shield = Shield;
  readonly Clock = Clock;
  readonly CheckCircle2 = CheckCircle2;
  readonly HelpCircle = HelpCircle;
  readonly Send = Send;
  readonly Wrench = Wrench;
  readonly Settings = Settings;

  ngOnInit() {
    this.verificarModoMantenimiento(false);
    this.intervaloMantenimiento = setInterval(() => {
      this.verificarModoMantenimiento(true);
    }, 5000);
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent) {
    if (event.key === 'ev_modo_mantenimiento') {
      const activo = event.newValue === 'true';
      this.modoMantenimiento.set(activo);
      if (!activo) this.accesoAdminMantenimiento.set(false);
    }
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange() {
    if (document.visibilityState === 'visible') {
      this.verificarModoMantenimiento(true);
    }
  }

  verificarModoMantenimiento(silencioso = false) {
    if (!silencioso) this.verificandoEstado.set(true);
    this.auth.getEstadoSistema().subscribe({
      next: (res) => {
        const activo = !!res.data?.modoMantenimiento;
        this.modoMantenimiento.set(activo);
        if (!activo) this.accesoAdminMantenimiento.set(false);
        if (!silencioso) this.verificandoEstado.set(false);
      },
      error: () => {
        if (!silencioso) {
          this.modoMantenimiento.set(false);
          this.verificandoEstado.set(false);
        }
      },
    });
  }

  get tituloRecuperacion(): string {
    if (!this.metodoRecuperacion()) return 'Elige un método de recuperación';
    if (this.metodoRecuperacion() === 'correo' || this.metodoRecuperacion() === 'telegram') {
      return this.paso === 1 ? 'Verifica tu identidad' : this.paso === 2 ? 'Ingresa el código recibido' : 'Crea una nueva contraseña';
    }
    return this.paso === 1 ? 'Ingresa tu correo' : this.paso === 2 ? 'Responde tus preguntas de seguridad' : 'Crea una nueva contraseña';
  }

  onAnimacionMantenimientoClick(event: MouseEvent) {
    if (!event.ctrlKey && !event.metaKey) {
      this.clicksAccesoAdmin = 0;
      if (this.timerAccesoAdmin) {
        clearTimeout(this.timerAccesoAdmin);
        this.timerAccesoAdmin = null;
      }
      return;
    }

    event.preventDefault();
    this.clicksAccesoAdmin += 1;

    if (this.timerAccesoAdmin) {
      clearTimeout(this.timerAccesoAdmin);
    }

    if (this.clicksAccesoAdmin >= 3) {
      this.clicksAccesoAdmin = 0;
      this.timerAccesoAdmin = null;
      this.accesoAdminMantenimiento.set(true);
      return;
    }

    this.timerAccesoAdmin = setTimeout(() => {
      this.clicksAccesoAdmin = 0;
      this.timerAccesoAdmin = null;
    }, 1500);
  }

  ngOnDestroy() {
    this.detenerTemporizador();
    if (this.intervaloMantenimiento) {
      clearInterval(this.intervaloMantenimiento);
      this.intervaloMantenimiento = null;
    }
    if (this.timerAccesoAdmin) {
      clearTimeout(this.timerAccesoAdmin);
      this.timerAccesoAdmin = null;
    }
  }

  get tiempoFormateado(): string {
    const m = Math.floor(this.tiempoRestante / 60);
    const s = this.tiempoRestante % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  get tiempoAgotado(): boolean {
    return this.tiempoRestante <= 0;
  }

  toggleDarkMode() {
    this.themeService.toggle();
  }

  togglePasswordVisibility() {
    this.showPassword.update(v => !v);
  }

  toggleRecuperacion() {
    this.mostrarRecuperacion.update(v => !v);
    if (this.mostrarRecuperacion()) {
      this.paso = 1;
    } else {
      this.resetearRecuperacion();
    }
  }

  volverAtras() {
    if (this.metodoRecuperacion() && this.paso === 1) {
      this.metodoRecuperacion.set(null);
    } else if (this.metodoRecuperacion() && this.paso > 1) {
      this.paso--;
      if ((this.metodoRecuperacion() === 'correo' || this.metodoRecuperacion() === 'telegram') && this.paso === 1) {
        this.tiempoRestante = 0;
        this.detenerTemporizador();
      }
    } else {
      this.mostrarRecuperacion.set(false);
      this.resetearRecuperacion();
    }
  }

  seleccionarMetodo(metodo: 'correo' | 'preguntas' | 'telegram') {
    this.metodoRecuperacion.set(metodo);
    this.paso = 1;
    if (metodo === 'preguntas') {
      this.mostrarFallbackPreguntas.set(false);
    }
  }

  private resetearRecuperacion() {
    this.metodoRecuperacion.set(null);
    this.recuperacionEmail = '';
    this.recuperacionCodigo = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.preguntasSeguridad = [];
    this.respuestasPreguntas = ['', '', ''];
    this.paso = 1;
    this.tiempoRestante = 0;
    this.detenerTemporizador();
  }

  private detenerTemporizador() {
    if (this.intervaloTemporizador) {
      clearInterval(this.intervaloTemporizador);
      this.intervaloTemporizador = null;
    }
  }

  private iniciarTemporizador(segundos: number) {
    this.tiempoRestante = segundos;
    this.detenerTemporizador();
    this.intervaloTemporizador = setInterval(() => {
      this.tiempoRestante--;
      if (this.tiempoRestante <= 0) {
        this.detenerTemporizador();
      }
    }, 1000);
  }

  soloNumeros(event: KeyboardEvent) {
    if (!/^\d$/.test(event.key) && event.key !== 'Backspace' && event.key !== 'Delete' && event.key !== 'Tab' && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      event.preventDefault();
    }
  }

  solicitarCodigo() {
    if (!this.recuperacionEmail) {
      this.notify.warning('Correo requerido', 'Ingrese su correo electrónico.');
      return;
    }
    const canal = this.metodoRecuperacion() === 'telegram' ? 'telegram' : 'email';
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    this.auth.solicitarRecuperacion(this.recuperacionEmail, canal).subscribe({
      next: (res) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        const expiracion = (res as any).data?.expiracion ?? (res as any).expiracion ?? 180;
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.paso = 2;
          this.recuperacionCodigo = '';
          this.iniciarTemporizador(expiracion);
          const mensaje = canal === 'telegram' 
            ? 'Revisa tu Telegram, te enviamos el código.'
            : 'Revisa el mensaje más reciente en tu correo.';
          this.notify.success('Código enviado', mensaje);
        }, restante);
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.error('Error', apiErrorMessage(err, 'Error al enviar el código.'));
        }, restante);
      }
    });
  }

  verificarCodigo() {
    if (!this.recuperacionCodigo || this.recuperacionCodigo.length < 6) {
      this.notify.warning('Código inválido', 'Ingrese el código de 6 dígitos.');
      return;
    }
    if (this.tiempoAgotado) {
      this.notify.warning('Código expirado', 'El código ha expirado. Solicita uno nuevo.');
      return;
    }
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    this.auth.verificarOTP(this.recuperacionEmail, this.recuperacionCodigo).subscribe({
      next: () => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.success('Código verificado', 'Identidad verificada correctamente.');
          this.paso = 3;
          this.detenerTemporizador();
        }, restante);
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.error('Error', apiErrorMessage(err, 'Código incorrecto.'));
        }, restante);
      }
    });
  }

  restablecerPassword() {
    if (!this.newPassword || !this.confirmPassword) {
      this.notify.warning('Campos requeridos', 'Complete todos los campos.');
      return;
    }
    const erroresPass = this.validarPassword(this.newPassword);
    if (erroresPass.length > 0) {
      this.notify.warning('Contraseña no válida', `La contraseña no cumple los requisitos: ${erroresPass.join(', ')}.`);
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.notify.warning('Contraseñas no coinciden', 'Las contraseñas no coinciden.');
      return;
    }
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    this.auth.restablecerPassword(this.recuperacionEmail, this.recuperacionCodigo, this.newPassword).subscribe({
      next: () => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.success('Contraseña actualizada', 'Contraseña actualizada exitosamente.');
          this.mostrarRecuperacion.set(false);
          this.resetearRecuperacion();
        }, restante);
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.error('Error', apiErrorMessage(err, 'Error al restablecer la contraseña.'));
        }, restante);
      }
    });
  }

  cargarPreguntas() {
    if (!this.recuperacionEmail) {
      this.notify.warning('Correo requerido', 'Ingrese su correo electrónico.');
      return;
    }
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    this.auth.verificarPreguntas(this.recuperacionEmail, []).subscribe({
      next: (res) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        if (res.data?.preguntas) {
          setTimeout(() => {
            this.cargandoReset.set(false);
            this.mostrarFallbackPreguntas.set(false);
            this.preguntasSeguridad = res.data.preguntas;
            this.respuestasPreguntas = this.preguntasSeguridad.map(() => '');
            this.paso = 2;
          }, restante);
        } else {
          setTimeout(() => {
            this.cargandoReset.set(false);
            this.mostrarFallbackPreguntas.set(true);
            this.notify.error('Error', 'No se pudieron cargar las preguntas.');
          }, restante);
        }
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.mostrarFallbackPreguntas.set(true);
          this.notify.error('Error', apiErrorMessage(err, 'Error al buscar preguntas.'));
        }, restante);
      }
    });
  }

  verificarPreguntas() {
    const todasRespondidas = this.respuestasPreguntas.every(r => r.trim() !== '');
    if (!todasRespondidas) {
      this.notify.warning('Campos requeridos', 'Debes responder las 3 preguntas de seguridad.');
      return;
    }
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    const respuestas = this.preguntasSeguridad.map((p, i) => ({
      preguntaId: p.id,
      respuesta: this.respuestasPreguntas[i]
    }));

    this.auth.verificarPreguntas(this.recuperacionEmail, respuestas).subscribe({
      next: () => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.success('Verificado', 'Respuestas correctas. Crea tu nueva contraseña.');
          this.paso = 3;
        }, restante);
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.error('Error', apiErrorMessage(err, 'Las respuestas no son correctas.'));
        }, restante);
      }
    });
  }

  restablecerPorPreguntas() {
    if (!this.newPassword || !this.confirmPassword) {
      this.notify.warning('Campos requeridos', 'Complete todos los campos.');
      return;
    }
    const erroresPass = this.validarPassword(this.newPassword);
    if (erroresPass.length > 0) {
      this.notify.warning('Contraseña no válida', `La contraseña no cumple los requisitos: ${erroresPass.join(', ')}.`);
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.notify.warning('Contraseñas no coinciden', 'Las contraseñas no coinciden.');
      return;
    }
    this.cargandoReset.set(true);
    const inicio = Date.now();
    const MIN_CARGANDO = 800;

    const respuestas = this.preguntasSeguridad.map((p, i) => ({
      preguntaId: p.id,
      respuesta: this.respuestasPreguntas[i]
    }));

    this.auth.resetPorPreguntas(this.recuperacionEmail, respuestas, this.newPassword).subscribe({
      next: () => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.success('Contraseña actualizada', 'Contraseña actualizada exitosamente.');
          this.mostrarRecuperacion.set(false);
          this.resetearRecuperacion();
        }, restante);
      },
      error: (err) => {
        const elapsed = Date.now() - inicio;
        const restante = Math.max(0, MIN_CARGANDO - elapsed);
        setTimeout(() => {
          this.cargandoReset.set(false);
          this.notify.error('Error', apiErrorMessage(err, 'Error al restablecer la contraseña.'));
        }, restante);
      }
    });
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

  onSubmit() {
    if (!this.email || !this.password) {
      this.error.set('Completa todos los campos.');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.auth.login({ email: this.email, password: this.password }).subscribe({
      next: (res) => {
        if (res.success) {
          this.loading.set(false);
          const destino = this.auth.hasPermission('dashboard', 'ver') ? '/app/dashboard' : '/app/perfil';
          this.router.navigate([destino]);
        } else {
          this.loading.set(false);
          this.notify.error('Error de inicio de sesión', res.message ?? 'Credenciales inválidas.');
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.notify.error('Error de inicio de sesión', apiErrorMessage(err, 'Credenciales incorrectas.'));
      },
    });
  }
}
