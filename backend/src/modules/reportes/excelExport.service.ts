import * as ExcelJS from 'exceljs';

const AZUL = 'FF1B365D';
const GRIS = 'FF64748B';

function anchoPorTexto(valor: any): number {
  const texto = valor === null || valor === undefined ? '' : String(valor);
  return Math.min(Math.max(texto.length + 2, 10), 45);
}

async function generarExcel(resultado: any, contexto: any = {}): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = contexto.nombreSistema || 'El Valle';
  libro.created = new Date();

  const hoja = libro.addWorksheet(recortar(resultado.label, 31), {
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  hoja.mergeCells('A1:D1');
  const titulo = hoja.getCell('A1');
  titulo.value = resultado.label.toUpperCase();
  titulo.font = { size: 14, bold: true, color: { argb: AZUL } };
  titulo.alignment = { vertical: 'middle' };
  hoja.getRow(1).height = 24;

  hoja.mergeCells('A2:D2');
  const sistema = hoja.getCell('A2');
  sistema.value = contexto.institucion
    ? `${contexto.nombreSistema || 'El Valle — Gestión Comunal'} · Dirigido a: ${contexto.institucion}`
    : (contexto.nombreSistema || 'El Valle — Gestión Comunal');
  sistema.font = { size: 10, bold: true, color: { argb: GRIS } };

  const criterios =
    resultado.criterios && resultado.criterios.length > 0
      ? resultado.criterios.join('  ·  ')
      : 'Sin filtros aplicados (todas las familias a las que tiene acceso)';

  hoja.mergeCells('A3:D3');
  const celdaCriterios = hoja.getCell('A3');
  celdaCriterios.value = `Criterios: ${criterios}`;
  celdaCriterios.font = { size: 10, color: { argb: GRIS } };

  hoja.mergeCells('A4:D4');
  const celdaGenerado = hoja.getCell('A4');
  celdaGenerado.value = `Generado: ${formatearFecha(new Date())} · Por: ${contexto.usuario || 'sistema'}`;
  celdaGenerado.font = { size: 10, color: { argb: GRIS } };

  if (resultado.columnas.length === 0) {
    hoja.getCell('A6').value = 'Esta consulta no devuelve detalle, solo indicadores resumidos.';
    hoja.getCell('A6').font = { italic: true, color: { argb: GRIS } };
    agregarResumen(libro, resultado);
    return Buffer.from((await libro.xlsx.writeBuffer()) as any);
  }

  const filaHeader = hoja.getRow(6);
  resultado.columnas.forEach((columna: any, indice: number) => {
    const celda = filaHeader.getCell(indice + 1);
    celda.value = columna.label;
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  filaHeader.height = 22;

  resultado.filas.forEach((fila: any) => {
    const valores = resultado.columnas.map((columna: any) => normalizar(fila[columna.key]));
    const nuevaFila = hoja.addRow(valores);
    nuevaFila.eachCell((celda) => {
      celda.alignment = { vertical: 'middle' };
    });
  });

  hoja.autoFilter = {
    from: { row: 6, column: 1 },
    to: { row: 6, column: resultado.columnas.length },
  };

  resultado.columnas.forEach((columna: any, indice: number) => {
    const largos = resultado.filas
      .slice(0, 500)
      .map((fila: any) => anchoPorTexto(fila[columna.key]));
    hoja.getColumn(indice + 1).width = Math.min(
      Math.max(anchoPorTexto(columna.label), ...largos, 12),
      45,
    );
  });

  const totalFila = hoja.addRow([
    ...resultado.columnas.map((c: any, i: number) => (i === 0 ? `TOTAL: ${resultado.filas.length}` : null)),
  ]);
  totalFila.eachCell((celda) => {
    celda.font = { bold: true };
    celda.border = { top: { style: 'thin' } };
  });

  agregarResumen(libro, resultado);
  return Buffer.from((await libro.xlsx.writeBuffer()) as any);
}

const ETIQUETAS_INDICADOR: Record<string, string> = {
  totalPersonas: 'Personas encontradas',
  totalFamilias: 'Familias',
  hombres: 'Hombres',
  mujeres: 'Mujeres',
  respondidos: 'Respondidos',
  sinResponder: 'Sin responder',
};

function agregarResumen(libro: ExcelJS.Workbook, resultado: any) {
  if (!resultado.resumen) return;
  const esLista = Array.isArray(resultado.resumen);
  if (esLista && resultado.resumen.length === 0) return;
  if (!esLista && (typeof resultado.resumen !== 'object' || Object.keys(resultado.resumen).length === 0)) return;

  const hoja = libro.addWorksheet('Resumen');
  hoja.columns = [
    { header: 'Indicador', key: 'etiqueta', width: 34 },
    { header: 'Detalle', key: 'valor', width: 22 },
  ];
  hoja.getRow(1).eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
  });

  if (esLista) {
    for (const fila of resultado.resumen) {
      for (const [clave, valor] of Object.entries(fila)) {
        hoja.addRow({ etiqueta: ETIQUETAS_INDICADOR[clave] || clave, valor: normalizar(valor) });
      }
      hoja.addRow({});
    }
  } else {
    for (const [clave, valor] of Object.entries(resultado.resumen)) {
      if (valor === undefined) continue;
      hoja.addRow({ etiqueta: ETIQUETAS_INDICADOR[clave] || clave, valor: normalizar(valor) });
    }
  }
}

function normalizar(valor: any): any {
  if (valor === null || valor === undefined) return '';
  if (valor instanceof Date) return formatearFecha(valor);
  return valor;
}

function recortar(texto: string, maximo: number): string {
  return texto.length > maximo ? texto.slice(0, maximo) : texto;
}

function formatearFecha(fecha: any): string {
  return new Date(fecha).toLocaleString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function nombreArchivo(slug: string, extension: string): string {
  const fecha = new Date().toISOString().slice(0, 10);
  return `reporte-${slug}-${fecha}.${extension}`;
}

export const excelExport = { generarExcel, nombreArchivo };
