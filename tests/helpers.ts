import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ParserLimits } from "@/lib/parsers/types";

export const SAMPLES = join(__dirname, "..", "samples");

export function sample(name: string): Buffer {
  return readFileSync(join(SAMPLES, name));
}

export const LIMITS: ParserLimits = {
  maxPdfPages: 300,
  maxRowsPerSheet: 50000,
  maxSheets: 20,
  maxSlides: 200,
  maxUncompressedBytes: 150 * 1024 * 1024,
};

export const VALIDATION_LIMITS = {
  maxFileSizeBytes: 20 * 1024 * 1024,
  maxUncompressedBytes: 150 * 1024 * 1024,
  maxZipEntries: 5000,
};

/** Construye un ZIP mínimo (método deflate) con entradas arbitrarias; permite falsear tamaños declarados. */
export function buildZip(entries: Array<{ name: string; data: Buffer; declaredSize?: number }>): Buffer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { deflateRawSync, crc32 } = require("node:zlib") as typeof import("node:zlib");
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const comp = deflateRawSync(e.data);
    const crc = crc32(e.data);
    const size = e.declaredSize ?? e.data.length;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(size, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc >>> 0, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(size, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
