import PDFDocument from 'pdfkit';

const MARGEN = 32;
const FUENTE_TITULO = 14;
const FUENTE_SUBTITULO = 8.5;

const AZUL_INSTITUCIONAL = '#1B365D';
const GRIS = '#64748B';
const GRIS_LINEA = '#CBD5E1';
const FONDO_ZEBRA = '#F8FAFC';
const TEXTO_OSCURO = '#0F172A';

function elegirFormatoPagina(numColumnas: number): {
  size: 'LETTER' | 'LEGAL' | 'A3';
  layout: 'portrait' | 'landscape';
  fontSize: number;
} {
  if (numColumnas <= 6) {
    return { size: 'LETTER', layout: 'portrait', fontSize: 8 };
  }
  if (numColumnas <= 11) {
    return { size: 'LETTER', layout: 'landscape', fontSize: 7.5 };
  }
  if (numColumnas <= 15) {
    return { size: 'LEGAL', layout: 'landscape', fontSize: 7 };
  }
  return { size: 'A3', layout: 'landscape', fontSize: 6.8 };
}

function generarPdf(resultado: any, contexto: any = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const columnas = resultado.columnas ?? [];
    const formato = elegirFormatoPagina(columnas.length);

    const doc = new PDFDocument({
      size: formato.size,
      layout: formato.layout,
      margin: MARGEN,
      autoFirstPage: true,
      bufferPages: true,
      info: {
        Title: `${resultado.label} — ${contexto.nombreSistema || 'El Valle'}`,
        Author: contexto.nombreSistema || 'El Valle',
        Subject: resultado.descripcion || '',
      },
    });

    const trozos: Buffer[] = [];
    doc.on('data', (trozo: Buffer) => trozos.push(trozo));
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);

    const anchoUtil = doc.page.width - MARGEN * 2;
    escribirCabecera(doc, resultado, contexto, anchoUtil);

    if (columnas.length === 0) {
      doc.moveDown(1.5);
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor(GRIS)
        .text('Esta consulta devuelve indicadores resumidos, sin listado de personas.');
      escribirResumen(doc, resultado, anchoUtil);
    } else {
      const anchos = calcularAnchos(columnas, resultado.filas ?? [], anchoUtil);
      escribirTabla(doc, resultado, anchos, anchoUtil, formato.fontSize);
    }

    escribirPie(doc, contexto);
    doc.end();
  });
}

function escribirCabecera(doc: any, resultado: any, contexto: any, anchoUtil: number) {
  doc
    .fontSize(FUENTE_TITULO)
    .fillColor(AZUL_INSTITUCIONAL)
    .font('Helvetica-Bold')
    .text(String(resultado.label || 'REPORTE').toUpperCase(), MARGEN, MARGEN, {
      width: anchoUtil,
      align: 'left',
    });

  doc.moveDown(0.2);
  doc
    .fontSize(FUENTE_SUBTITULO)
    .font('Helvetica')
    .fillColor(GRIS)
    .text(contexto.nombreSistema || 'El Valle — Gestión Comunal', { width: anchoUtil });

  if (contexto.institucion) {
    doc
      .font('Helvetica-Bold')
      .fillColor(AZUL_INSTITUCIONAL)
      .text(`Dirigido a: ${contexto.institucion}`, { width: anchoUtil })
      .font('Helvetica')
      .fillColor(GRIS);
  }

  const criterios =
    resultado.criterios && resultado.criterios.length > 0
      ? resultado.criterios.join('  ·  ')
      : 'Sin filtros aplicados';

  doc.text(`Criterios: ${criterios}`, { width: anchoUtil });
  doc.text(
    `Generado: ${new Date().toLocaleString('es-VE')}  ·  Registrado por: ${contexto.usuario || 'sistema'}`,
    { width: anchoUtil },
  );

  doc.moveDown(0.4);
  const yLinea = doc.y;
  doc
    .moveTo(MARGEN, yLinea)
    .lineTo(MARGEN + anchoUtil, yLinea)
    .lineWidth(1)
    .strokeColor(AZUL_INSTITUCIONAL)
    .stroke();
  doc.y = yLinea + 8;
}

function calcularAnchos(columnas: any[], filas: any[], anchoUtil: number): number[] {
  const pesos = columnas.map((columna) => {
    let maximo = String(columna.label || '').length;
    for (const fila of filas.slice(0, 300)) {
      const largo = textoCelda(fila[columna.key]).length;
      if (largo > maximo) maximo = largo;
    }
    return Math.min(Math.max(maximo, 7), 28);
  });
  const total = pesos.reduce((a, b) => a + b, 0) || 1;
  return pesos.map((peso: number) => (peso / total) * anchoUtil);
}

function escribirTabla(
  doc: any,
  resultado: any,
  anchos: number[],
  anchoUtil: number,
  fontSize: number,
) {
  const { columnas, filas = [] } = resultado;
  const padX = 4;
  const padY = 4;
  const limiteInferior = doc.page.height - MARGEN - 22;

  const medirAltoFila = (textos: string[], bold: boolean): number => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
    let maxH = fontSize + 2;
    for (let i = 0; i < textos.length; i++) {
      const w = Math.max(anchos[i] - padX * 2, 12);
      const h = doc.heightOfString(textos[i] || ' ', { width: w });
      if (h > maxH) maxH = h;
    }
    return Math.ceil(maxH + padY * 2);
  };

  const dibujarBordesFila = (y: number, alto: number, colorBorde = GRIS_LINEA) => {
    doc.save();
    doc.lineWidth(0.4).strokeColor(colorBorde);
    doc.rect(MARGEN, y, anchoUtil, alto).stroke();
    let x = MARGEN;
    for (let i = 0; i < anchos.length - 1; i++) {
      x += anchos[i];
      doc.moveTo(x, y).lineTo(x, y + alto).stroke();
    }
    doc.restore();
  };

  const labelsHeader = columnas.map((c: any) => String(c.label ?? ''));
  const altoHeader = Math.max(medirAltoFila(labelsHeader, true), 18);

  const dibujarHeader = () => {
    const y = doc.y;
    doc.save();
    doc.rect(MARGEN, y, anchoUtil, altoHeader).fill(AZUL_INSTITUCIONAL);
    doc.restore();

    let x = MARGEN;
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#FFFFFF');
    for (let i = 0; i < columnas.length; i++) {
      const w = Math.max(anchos[i] - padX * 2, 12);
      doc.text(labelsHeader[i], x + padX, y + padY, {
        width: w,
        height: altoHeader - padY,
        align: 'left',
      });
      x += anchos[i];
    }
    dibujarBordesFila(y, altoHeader, AZUL_INSTITUCIONAL);
    doc.y = y + altoHeader;
  };

  dibujarHeader();

  filas.forEach((fila: any, indiceFila: number) => {
    const textos = columnas.map((c: any) => textoCelda(fila[c.key]));
    const altoFila = Math.max(medirAltoFila(textos, false), 16);

    if (doc.y + altoFila > limiteInferior) {
      doc.addPage();
      doc.y = MARGEN;
      dibujarHeader();
    }

    const y = doc.y;
    if (indiceFila % 2 === 1) {
      doc.save();
      doc.rect(MARGEN, y, anchoUtil, altoFila).fill(FONDO_ZEBRA);
      doc.restore();
    }

    let x = MARGEN;
    doc.font('Helvetica').fontSize(fontSize).fillColor(TEXTO_OSCURO);
    for (let i = 0; i < columnas.length; i++) {
      const w = Math.max(anchos[i] - padX * 2, 12);
      doc.text(textos[i], x + padX, y + padY, {
        width: w,
        height: altoFila - padY,
        align: 'left',
      });
      x += anchos[i];
    }

    dibujarBordesFila(y, altoFila, GRIS_LINEA);
    doc.y = y + altoFila;
  });

  if (doc.y + 22 > limiteInferior) {
    doc.addPage();
    doc.y = MARGEN;
  }

  doc
    .fontSize(FUENTE_SUBTITULO)
    .font('Helvetica-Bold')
    .fillColor(AZUL_INSTITUCIONAL)
    .text(`Total de registros: ${filas.length}`, MARGEN, doc.y + 10, {
      width: anchoUtil,
      align: 'right',
    });
}

function escribirResumen(doc: any, resultado: any, anchoUtil: number) {
  if (!resultado.resumen) return;
  const lista = Array.isArray(resultado.resumen) ? resultado.resumen : [resultado.resumen];
  if (lista.length === 0) return;

  doc.moveDown(1);
  doc.fontSize(10).font('Helvetica-Bold').fillColor(TEXTO_OSCURO).text('Detalle de indicadores');
  for (const fila of lista) {
    if (doc.y > doc.page.height - MARGEN - 60) doc.addPage();
    doc.moveDown(0.4);
    doc
      .fontSize(8)
      .font('Helvetica')
      .fillColor(GRIS)
      .text(JSON.stringify(fila), { width: anchoUtil });
  }
}

function escribirPie(doc: any, contexto: any) {
  const rango = doc.bufferedPageRange();
  for (let i = rango.start; i < rango.start + rango.count; i++) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 20;
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor(GRIS)
      .text(
        `${contexto.nombreSistema || 'El Valle'}  ·  Página ${i - rango.start + 1} de ${rango.count}`,
        MARGEN,
        y,
        { width: doc.page.width - MARGEN * 2, align: 'center', lineBreak: false },
      );
    doc.page.margins.bottom = savedBottom;
  }
}

function textoCelda(valor: any): string {
  if (valor === null || valor === undefined) return '---';
  if (valor instanceof Date) return valor.toLocaleDateString('es-VE');
  const txt = String(valor).trim();
  return txt || '---';
}

export function nombreArchivo(slug: string, extension: string): string {
  const fecha = new Date().toISOString().slice(0, 10);
  return `reporte-${slug}-${fecha}.${extension}`;
}

export const pdfExport = { generarPdf, nombreArchivo };
