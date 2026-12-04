import { AppError } from "../errors";
import { indexEntries, listZipEntries, readZipEntry, type ZipEntry } from "../zip";
import { decodeEntities, tableToText } from "./markup";
import type { ExtractedDocument, ExtractedSection, ExtractedTable, ParserLimits } from "./types";

/** Tamaño máximo descomprimido de cada XML de diapositiva. */
const MAX_XML_BYTES = 8 * 1024 * 1024;

/**
 * Extrae títulos, textos, tablas y notas de un .pptx respetando el orden de las diapositivas
 * (según ppt/presentation.xml). Usa el lector ZIP con límite real de descompresión.
 */
export function parsePowerPoint(buf: Buffer, limits: ParserLimits, entries?: ZipEntry[]): ExtractedDocument {
  const all = entries ?? listZipEntries(buf);
  const byName = indexEntries(all);
  let budget = limits.maxUncompressedBytes;

  const read = (path: string): string | null => {
    const entry = byName.get(path);
    if (!entry) return null;
    const data = readZipEntry(buf, entry, Math.min(MAX_XML_BYTES, budget));
    budget -= data.length;
    if (budget <= 0) throw new AppError("LIMIT_EXCEEDED", "El contenido descomprimido de la presentación supera el límite permitido.");
    return data.toString("utf8");
  };

  const slidePaths = resolveSlideOrder(read, all);
  const warnings: string[] = [];
  let truncated = false;
  const toRead = slidePaths.slice(0, limits.maxSlides);
  if (slidePaths.length > toRead.length) {
    truncated = true;
    warnings.push(`Solo se procesaron ${toRead.length} de ${slidePaths.length} diapositivas.`);
  }

  const sections: ExtractedSection[] = [];
  const tables: ExtractedTable[] = [];

  toRead.forEach((slidePath, i) => {
    const n = i + 1;
    const xml = read(slidePath);
    if (!xml) return;
    const { title, body, slideTables } = parseSlideXml(xml);

    slideTables.forEach((rows, t) => {
      if (rows.length >= 2 && Math.max(...rows.map((r) => r.length)) >= 2) {
        tables.push({
          name: `Diapositiva ${n} - Tabla ${t + 1}`,
          source: `Diapositiva ${n}`,
          headers: rows[0].map((h, c) => h || `Columna ${c + 1}`),
          rows: rows.slice(1).map((r) => r.map((c) => (c === "" ? null : c))),
          totalRows: rows.length - 1,
        });
      }
    });

    const notes = readNotes(read, slidePath);
    const parts: string[] = [];
    if (title) parts.push(`Título: ${title}`);
    if (body.length) parts.push(body.join("\n"));
    slideTables.forEach((rows, t) => parts.push(`[Tabla ${t + 1}]\n${tableToText(rows)}`));
    if (notes) parts.push(`Notas del orador: ${notes}`);
    const text = parts.join("\n").trim();
    if (text) sections.push({ ref: `Diapositiva ${n}`, text });
  });

  return { fileType: "pptx", sections, tables, slides: slidePaths.length, warnings, truncated };
}

function resolveSlideOrder(read: (p: string) => string | null, entries: ZipEntry[]): string[] {
  const pres = read("ppt/presentation.xml");
  const rels = read("ppt/_rels/presentation.xml.rels");
  if (pres && rels) {
    const relMap = new Map<string, string>();
    for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
      const target = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
      if (id && target) relMap.set(id, normalizeTarget("ppt/", target));
    }
    const ordered: string[] = [];
    for (const m of pres.matchAll(/<p:sldId\b([^>]*)\/?>/g)) {
      const rid = /\br:id="([^"]+)"/.exec(m[1])?.[1];
      const path = rid ? relMap.get(rid) : undefined;
      if (path) ordered.push(path);
    }
    if (ordered.length) return ordered;
  }
  // Respaldo: orden numérico de ppt/slides/slideN.xml
  return entries
    .map((e) => e.name)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => slideNumber(a) - slideNumber(b));
}

function slideNumber(p: string): number {
  return Number(/slide(\d+)\.xml$/.exec(p)?.[1] ?? 0);
}

function normalizeTarget(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (baseDir + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

function readNotes(read: (p: string) => string | null, slidePath: string): string {
  const dir = slidePath.slice(0, slidePath.lastIndexOf("/") + 1);
  const file = slidePath.slice(slidePath.lastIndexOf("/") + 1);
  const rels = read(`${dir}_rels/${file}.rels`);
  if (!rels) return "";
  const m = /<Relationship\b[^>]*Type="[^"]*\/notesSlide"[^>]*>/.exec(rels);
  const target = m ? /\bTarget="([^"]+)"/.exec(m[0])?.[1] : undefined;
  if (!target) return "";
  const xml = read(normalizeTarget(dir, target));
  if (!xml) return "";
  // Se omiten los placeholders de número de diapositiva e imagen de la diapositiva.
  const shapes = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((s) => s[0]).filter((s) => !/<p:ph\b[^>]*type="(sldNum|sldImg)"/.test(s));
  return shapes.flatMap(paragraphs).join(" ").trim();
}

/** Textos de los párrafos (<a:p>) de un fragmento XML. */
function paragraphs(xml: string): string[] {
  return [...xml.matchAll(/<a:p>[\s\S]*?<\/a:p>|<a:p\s[\s\S]*?<\/a:p>/g)]
    .map((p) =>
      [...p[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\s[^>]*>([\s\S]*?)<\/a:t>/g)]
        .map((t) => decodeEntities(t[1] ?? t[2] ?? ""))
        .join(""),
    )
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function parseSlideXml(xml: string): { title: string; body: string[]; slideTables: string[][][] } {
  // Tablas (dentro de graphicFrame).
  const slideTables: string[][][] = [];
  const withoutTables = xml.replace(/<a:tbl>[\s\S]*?<\/a:tbl>/g, (tbl) => {
    const rows = [...tbl.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map((tr) =>
      [...tr[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((tc) => paragraphs(tc[0]).join(" ")),
    );
    if (rows.some((r) => r.some(Boolean))) slideTables.push(rows);
    return "";
  });

  let title = "";
  const body: string[] = [];
  for (const sp of withoutTables.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
    const shape = sp[0];
    const texts = paragraphs(shape);
    if (!texts.length) continue;
    const isTitle = /<p:ph\b[^>]*type="(title|ctrTitle)"/.test(shape);
    if (isTitle && !title) title = texts.join(" ");
    else body.push(...texts);
  }
  return { title, body, slideTables };
}
