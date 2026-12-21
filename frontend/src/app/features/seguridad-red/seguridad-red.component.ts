import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import {
  LucideAngularModule,
  ShieldCheck,
  Power,
  Lock,
  Activity,
  RotateCcw,
  Unlock,
} from 'lucide-angular';
import { ConfiguracionService, IpIntento } from '../../core/services/configuracion.service';
import { AuditoriaService } from '../../core/services/auditoria.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { ConfiguracionSistema } from '../../core/models/usuario.model';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';

interface CampoToggle {
  clave: string;
  label: string;
  descripcion: string;
  icon: any;
  iconBg: string;
  iconColor: string;
  value: ReturnType<typeof signal<string>>;
}

@Component({
  selector: 'app-seguridad-red',
  standalone: true,
  imports: [
    FormsModule,
    LucideAngularModule,
    CabeceraPaginaComponent,
  ],
  templateUrl: './seguridad-red.component.html',
})
export class SeguridadRedComponent implements OnInit {
  private cfg = inject(ConfiguracionService);
  private auditoriaSvc = inject(AuditoriaService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private notify = inject(NotificationService);
  private notificacionesSvc = inject(NotificacionesService);

  readonly ShieldCheck = ShieldCheck;
  readonly Power = Power;
  readonly Lock = Lock;
  readonly Activity = Activity;
  readonly RotateCcw = RotateCcw;
  readonly Unlock = Unlock;

  loading = signal(true);
  saving = signal(false);
  ipsPorDesbloquear = signal<Set<string>>(new Set());
  private configs = signal<ConfiguracionSistema[]>([]);
  ipIntentos = signal<IpIntento[]>([]);
  ultimaAuditoriaFecha = signal<string | null>(null);

  camposToggle = signal<CampoToggle[]>([
    {
      clave: 'IP_VALIDACION',
      label: 'Validación de IPs',
      descripcion: 'Habilita la validación y el bloqueo automático de direcciones IP.',
      icon: ShieldCheck,
      iconBg: 'bg-[#1B365D]/10 dark:bg-[#0D9488]/15',
      iconColor: 'text-[#1B365D] dark:text-[#34D399]',
      value: signal('true'),
    },
    {
      clave: 'MODO_MANTENIMIENTO',
      label: 'Modo mantenimiento',
      descripcion: 'Deshabilita temporalmente el acceso general al sistema.',
      icon: Power,
      iconBg: 'bg-amber-50 dark:bg-amber-500/10',
      iconColor: 'text-amber-600 dark:text-amber-400',
      value: signal('false'),
    },
  ]);

  // Formulario de Políticas de Acceso y Bloqueo (señales reactivas)
  maxIntentosLogin = signal<number | string | null>(3);
  tiempoBloqueoMin = signal<number | string | null>(15);
  notificarBloqueoRecurrente = signal<boolean>(true);

  // Últimos valores guardados para descartar cambios
  private valoresIniciales = signal<{
    maxIntentosLogin: number | null;
    tiempoBloqueoMin: number | null;
    notificarBloqueoRecurrente: boolean;
  }>({
    maxIntentosLogin: 3,
    tiempoBloqueoMin: 15,
    notificarBloqueoRecurrente: true,
  });

  get validacionIpActiva(): boolean {
    const campo = this.camposToggle().find((c) => c.clave === 'IP_VALIDACION');
    return campo ? campo.value() === 'true' : true;
  }

  private valorPositivo(val: number | string | null | undefined): boolean {
    if (val === null || val === undefined || val === '') return false;
    const n = Number(val);
    return !Number.isNaN(n) && n > 0;
  }

  private normalizarNumero(val: number | string | null | undefined): number | null {
    if (val === null || val === undefined || val === '') return null;
    const n = Math.floor(Number(val));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  readonly hasChanges = computed(() => {
    const ini = this.valoresIniciales();
    const curIntentos = this.normalizarNumero(this.maxIntentosLogin());
    const curMinutos = this.normalizarNumero(this.tiempoBloqueoMin());
    return (
      curIntentos !== ini.maxIntentosLogin ||
      curMinutos !== ini.tiempoBloqueoMin ||
      this.notificarBloqueoRecurrente() !== ini.notificarBloqueoRecurrente ||
      this.ipsPorDesbloquear().size > 0
    );
  });

  readonly ipsBloqueadasActivas = computed(() => {
    const ahora = Date.now();
    return this.ipIntentos().filter(
      (i) => i.bloqueada_hasta && new Date(i.bloqueada_hasta).getTime() > ahora,
    );
  });

  readonly ultimoBloqueoTexto = computed(() => {
    const bloqueadas = this.ipIntentos().filter((i) => !!i.bloqueada_hasta);
    if (bloqueadas.length === 0) return 'Sin bloqueos recientes';
    const reciente = bloqueadas[0];
    return `${reciente.ip} (${this.tiempoRelativo(reciente.actualizado_en)})`;
  });

  readonly tasaIntentosFallidosTexto = computed(() => {
    const totalRegistros = this.ipIntentos().length;
    if (totalRegistros === 0) return '0.0% (Normal)';
    const bloqueadas = this.ipsBloqueadasActivas().length;
    const porcentaje = Math.min(100, Math.round((bloqueadas / Math.max(totalRegistros, 10)) * 1000) / 10);
    const nivel = porcentaje >= 15 ? 'Alta' : porcentaje >= 5 ? 'Moderada' : 'Normal';
    return `${porcentaje.toFixed(1)}% (${nivel})`;
  });

  readonly reglasActivasCount = computed(() => {
    let total = 0;
    for (const t of this.camposToggle()) {
      if (t.value() === 'true') total++;
    }
    if (this.valorPositivo(this.maxIntentosLogin())) total++;
    if (this.valorPositivo(this.tiempoBloqueoMin())) total++;
    if (this.notificarBloqueoRecurrente()) total++;
    return total;
  });

  readonly ultimaAuditoriaTexto = computed(() => {
    const fecha = this.ultimaAuditoriaFecha();
    if (!fecha) return 'Justo ahora · Correcto';
    return `${this.tiempoRelativo(fecha)} · Correcto`;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.cfg.getAll().subscribe({
      next: (res) => {
        this.configs.set(res.data);
        this.armarCampos();
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.notify.error('Error', 'No se pudo cargar la configuración.');
      },
    });

    this.cfg.getIpIntentos().subscribe({
      next: (res) => this.ipIntentos.set(res.data ?? []),
      error: () => {},
    });

    this.auditoriaSvc.getAll({ page: 1, limit: 1 }).subscribe({
      next: (res) => {
        const primero = res.data?.[0];
        this.ultimaAuditoriaFecha.set(primero?.created_at ?? null);
      },
      error: () => {},
    });
  }

  private getValor(clave: string): string | null {
    return this.configs().find((c) => c.clave === clave)?.valor ?? null;
  }

  private armarCampos(): void {
    this.camposToggle.set([
      {
        clave: 'IP_VALIDACION',
        label: 'Validación de IPs',
        descripcion: 'Habilita la validación y el bloqueo automático de direcciones IP.',
        icon: ShieldCheck,
        iconBg: 'bg-[#1B365D]/10 dark:bg-[#0D9488]/15',
        iconColor: 'text-[#1B365D] dark:text-[#34D399]',
        value: signal(this.getValor('IP_VALIDACION') ?? 'true'),
      },
      {
        clave: 'MODO_MANTENIMIENTO',
        label: 'Modo mantenimiento',
        descripcion: 'Deshabilita temporalmente el acceso general al sistema.',
        icon: Power,
        iconBg: 'bg-amber-50 dark:bg-amber-500/10',
        iconColor: 'text-amber-600 dark:text-amber-400',
        value: signal(this.getValor('MODO_MANTENIMIENTO') ?? 'false'),
      },
    ]);

    this.auth.setModoMantenimiento((this.getValor('MODO_MANTENIMIENTO') ?? 'false') === 'true');

    const rawIntentos = this.getValor('MAX_INTENTOS_LOGIN');
    const rawMinutos = this.getValor('TIEMPO_BLOQUEO_MIN');
    const intentos = rawIntentos === null ? 3 : this.normalizarNumero(rawIntentos);
    const minutos = rawMinutos === null ? 15 : this.normalizarNumero(rawMinutos);
    const notificar = (this.getValor('NOTIFICAR_BLOQUEO_RECURRENTE') ?? 'true') === 'true';

    this.maxIntentosLogin.set(intentos);
    this.tiempoBloqueoMin.set(minutos);
    this.notificarBloqueoRecurrente.set(notificar);

    this.valoresIniciales.set({
      maxIntentosLogin: intentos,
      tiempoBloqueoMin: minutos,
      notificarBloqueoRecurrente: notificar,
    });
  }

  toggleCampo(campo: CampoToggle): void {
    const anterior = campo.value();
    const nuevo = anterior === 'true' ? 'false' : 'true';
    campo.value.set(nuevo);
    this.cfg.update(campo.clave, nuevo).subscribe({
      next: () => {
        if (campo.clave === 'MODO_MANTENIMIENTO') {
          const activo = nuevo === 'true';
          this.auth.setModoMantenimiento(activo);
          if (!activo) {
            this.notify.success(
              'Modo mantenimiento desactivado',
              'Se cerró la sesión para ingresar nuevamente en modo normal.',
            );
            this.auth.logout();
            this.router.navigate(['/login']);
            return;
          }
        }
        this.notify.success('Guardado', `${campo.label} actualizado.`);
      },
      error: () => {
        campo.value.set(anterior);
        this.notify.error('Error', `No se pudo guardar ${campo.label}.`);
      },
    });
  }

  estaMarcadaParaDesbloquear(ip: string): boolean {
    return this.ipsPorDesbloquear().has(ip);
  }

  marcarIpParaDesbloquear(ip: string): void {
    if (!this.validacionIpActiva) return;
    const next = new Set(this.ipsPorDesbloquear());
    next.add(ip);
    this.ipsPorDesbloquear.set(next);
  }

  descartarCambios(): void {
    if (!this.validacionIpActiva) return;
    const ini = this.valoresIniciales();
    this.maxIntentosLogin.set(ini.maxIntentosLogin);
    this.tiempoBloqueoMin.set(ini.tiempoBloqueoMin);
    this.notificarBloqueoRecurrente.set(ini.notificarBloqueoRecurrente);
    this.ipsPorDesbloquear.set(new Set());
  }

  guardarPoliticas(): void {
    if (!this.validacionIpActiva) return;
    const intentos = this.normalizarNumero(this.maxIntentosLogin());
    const minutos = this.normalizarNumero(this.tiempoBloqueoMin());
    const notificar = this.notificarBloqueoRecurrente();
    this.maxIntentosLogin.set(intentos);
    this.tiempoBloqueoMin.set(minutos);

    const ipsADesbloquear = [...this.ipsPorDesbloquear()];

    this.saving.set(true);
    const peticiones = [
      this.cfg.update('MAX_INTENTOS_LOGIN', intentos !== null ? String(intentos) : ''),
      this.cfg.update('TIEMPO_BLOQUEO_MIN', minutos !== null ? String(minutos) : ''),
      this.cfg.update('NOTIFICAR_BLOQUEO_RECURRENTE', String(notificar)),
      ...ipsADesbloquear.map((ip) => this.cfg.desbloquearIp(ip)),
    ];

    forkJoin(peticiones).subscribe({
      next: () => {
        this.saving.set(false);
        this.valoresIniciales.set({
          maxIntentosLogin: intentos,
          tiempoBloqueoMin: minutos,
          notificarBloqueoRecurrente: notificar,
        });
        if (ipsADesbloquear.length > 0) {
          const setDesbloqueadas = new Set(ipsADesbloquear);
          this.ipIntentos.update((list) => list.filter((i) => !setDesbloqueadas.has(i.ip)));
          this.ipsPorDesbloquear.set(new Set());
        }
        this.notificacionesSvc.refresh();
        this.notify.success('Guardado', 'Políticas de acceso y bloqueo actualizadas.');
      },
      error: () => {
        this.saving.set(false);
        this.notify.error('Error', 'No se pudieron guardar las políticas de seguridad.');
      },
    });
  }

  minutosRestantes(bloqueadaHasta: string | null): number {
    if (!bloqueadaHasta) return 0;
    return Math.max(1, Math.ceil((new Date(bloqueadaHasta).getTime() - Date.now()) / 60000));
  }

  private tiempoRelativo(iso: string): string {
    const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Justo ahora';
    if (mins < 60) return `Hace ${mins} min`;
    const horas = Math.floor(mins / 60);
    if (horas < 24) return `Hace ${horas} h`;
    const dias = Math.floor(horas / 24);
    return `Hace ${dias} d`;
  }
}
