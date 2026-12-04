import type { SupportedFileType } from "@/types/analysis";

/** Formatos admitidos (compartido entre cliente y servidor). */
export const SUPPORTED_FORMATS: Array<{ ext: SupportedFileType; label: string; mime: string[] }> = [
  { ext: "pdf", label: "PDF", mime: ["application/pdf"] },
  {
    ext: "docx",
    label: "Word",
    mime: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  },
  {
    ext: "xlsx",
    label: "Excel",
    mime: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  },
  { ext: "xls", label: "Excel 97-2003", mime: ["application/vnd.ms-excel"] },
  {
    ext: "pptx",
    label: "PowerPoint",
    mime: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  },
  { ext: "csv", label: "CSV", mime: ["text/csv", "application/vnd.ms-excel", "text/plain"] },
  { ext: "txt", label: "Texto", mime: ["text/plain"] },
];

export const SUPPORTED_EXTENSIONS = SUPPORTED_FORMATS.map((f) => f.ext);

export const ACCEPT_ATTRIBUTE = SUPPORTED_FORMATS.map((f) => `.${f.ext}`).join(",");

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : "";
}

export function isSupportedExtension(ext: string): ext is SupportedFileType {
  return (SUPPORTED_EXTENSIONS as string[]).includes(ext);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FILE_TYPE_LABEL: Record<SupportedFileType, string> = {
  pdf: "PDF",
  docx: "Word",
  xlsx: "Excel",
  xls: "Excel 97-2003",
  pptx: "PowerPoint",
  csv: "CSV",
  txt: "Texto plano",
};
