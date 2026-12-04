import { inflateRawSync } from "node:zlib";
import { AppError } from "./errors";

/**
 * Lector ZIP mínimo y defensivo para archivos Office (OOXML).
 * - Lee el directorio central sin descomprimir nada.
 * - Permite validar tamaños declarados, cantidad de entradas y ratios antes de
 *   entregar el archivo a cualquier librería (protección contra ZIP bombs).
 * - Descomprime entradas individuales con un límite REAL de salida
 *   (zlib maxOutputLength), por lo que tamaños declarados falsos no sirven.
 */

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  encrypted: boolean;
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export function isZip(buf: Buffer): boolean {
  return buf.length >= 4 && buf.readUInt32LE(0) === LOC_SIG;
}

export function listZipEntries(buf: Buffer): ZipEntry[] {
  // El registro EOCD está al final (22 bytes + comentario de hasta 65535 bytes).
  const minPos = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new AppError("CORRUPT_FILE", "El archivo está dañado o no es un documento Office válido.");

  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff || cdOffset + cdSize > buf.length) {
    throw new AppError("CORRUPT_FILE", "El archivo está dañado o usa un formato ZIP no admitido.");
  }

  const entries: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN_SIG) {
      throw new AppError("CORRUPT_FILE", "El archivo está dañado (estructura interna inválida).");
    }
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const uncompressedSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localHeaderOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new AppError("LIMIT_EXCEEDED", "El archivo usa un formato ZIP64 no admitido o es demasiado grande.");
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset, encrypted: (flags & 1) === 1 });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export interface ZipLimits {
  maxEntries: number;
  maxTotalUncompressedBytes: number;
  maxRatio: number;
}

/** Verifica los límites de descompresión según los tamaños declarados. */
export function assertZipLimits(entries: ZipEntry[], limits: ZipLimits): void {
  if (entries.length > limits.maxEntries) {
    throw new AppError("LIMIT_EXCEEDED", "El documento contiene demasiados elementos internos para ser procesado.");
  }
  let total = 0;
  for (const e of entries) {
    if (e.encrypted) throw new AppError("ENCRYPTED_FILE", "El documento está protegido o cifrado y no puede leerse.");
    total += e.uncompressedSize;
    // Ratio sospechoso solo si además el contenido descomprimido es grande.
    if (e.compressedSize > 0 && e.uncompressedSize > 5 * 1024 * 1024 && e.uncompressedSize / e.compressedSize > limits.maxRatio) {
      throw new AppError("LIMIT_EXCEEDED", "El documento tiene una compresión anómala y fue bloqueado por seguridad.");
    }
  }
  if (total > limits.maxTotalUncompressedBytes) {
    throw new AppError("LIMIT_EXCEEDED", "El contenido descomprimido del documento supera el límite permitido.");
  }
}

/** Lee una entrada con un límite real de bytes descomprimidos. */
export function readZipEntry(buf: Buffer, entry: ZipEntry, maxBytes: number): Buffer {
  const p = entry.localHeaderOffset;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== LOC_SIG) {
    throw new AppError("CORRUPT_FILE", "El archivo está dañado (entrada interna inválida).");
  }
  const nameLen = buf.readUInt16LE(p + 26);
  const extraLen = buf.readUInt16LE(p + 28);
  const start = p + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > buf.length) throw new AppError("CORRUPT_FILE", "El archivo está incompleto o dañado.");
  const data = buf.subarray(start, end);
  if (entry.method === 0) {
    if (data.length > maxBytes) throw new AppError("LIMIT_EXCEEDED", "Una parte del documento supera el tamaño permitido.");
    return Buffer.from(data);
  }
  if (entry.method !== 8) throw new AppError("CORRUPT_FILE", "El documento usa un método de compresión no admitido.");
  try {
    return inflateRawSync(data, { maxOutputLength: maxBytes });
  } catch (err) {
    if (err instanceof RangeError || (err as NodeJS.ErrnoException)?.code === "ERR_BUFFER_TOO_LARGE") {
      throw new AppError("LIMIT_EXCEEDED", "Una parte del documento supera el tamaño permitido al descomprimirse.");
    }
    throw new AppError("CORRUPT_FILE", "El archivo está dañado y no se pudo descomprimir.");
  }
}

/** Utilidad: mapa nombre → entrada. */
export function indexEntries(entries: ZipEntry[]): Map<string, ZipEntry> {
  return new Map(entries.map((e) => [e.name, e]));
}
