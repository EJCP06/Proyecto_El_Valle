import { apiErrorMessage } from '../../core/utils/http-error';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe } from '@angular/common';
import { LucideAngularModule, Users, House, ClipboardList, ChartPie, ChartBar, Search, FileSpreadsheet, FileText, SlidersHorizontal, Eraser, ShieldAlert, Loader } from 'lucide-angular';
import { ReportesService } from '../../core/services/reportes.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogoService, CatalogoNombre } from '../../core/services/catalogo.service';
import { AutocompleteSelectComponent, SelectOption } from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { CabeceraPaginaComponent } from '../../shared/components/cabecera-pagina/cabecera-pagina.component';
import {
  ColumnaTabla,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';
import {
  ConsultaInfo,
  ConsultaResultado,
  FiltroConsulta,
  FiltrosConsulta,
  FormatoExportacion,
  OpcionFiltro,
} from '../../core/models/usuario.model';

/** Etiquetas legibles para las columnas que devuelve el resumen agregado. */
const ETIQUETAS_RESUMEN: Record<string, string> = {
  etiqueta: 'Consejo',
  consejo: 'Consejo',
  sexo: 'Sexo',
  total: 'Total',
  hombres: 'Hombres',
  mujeres: 'Mujeres',
};

/**
 * Pantalla de consultas demográficas.
 *
 * Todo lo que se ve aquí sale del catálogo que publica el backend
 * (`GET /reportes/consultas`): los filtros, sus tipos y las columnas
 * disponibles. Por eso agregar una consulta nueva en `consultaCatalog.js`
 * la hace aparecer en esta pantalla sin tocar Angular.
 */
@Component({
  selector: 'app-reportes',
  standalone: true,
  imports: [
    FormsModule,
    DecimalPipe,
    LucideAngularModule,
    AutocompleteSelectComponent,
    CabeceraPaginaComponent,
    TablaDinamicaComponent,
  ],
  templateUrl: './reportes.component.html',
})
export class ReportesComponent implements OnInit {
  private readonly svc = inject(ReportesService);
  private readonly notify = inject(NotificationService);
  private readonly catalogos = inject(CatalogoService);
  readonly auth = inject(AuthService);

  // Iconos del catálogo de Lucide disponibles en esta versión.
  readonly Users = Users;
  readonly House = House;
  readonly ClipboardList = ClipboardList;
  readonly ChartPie = ChartPie;
  readonly ChartBar = ChartBar;
  readonly Search = Search;
  readonly FileSpreadsheet = FileSpreadsheet;
  readonly FileText = FileText;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly Eraser = Eraser;
  readonly ShieldAlert = ShieldAlert;
  readonly Loader = Loader;

  consultas: ConsultaInfo[] = [];
  consulta: ConsultaInfo | null = null;
  resultado: ConsultaResultado | null = null;

  filtros: FiltrosConsulta = {};
  columnasElegidas: string[] = [];
  limit = 25;
  page = 1;

  readonly cargandoCatalogo = signal(false);
  readonly cargando = signal(false);
  readonly exportando = signal<FormatoExportacion | null>(null);
  readonly panelColumnas = signal(false);

  readonly opcionesLimite = [10, 25, 50, 100];

  /** Opciones de los selects alimentados por catálogos, ya resueltas. */
  private readonly opcionesCatalogo = new Map<string, SelectOption[]>();

  ngOnInit(): void {
    this.cargandoCatalogo.set(true);
    this.svc.listarConsultas().subscribe({
      next: (r) => {
        this.consultas = r.data ?? [];
        this.cargandoCatalogo.set(false);
      },
      error: (e) => {
        this.cargandoCatalogo.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'No se pudieron cargar las consultas.'));
      },
    });
  }

  iconoDe(consulta: ConsultaInfo) {
    switch (consulta.slug) {
      case 'hogares':
        return House;
      case 'formularios':
        return ClipboardList;
      case 'personas':
        return Users;
      default:
        return consulta.tipo === 'agregado' ? ChartPie : ChartBar;
    }
  }

  // ── Selección de consulta ─────────────────────────────────────────────────

  elegir(consulta: ConsultaInfo): void {
    this.consulta = consulta;
    this.resultado = null;
    this.filtros = {};
    this.columnasElegidas = [...consulta.columnasPorDefecto];
    this.page = 1;
    this.panelColumnas.set(false);
    this.cargarCatalogosDeFiltros(consulta);
  }

  volverAlCatalogo(): void {
    this.consulta = null;
    this.resultado = null;
    this.filtros = {};
    this.panelColumnas.set(false);
  }

  /**
   * Descarga (una sola vez por consulta) los catálogos que alimentan los
   * selects de filtros: parentescos, estados civiles, niveles educativos…
   */
  private cargarCatalogosDeFiltros(consulta: ConsultaInfo): void {
    const pendientes = consulta.filtros
      .map((f) => f.catalogo)
      .filter((nombre): nombre is string => nombre !== null && nombre !== undefined)
      .filter((nombre) => !this.opcionesCatalogo.has(nombre));

    for (const nombre of [...new Set(pendientes)]) {
      this.catalogos.getActive(nombre as CatalogoNombre).subscribe({
        next: (r) => {
          this.opcionesCatalogo.set(
            nombre,
            (r.data ?? []).map((item) => ({ value: item.nombre, label: item.nombre })),
          );
        },
        // Un catálogo que falla no debe tumbar la pantalla: el filtro queda
        // como texto libre.
        error: () => this.opcionesCatalogo.set(nombre, []),
      });
    }
  }

  // ── Filtros ───────────────────────────────────────────────────────────────

  /** El consejo solo se ofrece al administrador: el voicing ya está acotado. */
  filtrosVisibles(): FiltroConsulta[] {
    if (!this.consulta) return [];
    return this.consulta.filtros.filter(
      (f) => f.tipo !== 'booleano' && !(f.universal && !this.auth.isAdmin()),
    );
  }

  filtrosBooleanos(): FiltroConsulta[] {
    return this.consulta?.filtros.filter((f) => f.tipo === 'booleano') ?? [];
  }

  tieneOpciones(filtro: FiltroConsulta): boolean {
    if (filtro.catalogo) return this.opcionesCatalogo.has(filtro.catalogo);
    return (filtro.opciones?.length ?? 0) > 0;
  }

  opcionesDe(filtro: FiltroConsulta): SelectOption[] {
    if (filtro.catalogo) {
      return this.opcionesCatalogo.get(filtro.catalogo) ?? [{ value: null, label: 'Cargando…' }];
    }
    return (filtro.opciones ?? []).map((o: OpcionFiltro) => ({ value: o.valor, label: o.label }));
  }

  placeholderDe(filtro: FiltroConsulta): string {
    switch (filtro.key) {
      case 'edadMin':
        return 'EJ: 1';
      case 'edadMax':
        return 'EJ: 15';
      case 'busqueda':
        return 'NOMBRE, CÉDULA…';
      default:
        return 'TODOS';
    }
  }

  valorFiltro(key: string): string {
    const valor = this.filtros[key];
    return valor === null || valor === undefined ? '' : String(valor);
  }

  asignar(key: string, valor: unknown): void {
    const texto = String(valor ?? '').trim();
    if (texto === '') {
      delete this.filtros[key];
      return;
    }
    this.filtros[key] = texto;
  }

  esActivo(key: string): boolean {
    return this.filtros[key] === true || this.filtros[key] === 'true';
  }

  alternarBooleano(key: string, valor: boolean): void {
    if (valor) {
      this.filtros[key] = true;
    } else {
      delete this.filtros[key];
    }
  }

  limpiar(): void {
    this.filtros = {};
    this.page = 1;
    this.consultar(1);
  }

  // ── Columnas ──────────────────────────────────────────────────────────────

  alternarColumna(key: string): void {
    const indice = this.columnasElegidas.indexOf(key);
    if (indice >= 0) {
      this.columnasElegidas.splice(indice, 1);
    } else {
      this.columnasElegidas.push(key);
    }
  }

  todasLasColumnas(): void {
    this.columnasElegidas = (this.consulta?.columnas ?? []).map((c) => c.key);
  }

  // ── Ejecución ─────────────────────────────────────────────────────────────

  consultar(page = 1): void {
    if (!this.consulta) return;

    this.page = page;
    this.cargando.set(true);

    this.svc
      .ejecutarConsulta(this.consulta.slug, {
        filtros: this.filtros,
        columnas: this.columnasElegidas,
        page,
        limit: this.limit,
      })
      .subscribe({
        next: (r) => {
          this.resultado = r.data;
          this.cargando.set(false);
        },
        error: (e) => {
          this.cargando.set(false);
          this.resultado = null;
          this.notify.error('No se pudo consultar', apiErrorMessage(e, 'Intenta de nuevo.'));
        },
      });
  }

  cambiarLimit(limit: number): void {
    this.limit = Number(limit);
    this.consultar(1);
  }

  exportar(formato: FormatoExportacion): void {
    if (!this.consulta) return;

    this.exportando.set(formato);
    this.svc
      .exportarConsulta(this.consulta.slug, { filtros: this.filtros, columnas: this.columnasElegidas }, formato)
      .subscribe({
        next: (blob) => {
          this.exportando.set(null);
          this.svc.guardarComo(blob, this.svc.nombreArchivo(this.consulta!.slug, formato), formato);
          this.notify.success('Listo', `El archivo se descargó correctamente.`);
        },
        error: (e) => {
          this.exportando.set(null);
          this.notify.error('No se pudo exportar', apiErrorMessage(e, 'Intenta de nuevo.'));
        },
      });
  }

  // ── Presentación ──────────────────────────────────────────────────────────

  totalRegistros(): number {
    if (!this.resultado) return 0;
    if (this.resultado.tipo === 'agregado') return this.resultado.resumen.length;
    return Number(this.resultado.totales?.['total'] ?? this.resultado.filas.length);
  }

  /** Columnas de la tabla de detalle según lo que devolvió la consulta. */
  columnasResultado(): ColumnaTabla<Record<string, unknown>>[] {
    return (this.resultado?.columnas ?? []).map((c) => ({
      clave: c.key,
      titulo: c.label,
      alineacion: 'left' as const,
      valor: (fila) => this.celda(fila[c.key]),
    }));
  }

  /** Columnas de la tabla de resumen agregado. */
  columnasResumenTabla(): ColumnaTabla<Record<string, unknown>>[] {
    return this.columnasResumen().map((c) => ({
      clave: c.key,
      titulo: c.label,
      alineacion: 'left' as const,
      valor: (fila) => this.celda(fila[c.key]),
      claseCelda: c.claveNumerica ? 'font-black' : '',
      claseHeader: c.claveNumerica ? 'text-blue-600' : '',
    }));
  }

  /** Tarjetas de resumen del encabezado (totales, hombres, mujeres, hogares…). */
  tarjetasTotales(): { label: string; valor: number }[] {
    const totales = this.resultado?.totales;
    if (!totales) return [];

    const orden = ['total', 'hombres', 'mujeres', 'hogares', 'consejos', 'menores', 'adultosmayores'];
    return orden
      .filter((clave) => totales[clave] !== undefined)
      .map((clave) => ({
        label: ETIQUETAS_RESUMEN[clave] ?? clave.charAt(0).toUpperCase() + clave.slice(1),
        valor: Number(totales[clave] ?? 0),
      }));
  }

  /**
   * Columnas del resumen agregado. Cuando la consulta declara franjas etarias
   * se usan para ponerles nombre legible a las columnas (`f_0_2` → "0 a 2 años").
   */
  columnasResumen(): { key: string; label: string; claveNumerica: boolean }[] {
    const resumen = this.resultado?.resumen ?? [];
    const claves = Object.keys(resumen[0] ?? {});

    if (this.consulta?.franjas?.length) {
      const inicial: { key: string; label: string; claveNumerica: boolean }[] = claves
        .filter((clave) => clave === 'consejo' || clave === 'etiqueta' || clave === 'total')
        .map((clave) => ({
          key: clave,
          label: ETIQUETAS_RESUMEN[clave] ?? clave,
          claveNumerica: clave === 'total',
        }));

      return [
        ...inicial,
        ...this.consulta.franjas.map((franja) => ({
          key: franja.columna,
          label: franja.etiqueta,
          claveNumerica: true,
        })),
      ];
    }

    return claves.map((clave) => ({
      key: clave,
      label: ETIQUETAS_RESUMEN[clave] ?? clave,
      claveNumerica: clave !== 'consejo' && clave !== 'etiqueta' && clave !== 'sexo',
    }));
  }

  /** Formato de celda: fechas, booleanos y vacíos se muestran legibles. */
  celda(valor: unknown): string {
    if (valor === null || valor === undefined || valor === '') return '—';
    if (valor instanceof Date) {
      return valor.toLocaleDateString('es-VE');
    }
    if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
    return String(valor);
  }
}
