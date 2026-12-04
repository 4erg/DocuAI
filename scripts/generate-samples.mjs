/**
 * Genera archivos de ejemplo pequeños en ./samples para probar DocuAI.
 * Uso: npm run samples
 * Los archivos Word/PowerPoint son OOXML mínimos generados a mano (suficientes
 * para probar la extracción); el PowerPoint no incluye patrón/tema.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import * as XLSX from "xlsx";

const OUT = join(process.cwd(), "samples");
mkdirSync(OUT, { recursive: true });

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio"];
const regions = ["Lima", "Arequipa", "Trujillo"];
const csvRows = [["Fecha", "Región", "Producto", "Ventas (S/)", "Unidades", "Margen %"]];
let seed = 7;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
months.forEach((_, m) => {
  regions.forEach((r, ri) => {
    ["Plan Básico", "Plan Pro"].forEach((p, pi) => {
      const units = Math.round(40 + m * 6 + ri * 10 + pi * 15 + rand() * 10);
      const sales = units * (pi ? 120 : 60);
      csvRows.push([`2025-${String(m + 1).padStart(2, "0")}-15`, r, p, sales.toFixed(2), String(units), `${(18 + pi * 7 + rand() * 4).toFixed(1)}%`]);
    });
  });
});
writeFileSync(join(OUT, "ventas-2025.csv"), csvRows.map((r) => r.join(",")).join("\n"), "utf8");

// ---------------------------------------------------------------------------
// TXT
// ---------------------------------------------------------------------------
writeFileSync(
  join(OUT, "acta-reunion.txt"),
  `Acta de reunión del comité de innovación
Fecha: 12 de marzo de 2025

Asistentes: Gerencia General, Tecnología, Finanzas y Operaciones.

1. Se revisó el avance del proyecto de digitalización de trámites, que alcanza un 65% de ejecución.
2. Finanzas informó que el presupuesto ejecutado asciende a S/ 320,000 de un total aprobado de S/ 500,000.
3. Operaciones reportó una reducción del tiempo de atención de 48 a 30 horas promedio.
4. Se acordó priorizar la integración con el sistema de facturación electrónica para el segundo trimestre.

Riesgos identificados: rotación de personal técnico y dependencia de un único proveedor de software.
Próxima reunión: 9 de abril de 2025.
`,
  "utf8",
);

// ---------------------------------------------------------------------------
// Excel (.xlsx y .xls)
// ---------------------------------------------------------------------------
function buildWorkbook() {
  const wb = XLSX.utils.book_new();
  const ventas = [["Mes", "Ventas", "Costos", "Margen"]];
  const base = [12000, 15000, 14200, 17800, 19500, 21000];
  base.forEach((v, i) => {
    const costo = Math.round(v * (0.62 - i * 0.01));
    ventas.push([months[i], v, costo, (v - costo) / v]);
  });
  const ws = XLSX.utils.aoa_to_sheet(ventas);
  for (let r = 1; r <= base.length; r++) {
    ws[XLSX.utils.encode_cell({ r, c: 1 })].z = '"S/" #,##0';
    ws[XLSX.utils.encode_cell({ r, c: 2 })].z = '"S/" #,##0';
    ws[XLSX.utils.encode_cell({ r, c: 3 })].z = "0.0%";
  }
  XLSX.utils.book_append_sheet(wb, ws, "Ventas");

  const clientes = [["Segmento", "Clientes", "Satisfacción"]];
  [["Corporativo", 120, 4.4], ["Pyme", 340, 4.1], ["Personas", 910, 3.8], ["Gobierno", 45, 3.9]].forEach((r) => clientes.push(r));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(clientes), "Clientes");
  return wb;
}
writeFileSync(join(OUT, "reporte-financiero.xlsx"), XLSX.write(buildWorkbook(), { type: "buffer", bookType: "xlsx" }));
writeFileSync(join(OUT, "reporte-financiero.xls"), XLSX.write(buildWorkbook(), { type: "buffer", bookType: "biff8" }));

// ---------------------------------------------------------------------------
// Word (.docx)
// ---------------------------------------------------------------------------
async function buildDocx() {
  const p = (t, style) =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
  const cell = (t) => `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${p(t)}</w:tc>`;
  const row = (cells) => `<w:tr>${cells.map(cell).join("")}</w:tr>`;
  const table = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid>${[
    ["Indicador", "2023", "2024"],
    ["Usuarios atendidos", "12500", "15800"],
    ["Tiempo promedio (días)", "9", "6"],
    ["Satisfacción (%)", "78", "86"],
  ]
    .map(row)
    .join("")}</w:tbl>`;
  const body = [
    p("Informe anual de gestión 2024", "Heading1"),
    p("Este informe resume los resultados de la gestión institucional durante el año 2024, con énfasis en la atención al ciudadano y la eficiencia operativa."),
    p("Resultados principales", "Heading2"),
    p("Durante 2024 se atendió a 15,800 usuarios, lo que representa un incremento de 26.4% respecto al año anterior."),
    p("El tiempo promedio de atención se redujo de 9 a 6 días gracias a la digitalización de procesos."),
    table,
    p("Conclusiones", "Heading2"),
    p("La institución mejoró sus indicadores de servicio, aunque persisten brechas en la cobertura de regiones alejadas."),
  ].join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr></w:style></w:styles>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// ---------------------------------------------------------------------------
// PowerPoint (.pptx) mínimo
// ---------------------------------------------------------------------------
async function buildPptx() {
  const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
  const shape = (id, text, title) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="S${id}"/><p:cNvSpPr/><p:nvPr>${title ? '<p:ph type="title"/>' : '<p:ph idx="1"/>'}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${[]
      .concat(text)
      .map((t) => `<a:p><a:r><a:t>${esc(t)}</a:t></a:r></a:p>`)
      .join("")}</p:txBody></p:sp>`;
  const tableFrame = (rows) =>
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="Tabla"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="6000000" cy="2000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid>${rows[0]
      .map(() => '<a:gridCol w="2000000"/>')
      .join("")}</a:tblGrid>${rows
      .map((r) => `<a:tr h="370840">${r.map((c) => `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${esc(c)}</a:t></a:r></a:p></a:txBody></a:tc>`).join("")}</a:tr>`)
      .join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  const slide = (inner) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld></p:sld>`;

  const slides = [
    slide(shape(2, "Plan estratégico 2025", true) + shape(3, ["Área de Transformación Digital", "Presentación al directorio"])),
    slide(shape(2, "Objetivos", true) + shape(3, ["Reducir el tiempo de atención en 30%", "Digitalizar el 80% de los trámites", "Aumentar la satisfacción a 90%"])),
    slide(shape(2, "Presupuesto por trimestre", true) + tableFrame([["Trimestre", "Presupuesto (S/)"], ["T1", "120000"], ["T2", "150000"], ["T3", "180000"], ["T4", "90000"]])),
    slide(shape(2, "Próximos pasos", true) + shape(3, ["Aprobación del presupuesto", "Inicio de licitación en abril"])),
  ];

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>${slides
      .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
      .join("")}<Override PartName="/ppt/notesSlides/notesSlide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
  );
  // Orden deliberadamente distinto al nombre de archivo para probar el orden real.
  const order = [1, 2, 3, 4];
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS}><p:sldIdLst>${order
      .map((n, i) => `<p:sldId id="${256 + i}" r:id="rId${n}"/>`)
      .join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`)
      .join("")}</Relationships>`,
  );
  slides.forEach((xml, i) => zip.file(`ppt/slides/slide${i + 1}.xml`, xml));
  zip.file(
    "ppt/slides/_rels/slide2.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide2.xml"/></Relationships>`,
  );
  zip.file(
    "ppt/notesSlides/notesSlide2.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notas"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Enfatizar que la meta de satisfacción se mide con encuesta trimestral.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// ---------------------------------------------------------------------------
// PDF con texto (2 páginas, Helvetica, WinAnsi)
// ---------------------------------------------------------------------------
function buildPdf(pages) {
  const enc = (s) => Buffer.from(s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"), "latin1").toString("latin1");
  const objects = [];
  const add = (s) => objects.push(s) && objects.length;
  const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES_PLACEHOLDER");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds = [];
  for (const lines of pages) {
    const content = ["BT", "/F1 12 Tf", "14 TL", "72 770 Td", ...lines.map((l) => `(${enc(l)}) '`), "ET"].join("\n");
    const contentId = add(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${contentId} 0 R >>`));
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const pdf = buildPdf([
  [
    "Estudio de mercado: consumo de café en Lima",
    "",
    "Resumen: El consumo de café de especialidad creció 18% en 2024.",
    "La encuesta incluyó a 1,200 personas entre 18 y 55 años.",
    "El 62% consume café al menos una vez al día.",
    "El gasto mensual promedio por persona es de S/ 85.",
  ],
  [
    "Hallazgos por segmento",
    "",
    "Jóvenes de 18 a 25 años: 48% prefiere bebidas frías.",
    "Adultos de 26 a 40 años: 71% compra en cafeterías cerca del trabajo.",
    "Adultos de 41 a 55 años: 55% prepara café en casa.",
    "",
    "Conclusión: existe oportunidad para cafeterías con propuestas para llevar.",
  ],
]);
writeFileSync(join(OUT, "estudio-mercado.pdf"), pdf);
writeFileSync(join(OUT, "informe-gestion.docx"), await buildDocx());
writeFileSync(join(OUT, "plan-estrategico.pptx"), await buildPptx());

console.log("Archivos de ejemplo generados en", OUT);
