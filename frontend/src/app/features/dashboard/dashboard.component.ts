import { Component, inject, OnInit, OnDestroy, signal, effect, AfterViewInit, ElementRef, ViewChildren, QueryList } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { ReportesService } from '../../core/services/reportes.service';
import { ThemeService } from '../../core/services/theme.service';
import Chart from 'chart.js/auto';
import {
  LucideAngularModule,
  Building2,
  Users,
  User,
  ClipboardList,
  Venus,
  Mars,
  Heart,
  Baby
} from 'lucide-angular';

interface StatsData {
  consejosCount: number;
  familiasCount: number;
  miembrosCount: number;
  formulariosCount: number;
  hombresCount: number;
  mujeresCount: number;
  adultosMayoresCount: number;
  ninosCount: number;
  familiasPorConsejo: { id: number; nombre: string; total: number }[];
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit, OnDestroy, AfterViewInit {
  auth     = inject(AuthService);
  reportes = inject(ReportesService);
  theme    = inject(ThemeService);

  constructor() {
    effect(() => {
      // Re-renderizar gráficas automáticamente al cambiar entre modo claro y oscuro
      this.theme.isDark();
      if (this.data()) {
        this.renderCharts();
      }
    });
  }

  @ViewChildren('barCanvas') barCanvas!: QueryList<ElementRef<HTMLCanvasElement>>;
  @ViewChildren('doughnutCanvas') doughnutCanvas!: QueryList<ElementRef<HTMLCanvasElement>>;

  data = signal<StatsData | null>(null);

  statCards = [
    { icon: Building2,     label: 'Consejos',     value: '—', color: '#0D9488' }, // Verde Comunitario
    { icon: Users,         label: 'Familias',     value: '—', color: '#D97706' }, // Ámbar Social
    { icon: User,          label: 'Miembros',     value: '—', color: '#10B981' }, // Verde Esmeralda
    { icon: ClipboardList, label: 'Formularios',  value: '—', color: '#F59E0B' }, // Oro Cálido
    { icon: Mars,          label: 'Hombres',      value: '—', color: '#3B82F6' }, // Azul Datos
    { icon: Venus,         label: 'Mujeres',      value: '—', color: '#D82777' }, // Rosa Frambuesa Muted
    { icon: Heart,         label: 'Adultos May.', value: '—', color: '#4F46E5' }, // Índigo Profundo
    { icon: Baby,          label: 'Niños',        value: '—', color: '#F59E0B' }, // Oro Cálido
  ];

  private charts: Chart[] = [];
  private chartTimers: ReturnType<typeof setTimeout>[] = [];

  ngOnInit() {
    this.reportes.getStats().subscribe({
      next: (r) => {
        if (r.success) {
          const d = r.data as StatsData;
          this.data.set(d);
          this.updateStats(d);
          this.chartTimers.push(setTimeout(() => this.renderCharts(), 50));
        }
      },
      error: () => {
        /* estadísticas no disponibles */
      },
    });
  }

  ngOnDestroy() {
    this.chartTimers.forEach((t) => clearTimeout(t));
    this.chartTimers = [];
    this.charts.forEach((c) => c.destroy());
    this.charts = [];
  }

  ngAfterViewInit() {
    this.chartTimers.push(setTimeout(() => this.renderCharts(), 100));
  }

  private updateStats(d: StatsData) {
    this.statCards = this.statCards.map((s) => {
      switch (s.label) {
        case 'Consejos':    return { ...s, value: String(d.consejosCount ?? '—') };
        case 'Familias':   return { ...s, value: String(d.familiasCount ?? '—') };
        case 'Miembros':   return { ...s, value: String(d.miembrosCount ?? '—') };
        case 'Formularios': return { ...s, value: String(d.formulariosCount ?? '—') };
        case 'Hombres':    return { ...s, value: String(d.hombresCount ?? '—') };
        case 'Mujeres':    return { ...s, value: String(d.mujeresCount ?? '—') };
        case 'Adultos May.': return { ...s, value: String(d.adultosMayoresCount ?? '—') };
        case 'Niños':      return { ...s, value: String(d.ninosCount ?? '—') };
        default: return s;
      }
    });
  }

  private renderCharts() {
    this.charts.forEach((c) => c.destroy());
    this.charts = [];

    const d = this.data();
    if (!d) return;

    const isDark = this.theme.isDark();
    const textColor = isDark ? '#FFFFFF' : '#1B365D';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(148, 163, 184, 0.35)';
    const sliceBorder = isDark ? '#111C33' : '#FFFFFF';
    const palette = ['#3B82F6', '#D82777', '#0D9488', '#F59E0B', '#4F46E5', '#10B981', '#2563EB', '#D97706'];
    const consejos = d.familiasPorConsejo ?? [];

    const barEl = this.barCanvas?.first?.nativeElement;
    if (barEl) {
      this.charts.push(new Chart(barEl, {
        type: 'bar',
        data: {
          labels: consejos.map((c) => c.nombre.replace('Consejo Comunal ', 'CC ')),
          datasets: [{
            label: 'Familias',
            data: consejos.map((c) => c.total),
            backgroundColor: consejos.map((_, idx) => palette[idx % palette.length]),
            borderRadius: 8,
            maxBarThickness: 42,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                stepSize: 1,
                color: textColor,
                font: { size: 12, weight: 600 },
              },
              grid: { color: gridColor },
            },
            x: {
              ticks: {
                color: textColor,
                font: { size: 11.5, weight: 600 },
              },
              grid: { display: false },
            },
          },
        },
      }));
    }

    const doughnutEl = this.doughnutCanvas?.first?.nativeElement;
    if (doughnutEl) {
      this.charts.push(new Chart(doughnutEl, {
        type: 'doughnut',
        data: {
          labels: ['Hombres', 'Mujeres'],
          datasets: [{
            data: [d.hombresCount, d.mujeresCount],
            backgroundColor: ['#3B82F6', '#D82777'],
            borderWidth: 2,
            borderColor: sliceBorder,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                font: { size: 13, weight: 700 },
                color: textColor,
                padding: 16,
                usePointStyle: true,
              },
            },
          },
        },
      }));
    }
  }
}

