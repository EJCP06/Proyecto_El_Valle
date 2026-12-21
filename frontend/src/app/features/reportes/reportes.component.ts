import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import {
  LucideAngularModule,
  BarChart3,
  Search,
  FileSpreadsheet,
  FileText,
  Eraser,
  Bookmark,
  Plus,
  Trash2,
  Check,
  ChevronDown,
  Filter,
  Columns3,
  Download,
  X,
  XCircle,
} from 'lucide-angular';
import {
  ReportesService,
  ConstructorMetadatos,
  ConstructorConsultaPayload,
  ConstructorResultado,
  ReportePlantilla,
  FormularioReporteMeta,
  ReglaFiltroReporte,
} from '../../core/services/reportes.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../shared/services/confirm.service';
import { apiErrorMessage } from '../../core/utils/http-error';
import { FormatoExportacion } from '../../core/models/usuario.model';
import {
  AutocompleteSelectComponent,
  SelectOption,
} from '../../shared/components/autocomplete-select/autocomplete-select.component';
import { DatePickerComponent } from '../../shared/components/date-picker/date-picker.component';
import {
  ColumnaTabla,
  TablaDinamicaComponent,
} from '../../shared/components/tabla-dinamica/tabla-dinamica.component';

interface CampoFiltrableMeta {
  clave: string;
  etiqueta: string;
  grupo: string;
  tipo: 'select' | 'numero' | 'texto' | 'fecha' | 'yes_no';
  opciones?: SelectOption[];
}

@Component({
  selector: 'app-reportes',
  standalone: true,
  imports: [
    FormsModule,
    DecimalPipe,
    LucideAngularModule,
    AutocompleteSelectComponent,
    DatePickerComponent,
    TablaDinamicaComponent,
  ],
  templateUrl: './reportes.component.html',
})
export class ReportesComponent implements OnInit {
  private readonly svc = inject(ReportesService);
  private readonly notify = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthService);

  readonly BarChart3 = BarChart3;
  readonly Search = Search;
  readonly FileSpreadsheet = FileSpreadsheet;
  readonly FileText = FileText;
  readonly Eraser = Eraser;
  readonly Bookmark = Bookmark;
  readonly Plus = Plus;
  readonly Trash2 = Trash2;
  readonly Check = Check;
  readonly ChevronDown = ChevronDown;
  readonly Filter = Filter;
  readonly Columns3 = Columns3;
  readonly Download = Download;
  readonly X = X;
  readonly XCircle = XCircle;

  readonly cargandoMeta = signal(true);
  readonly consultando = signal(false);
  readonly exportando = signal<FormatoExportacion | null>(null);

  readonly meta = signal<ConstructorMetadatos | null>(null);
  readonly plantillas = signal<ReportePlantilla[]>([]);
  readonly plantillaActiva = signal<ReportePlantilla | null>(null);
  readonly resultado = signal<ConstructorResultado | null>(null);

  readonly mostrarSelectorColumnas = signal(false);
  readonly mostrarDropdownFormularios = signal(false);

  // Estado del constructor (100% genérico)
  incluirFormularios = signal(false);
  formularioIds = signal<number[]>([]);
  incluirSinResponder = true; // Toggle activo = muestra todas ("Sin responder"); desactivado = solo quienes respondieron
  reglas: ReglaFiltroReporte[] = [];
  columnasSeleccionadas = signal<string[]>([]);

  page = 1;
  limit = 7;

  // Modal Guardar Plantilla
  readonly showPlantillaModal = signal(false);
  readonly guardandoPlantilla = signal(false);
  plantillaModo: 'crear' | 'actualizar' = 'crear';
  plantillaForm = {
    nombre: '',
    descripcion: '',
    tituloExport: '',
    institucion: '',
  };

  // Modal Exportar (PDF / Excel)
  readonly showExportModal = signal(false);
  exportFormato: FormatoExportacion = 'pdf';
  exportTitulo = 'Reporte de Comunidad';
  exportInstitucion = '';

  readonly siNoOptions: SelectOption[] = [
    { value: 'true', label: 'Sí' },
    { value: 'false', label: 'No' },
  ];

  readonly rolOptions: SelectOption[] = [
    { value: 'jefe', label: 'Jefe de familia' },
    { value: 'familiar', label: 'Familiar' },
  ];

  readonly formularioOptions = computed<SelectOption[]>(() =>
    (this.meta()?.formularios ?? []).map((f) => ({
      value: f.id,
      label: f.titulo,
    })),
  );

  readonly formulariosSeleccionados = computed<FormularioReporteMeta[]>(() => {
    if (!this.incluirFormularios()) return [];
    const ids = new Set(this.formularioIds());
    if (ids.size === 0) return [];
    return (this.meta()?.formularios ?? []).filter((f) => ids.has(f.id));
  });

  /** Todos los campos filtrables: Base + Catálogos dinámicos + Preguntas del formulario elegido */
  readonly camposFiltrables = computed<CampoFiltrableMeta[]>(() => {
    const m = this.meta();
    if (!m) return [];

    const lista: CampoFiltrableMeta[] = [
      {
        clave: 'consejo',
        etiqueta: 'Consejo Comunal',
        grupo: 'Datos de la persona y familia',
        tipo: 'select',
        opciones: m.consejos.map((c) => ({ value: String(c.id), label: c.nombre })),
      },
      { clave: 'edad', etiqueta: 'Edad', grupo: 'Datos de la persona y familia', tipo: 'numero' },
      { clave: 'rol_familia', etiqueta: 'Rol familiar (Jefe / Familiar)', grupo: 'Datos de la persona y familia', tipo: 'select', opciones: this.rolOptions },
      { clave: 'nombres', etiqueta: 'Nombres', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'apellidos', etiqueta: 'Apellidos', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'cedula', etiqueta: 'Cédula', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'fecha_nacimiento', etiqueta: 'Fecha de nacimiento', grupo: 'Datos de la persona y familia', tipo: 'fecha' },
      { clave: 'telefono', etiqueta: 'Teléfono', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'email', etiqueta: 'Correo electrónico', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'familia', etiqueta: 'Familia', grupo: 'Datos de la persona y familia', tipo: 'texto' },
      { clave: 'direccion', etiqueta: 'Dirección', grupo: 'Datos de la persona y familia', tipo: 'texto' },
    ];

    for (const cat of m.catalogos) {
      lista.push({
        clave: `cat:${cat.slug}`,
        etiqueta: cat.nombre,
        grupo: 'Catálogos',
        tipo: 'select',
        opciones: cat.opciones,
      });
    }

    const forms = this.formulariosSeleccionados();
    for (const form of forms) {
      for (const p of form.preguntas) {
        let tipo: CampoFiltrableMeta['tipo'] = 'texto';
        let opciones: SelectOption[] | undefined;
        if (p.tipo === 'yes_no') {
          tipo = 'yes_no';
          opciones = this.siNoOptions;
        } else if (p.tipo === 'select' || p.tipo === 'radio' || p.tipo === 'checkbox') {
          tipo = 'select';
          opciones = (p.opciones ?? []).map((o) => ({ value: o, label: o }));
        } else if (p.tipo === 'number') {
          tipo = 'numero';
        } else if (p.tipo === 'date') {
          tipo = 'fecha';
        }
        lista.push({
          clave: `form:${p.id}`,
          etiqueta: p.etiqueta,
          grupo: `Formulario: ${form.titulo}`,
          tipo,
          opciones,
        });
      }
    }

    return lista;
  });

  readonly camposFiltrablesOptions = computed<SelectOption[]>(() =>
    this.camposFiltrables().map((c) => ({ value: c.clave, label: c.etiqueta, group: c.grupo })),
  );

  readonly columnasTabla = computed<ColumnaTabla<Record<string, any>>[]>(() => {
    const res = this.resultado();
    if (!res) return [];
    return res.columnas.map((c) => ({
      clave: c.key,
      titulo: c.label,
      valor: (fila: Record<string, any>) => fila[c.key] ?? '---',
    }));
  });

  canExportar(): boolean {
    return this.auth.hasPermission('reportes', 'exportar');
  }

  canManagePlantillas(): boolean {
    return this.auth.hasPermission('reportes', 'plantillas');
  }

  ngOnInit(): void {
    this.cargarInicial();
  }

  private cargarInicial(): void {
    this.cargandoMeta.set(true);
    this.svc.getConstructorMetadatos().subscribe({
      next: (r) => {
        const data = r.data;
        this.meta.set(data);
        this.columnasSeleccionadas.set([]);
        this.resultado.set(null);
        this.cargandoMeta.set(false);
        this.cargarPlantillas();
      },
      error: (e) => {
        this.cargandoMeta.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'No se pudieron cargar los datos de reportes.'));
      },
    });
  }

  cargarPlantillas(): void {
    this.svc.listarPlantillas().subscribe({
      next: (r) => this.plantillas.set(r.data ?? []),
      error: () => this.plantillas.set([]),
    });
  }

  // ── Reglas dinámicas ─────────────────────────────────────────────────────

  agregarRegla(): void {
    this.reglas.push({ campo: '', operador: 'igual', valor: '', valorHasta: '' });
  }

  eliminarRegla(idx: number): void {
    this.reglas.splice(idx, 1);
  }

  metaCampo(clave: string): CampoFiltrableMeta | undefined {
    return this.camposFiltrables().find((c) => c.clave === clave);
  }

  onCampoReglaChange(regla: ReglaFiltroReporte, nuevoCampo: string): void {
    regla.campo = nuevoCampo || '';
    regla.valor = '';
    regla.valorHasta = '';
    const info = this.metaCampo(regla.campo);
    if (info?.tipo === 'texto') {
      regla.operador = 'contiene';
    } else if (info?.tipo === 'numero') {
      regla.operador = 'entre';
    } else {
      regla.operador = 'igual';
    }

    // Marcar automáticamente la columna correspondiente en la tabla
    if (regla.campo) {
      const claveCol = regla.campo === 'cat:sexos' ? 'sexo' : regla.campo;
      const actuales = this.columnasSeleccionadas();
      if (!actuales.includes(claveCol)) {
        this.columnasSeleccionadas.set([...actuales, claveCol]);
      }
    }
  }

  operadoresPara(clave: string): SelectOption[] {
    const tipo = this.metaCampo(clave)?.tipo;
    if (tipo === 'numero') {
      return [
        { value: 'entre', label: 'Entre dos valores' },
        { value: 'igual', label: 'Sea igual a' },
        { value: 'mayor_igual', label: 'Mayor o igual que' },
        { value: 'menor_igual', label: 'Menor o igual que' },
        { value: 'diferente', label: 'No sea igual a' },
      ];
    }
    if (tipo === 'fecha') {
      return [
        { value: 'entre', label: 'Entre dos fechas' },
        { value: 'igual', label: 'Sea igual a' },
        { value: 'mayor_igual', label: 'Desde la fecha' },
        { value: 'menor_igual', label: 'Hasta la fecha' },
      ];
    }
    if (tipo === 'texto') {
      return [
        { value: 'contiene', label: 'Contenga el texto' },
        { value: 'igual', label: 'Sea igual a' },
        { value: 'diferente', label: 'No sea igual a' },
      ];
    }
    return [
      { value: 'igual', label: 'Sea igual a' },
      { value: 'diferente', label: 'No sea igual a' },
    ];
  }

  // ── Formularios (selección múltiple con checkboxes) ──────────────────────

  onToggleIncluirFormularios(activo: boolean): void {
    this.incluirFormularios.set(activo);
    if (!activo) {
      this.mostrarDropdownFormularios.set(false);
      this.limpiarFormularios();
    }
  }

  toggleFormulario(id: number): void {
    const actuales = this.formularioIds();
    const form = (this.meta()?.formularios ?? []).find((f) => f.id === id);
    const pregKeys = new Set((form?.preguntas ?? []).map((p) => `form:${p.id}`));

    if (actuales.includes(id)) {
      const nuevos = actuales.filter((x) => x !== id);
      this.formularioIds.set(nuevos);
      this.reglas = this.reglas.filter((r) => !pregKeys.has(r.campo));
      this.columnasSeleccionadas.set(this.columnasSeleccionadas().filter((k) => !pregKeys.has(k)));
      if (nuevos.length === 0) {
        this.incluirSinResponder = true;
      }
    } else {
      this.formularioIds.set([...actuales, id]);
      const colsActuales = this.columnasSeleccionadas();
      const porAgregar = [...pregKeys].filter((k) => !colsActuales.includes(k));
      this.columnasSeleccionadas.set([...colsActuales, ...porAgregar]);
    }
    if (this.columnasSeleccionadas().length > 0) {
      this.consultar(1);
    } else {
      this.resultado.set(null);
    }
  }

  onToggleSinResponder(valor: boolean): void {
    this.incluirSinResponder = valor;
    if (this.columnasSeleccionadas().length > 0) {
      this.consultar(1);
    }
  }

  limpiarFormularios(): void {
    this.formularioIds.set([]);
    this.incluirSinResponder = true;
    this.reglas = this.reglas.filter((r) => !r.campo.startsWith('form:'));
    this.columnasSeleccionadas.set(this.columnasSeleccionadas().filter((k) => !k.startsWith('form:')));
    if (this.columnasSeleccionadas().length > 0) {
      this.consultar(1);
    } else {
      this.resultado.set(null);
    }
  }

  resumenFormulariosSeleccionados(): string {
    const sel = this.formulariosSeleccionados();
    if (sel.length === 0) return 'Ninguno (solo datos de las personas)';
    if (sel.length <= 2) return sel.map((f) => f.titulo).join(', ');
    return `${sel.length} formularios seleccionados`;
  }

  // ── Columnas ─────────────────────────────────────────────────────────────

  isColumnaActiva(clave: string): boolean {
    return this.columnasSeleccionadas().includes(clave);
  }

  toggleColumna(clave: string): void {
    const curr = this.columnasSeleccionadas();
    if (curr.includes(clave)) {
      this.columnasSeleccionadas.set(curr.filter((c) => c !== clave));
    } else {
      this.columnasSeleccionadas.set([...curr, clave]);
    }
  }

  limpiarTodasColumnas(): void {
    this.columnasSeleccionadas.set([]);
  }

  seleccionarColumnasBasicas(): void {
    const basicas = (this.meta()?.columnasBase ?? [])
      .filter((c) => c.defecto)
      .map((c) => c.clave);
    const formCols = this.formulariosSeleccionados().flatMap((f) => f.preguntas.map((p) => `form:${p.id}`));
    this.columnasSeleccionadas.set([...basicas, ...formCols]);
  }

  seleccionarTodasColumnas(): void {
    const base = (this.meta()?.columnasBase ?? []).map((c) => c.clave);
    const cats = (this.meta()?.catalogos ?? [])
      .filter((c) => c.slug !== 'sexos')
      .map((c) => `cat:${c.slug}`);
    const formCols = this.formulariosSeleccionados().flatMap((f) => f.preguntas.map((p) => `form:${p.id}`));
    this.columnasSeleccionadas.set([...base, ...cats, ...formCols]);
  }

  // ── Consulta ─────────────────────────────────────────────────────────────

  buildPayload(incluirPaginacion = true): ConstructorConsultaPayload {
    const reglasLimpias: ReglaFiltroReporte[] = [];
    for (const r of this.reglas) {
      if (!r.campo) continue;
      const tipo = this.metaCampo(r.campo)?.tipo;
      const v1 = String(r.valor ?? '').trim();
      const v2 = String(r.valorHasta ?? '').trim();

      if (tipo === 'numero' || tipo === 'fecha') {
        if (v1 && v2) {
          reglasLimpias.push({ campo: r.campo, operador: 'entre', valor: v1, valorHasta: v2 });
        } else if (v1) {
          reglasLimpias.push({ campo: r.campo, operador: 'mayor_igual', valor: v1 });
        } else if (v2) {
          reglasLimpias.push({ campo: r.campo, operador: 'menor_igual', valor: v2 });
        }
      } else if (tipo === 'texto') {
        if (v1) {
          reglasLimpias.push({ campo: r.campo, operador: 'contiene', valor: v1 });
        }
      } else if (v1) {
        reglasLimpias.push({ campo: r.campo, operador: 'igual', valor: v1 });
      }
    }

    const formIdsActivos = this.incluirFormularios() ? [...this.formularioIds()] : [];
    return {
      reglas: reglasLimpias,
      formularioIds: formIdsActivos,
      soloRespondidos: formIdsActivos.length > 0 ? !this.incluirSinResponder : false,
      columnas: [...this.columnasSeleccionadas()],
      ...(incluirPaginacion ? { page: this.page, limit: this.limit } : {}),
    };
  }

  consultar(pagina = 1): void {
    if (this.columnasSeleccionadas().length === 0) {
      this.notify.error('Sin columnas', 'Marca al menos una columna en el Paso 3 para ver resultados.');
      return;
    }
    this.page = pagina;
    this.consultando.set(true);
    this.svc.consultarConstructor(this.buildPayload(true)).subscribe({
      next: (r) => {
        this.resultado.set(r.data);
        this.consultando.set(false);
      },
      error: (e) => {
        this.consultando.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo ejecutar la consulta.'));
      },
    });
  }

  onPaginaChange(nuevaPagina: number): void {
    this.consultar(nuevaPagina);
  }

  limpiarFiltros(): void {
    this.plantillaActiva.set(null);
    this.reglas = [];
    this.incluirFormularios.set(false);
    this.formularioIds.set([]);
    this.incluirSinResponder = true;
    this.exportTitulo = 'Reporte de Comunidad';
    this.exportInstitucion = '';
    this.columnasSeleccionadas.set([]);
    this.resultado.set(null);
  }

  // ── Plantillas guardadas ─────────────────────────────────────────────────

  aplicarPlantilla(p: ReportePlantilla): void {
    this.plantillaActiva.set(p);
    const cfg = p.configuracion || {};
    const ids = Array.isArray(cfg.formularioIds)
      ? cfg.formularioIds.map(Number).filter((n) => n > 0)
      : (cfg.formularioId ? [Number(cfg.formularioId)] : []);
    this.incluirFormularios.set(ids.length > 0);
    this.formularioIds.set(ids);
    this.incluirSinResponder = !Boolean(cfg.soloRespondidos);
    this.reglas = Array.isArray(cfg.reglas)
      ? cfg.reglas.map((r) => {
          if (r.operador === 'menor_igual') {
            return { campo: r.campo, operador: 'entre', valor: '', valorHasta: r.valor };
          }
          return { ...r };
        })
      : [];

    if (Array.isArray(cfg.columnas) && cfg.columnas.length > 0) {
      this.columnasSeleccionadas.set([...cfg.columnas]);
    } else {
      this.seleccionarColumnasBasicas();
    }

    this.exportTitulo = p.tituloExport || p.nombre;
    this.exportInstitucion = p.institucion || '';
    this.consultar(1);
  }

  abrirModalPlantilla(modo: 'crear' | 'actualizar'): void {
    this.plantillaModo = modo;
    const activa = this.plantillaActiva();
    if (modo === 'actualizar' && activa) {
      this.plantillaForm = {
        nombre: activa.nombre,
        descripcion: activa.descripcion || '',
        tituloExport: activa.tituloExport || this.exportTitulo,
        institucion: activa.institucion || this.exportInstitucion,
      };
    } else {
      this.plantillaForm = {
        nombre: '',
        descripcion: '',
        tituloExport: this.exportTitulo,
        institucion: this.exportInstitucion,
      };
    }
    this.showPlantillaModal.set(true);
  }

  guardarPlantilla(): void {
    const nombre = this.plantillaForm.nombre.trim();
    if (!nombre) {
      this.notify.error('Dato requerido', 'Ingresa un nombre para la plantilla.');
      return;
    }

    this.guardandoPlantilla.set(true);
    const body = {
      nombre,
      descripcion: this.plantillaForm.descripcion.trim(),
      tituloExport: this.plantillaForm.tituloExport.trim() || nombre,
      institucion: this.plantillaForm.institucion.trim(),
      configuracion: this.buildPayload(false),
    };

    const activa = this.plantillaActiva();
    const obs =
      this.plantillaModo === 'actualizar' && activa
        ? this.svc.actualizarPlantilla(activa.id, body)
        : this.svc.crearPlantilla(body);

    obs.subscribe({
      next: (r) => {
        this.guardandoPlantilla.set(false);
        this.showPlantillaModal.set(false);
        if (r.data) {
          this.plantillaActiva.set(r.data);
          this.exportTitulo = r.data.tituloExport || r.data.nombre;
          this.exportInstitucion = r.data.institucion || '';
        }
        this.notify.success(
          this.plantillaModo === 'actualizar' ? 'Plantilla actualizada' : 'Plantilla guardada',
          'Podrás reutilizar y editar esta plantilla cuando la necesites.',
        );
        this.cargarPlantillas();
      },
      error: (e) => {
        this.guardandoPlantilla.set(false);
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo guardar la plantilla.'));
      },
    });
  }

  async eliminarPlantilla(p: ReportePlantilla, event?: Event): Promise<void> {
    event?.stopPropagation();
    const ok = await this.confirm.ask({
      tone: 'danger',
      titulo: 'Eliminar plantilla',
      mensaje: `Se eliminará la plantilla "${p.nombre}".`,
      resaltado: p.nombre,
      confirmarTexto: 'Eliminar',
    });
    if (!ok) return;

    this.svc.eliminarPlantilla(p.id).subscribe({
      next: () => {
        if (this.plantillaActiva()?.id === p.id) {
          this.plantillaActiva.set(null);
        }
        this.notify.success('Plantilla eliminada');
        this.cargarPlantillas();
      },
      error: (e) => {
        this.notify.error('Error', apiErrorMessage(e, 'No se pudo eliminar la plantilla.'));
      },
    });
  }

  // ── Exportación PDF / Excel ──────────────────────────────────────────────

  abrirModalExportar(formato: FormatoExportacion): void {
    if (this.columnasSeleccionadas().length === 0) {
      this.notify.error('Sin columnas', 'Marca al menos una columna en el Paso 3 antes de descargar.');
      return;
    }
    this.exportFormato = formato;
    if (!this.exportTitulo.trim()) {
      this.exportTitulo = this.plantillaActiva()?.tituloExport || this.plantillaActiva()?.nombre || 'Reporte de Comunidad';
    }
    this.showExportModal.set(true);
  }

  confirmarExportacion(): void {
    const formato = this.exportFormato;
    const titulo = this.exportTitulo.trim() || 'Reporte de Comunidad';
    const institucion = this.exportInstitucion.trim();

    this.exportando.set(formato);
    const payload: ConstructorConsultaPayload = {
      ...this.buildPayload(false),
      titulo,
      institucion,
    };

    this.svc.exportarConstructor(payload, formato).subscribe({
      next: (blob) => {
        const slug = titulo
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 48) || 'reporte';
        this.svc.guardarComo(blob, this.svc.nombreArchivo(slug, formato), formato);
        this.exportando.set(null);
        this.showExportModal.set(false);
        this.notify.success('Exportación lista', `Se descargó el archivo ${formato.toUpperCase()}.`);
      },
      error: (e) => {
        this.exportando.set(null);
        this.notify.error('Error al exportar', apiErrorMessage(e, 'No se pudo generar el archivo.'));
      },
    });
  }

  get catalogosSinSexo() {
    return (this.meta()?.catalogos ?? []).filter((c) => c.slug !== 'sexos');
  }
}
