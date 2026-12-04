/** Utilidades para convertir HTML/XML simple a texto plano. */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Quita etiquetas sin decodificar entidades (para texto que se decodificará después). */
export function stripTagsRaw(s: string): string {
  return s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export function stripTags(s: string): string {
  return decodeEntities(stripTagsRaw(s)).replace(/\s+/g, " ").trim();
}

/** Representa una tabla como líneas con separador "|" (formato compacto para el modelo). */
export function tableToText(rows: string[][], maxRows = 60): string {
  const lines = rows.slice(0, maxRows).map((r) => `| ${r.map((c) => c.replace(/\|/g, "/")).join(" | ")} |`);
  if (rows.length > maxRows) lines.push(`| … (${rows.length - maxRows} filas más) |`);
  return lines.join("\n");
}
