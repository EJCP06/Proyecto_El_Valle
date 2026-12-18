import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { LucideAngularModule, ShieldCheck, Network, Flame, Save, Trash2, RefreshCw, Power, Lock, Globe, Activity, CheckCircle2, XCircle } from 'lucide-angular';
import { ConfiguracionService, IpIntento } from '../../core/services/configuracion.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfiguracionSistema } from '../../core/models/usuario.model';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaCeldaDirective,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

type TabId = 'seguridad' | 'entorno' | 'firewall';

@Component({
  selector: 'app-seguridad-red',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    LucideAngularModule,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
    TablaCeldaDirective,
  ],
  templateUrl: './seguridad-red.component.html'
})
export class SeguridadRedComponent implements OnInit {
  private cfg = inject(ConfiguracionService);
  private notify = inject(NotificationService);

  readonly ShieldCheck = ShieldCheck;
  readonly Network = Network;
  readonly Flame = Flame;
  readonly Save = Save;
  readonly Trash2 = Trash2;
  readonly RefreshCw = RefreshCw;
  readonly Power = Power;
  readonly Lock = Lock;
  readonly Globe = Globe;
  readonly Activity = Activity;
  readonly CheckCircle2 = CheckCircle2;
  readonly XCircle = XCircle;

  tabActiva = signal<TabId>('seguridad');
  loading = signal(true);
  ipIntentos = signal<IpIntento[]>([]);
  origenesPermitidos = '';

  tabs: { id: TabId; label: string; icon: any }[] = [
    { id: 'seguridad', label: 'Seguridad', icon: ShieldCheck },
    { id: 'entorno', label: 'Entorno de Red', icon: Network },
    { id: 'firewall', label: 'Firewall / IPs', icon: Flame },
  ];

  readonly columnasIp: ColumnaTabla<IpIntento>[] = [
    { clave: 'ip', titulo: 'IP', alineacion: 'left' },
    { clave: 'intentos_fallidos', titulo: 'Intentos fallidos' },
    { clave: 'estado', titulo: 'Estado' },
    { clave: 'bloqueada_hasta', titulo: 'Bloqueada hasta' },
    { clave: 'acciones', titulo: 'Acciones' },
  ];

  private configs = signal<ConfiguracionSistema[]>([]);

  camposToggle: any[] = [];
  camposNumero: any[] = [];

  ngOnInit(): void {
    this.load();
    this.cargarIpIntentos();
  }

  load(): void {
    this.loading.set(true);
    this.cfg.getAll().subscribe({
      next: (res) => {
        this.configs.set(res.data);
        this.armarCampos();
        this.origenesPermitidos = this.getValor('ORIGENES_PERMITIDOS') ?? '';
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.notify.error('Error', 'No se pudo cargar la configuración.');
      }
    });
  }

  private getValor(clave: string): string | null {
    return this.configs().find(c => c.clave === clave)?.valor ?? null;
  }

  private armarCampos(): void {
    this.camposToggle = [
      {
        clave: 'IP_VALIDACION',
        label: 'Validación de IPs',
        descripcion: 'Habilita la validación y el bloqueo automático de direcciones IP.',
        tipo: 'toggle',
        icon: ShieldCheck,
        iconBg: 'bg-blue-50 dark:bg-blue-500/10',
        iconColor: 'text-blue-600 dark:text-blue-400',
        value: signal(this.getValor('IP_VALIDACION') ?? 'true'),
      },
      {
        clave: 'MODO_MANTENIMIENTO',
        label: 'Modo mantenimiento',
        descripcion: 'Deshabilita temporalmente el acceso general al sistema.',
        tipo: 'toggle',
        icon: Power,
        iconBg: 'bg-amber-50 dark:bg-amber-500/10',
        iconColor: 'text-amber-600 dark:text-amber-400',
        value: signal(this.getValor('MODO_MANTENIMIENTO') ?? 'false'),
      },
      {
        clave: 'REGISTRO_ABIERTO',
        label: 'Registro abierto',
        descripcion: 'Permite el registro de nuevos usuarios en el sistema.',
        tipo: 'toggle',
        icon: Lock,
        iconBg: 'bg-emerald-50 dark:bg-emerald-500/10',
        iconColor: 'text-emerald-600 dark:text-emerald-400',
        value: signal(this.getValor('REGISTRO_ABIERTO') ?? 'true'),
      },
    ];
    this.camposNumero = [
      {
        clave: 'MAX_INTENTOS_LOGIN',
        label: 'Intentos máximos de login',
        descripcion: 'Intentos fallidos antes de bloquear la IP temporalmente.',
        tipo: 'numero',
        icon: Activity,
        iconBg: 'bg-rose-50 dark:bg-rose-500/10',
        iconColor: 'text-rose-600 dark:text-rose-400',
        value: signal(this.getValor('MAX_INTENTOS_LOGIN') ?? '3'),
      },
      {
        clave: 'TIEMPO_BLOQUEO_MIN',
        label: 'Tiempo de bloqueo (minutos)',
        descripcion: 'Minutos que dura el bloqueo tras exceder los intentos fallidos.',
        tipo: 'numero',
        icon: Lock,
        iconBg: 'bg-violet-50 dark:bg-violet-500/10',
        iconColor: 'text-violet-600 dark:text-violet-400',
        value: signal(this.getValor('TIEMPO_BLOQUEO_MIN') ?? '15'),
      },
    ];
  }

  toggleCampo(campo: any): void {
    const anterior = campo.value();
    const nuevo = anterior === 'true' ? 'false' : 'true';
    campo.value.set(nuevo);
    this.guardarCampo(campo, anterior);
  }

  guardarCampo(campo: any, valorAnterior?: string): void {
    const valor = String(campo.value());
    this.cfg.update(campo.clave, valor).subscribe({
      next: () => this.notify.success('Guardado', `${campo.label} actualizado.`),
      error: () => {
        if (valorAnterior !== undefined) campo.value.set(valorAnterior);
        this.notify.error('Error', `No se pudo guardar ${campo.label}.`);
      },
    });
  }

  guardarOrigenes(): void {
    this.cfg.update('ORIGENES_PERMITIDOS', this.origenesPermitidos).subscribe({
      next: () => this.notify.success('Guardado', 'Orígenes CORS actualizados. El backend los aplica en 60 segundos.'),
      error: () => this.notify.error('Error', 'No se pudieron guardar los orígenes.'),
    });
  }

  cargarIpIntentos(): void {
    this.cfg.getIpIntentos().subscribe({
      next: (res) => this.ipIntentos.set(res.data),
      error: () => this.notify.error('Error', 'No se pudieron cargar las IPs.'),
    });
  }

  estaBloqueada(item: IpIntento): boolean {
    return !!item.bloqueada_hasta && new Date(item.bloqueada_hasta) > new Date();
  }

  async desbloquear(ip: string): Promise<void> {
    const ok = await this.notify.confirm('¿Desbloquear IP?', `Se eliminará el registro de "${ip}" y podrá volver a intentar iniciar sesión.`);
    if (!ok) return;
    this.cfg.desbloquearIp(ip).subscribe({
      next: () => {
        this.notify.success('IP desbloqueada', `La IP ${ip} fue desbloqueada.`);
        this.cargarIpIntentos();
      },
      error: () => this.notify.error('Error', 'No se pudo desbloquear la IP.'),
    });
  }
}
