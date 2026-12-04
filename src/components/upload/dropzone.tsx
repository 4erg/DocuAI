"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, FileType2, Presentation, RefreshCw, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTRIBUTE, FILE_TYPE_LABEL, formatBytes, getExtension, isSupportedExtension } from "@/lib/formats";
import { cn } from "@/lib/utils";

const FORMAT_CHIPS = ["PDF", "DOCX", "XLSX", "XLS", "PPTX", "CSV", "TXT"];

function FileIcon({ ext, className }: { ext: string; className?: string }) {
  if (["xlsx", "xls", "csv"].includes(ext)) return <FileSpreadsheet className={className} aria-hidden />;
  if (ext === "pptx") return <Presentation className={className} aria-hidden />;
  if (ext === "pdf") return <FileType2 className={className} aria-hidden />;
  return <FileText className={className} aria-hidden />;
}

interface DropzoneProps {
  file: File | null;
  disabled: boolean;
  maxFileSizeMb: number;
  onSelect: (file: File) => void;
  onClear: () => void;
}

export function Dropzone({ file, disabled, maxFileSizeMb, onSelect, onClear }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const handleFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) onSelect(f);
    if (inputRef.current) inputRef.current.value = "";
  };

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT_ATTRIBUTE}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => handleFiles(e.target.files)}
    />
  );

  if (file) {
    const ext = getExtension(file.name);
    return (
      <div className="animate-fade-up flex items-center gap-4 rounded-xl border bg-card p-4 shadow-xs">
        {input}
        <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <FileIcon ext={ext} className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground" title={file.name}>
            {file.name}
          </p>
          <p className="text-sm text-muted-foreground">
            {isSupportedExtension(ext) ? FILE_TYPE_LABEL[ext] : ext.toUpperCase() || "Desconocido"} · {formatBytes(file.size)}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" onClick={openPicker} disabled={disabled} aria-label="Reemplazar archivo">
            <RefreshCw />
            <span className="hidden sm:inline">Reemplazar</span>
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClear} disabled={disabled} aria-label="Quitar archivo">
            <X />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Seleccionar o arrastrar un documento"
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openPicker();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        "group flex cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed bg-card/70 px-6 py-12 text-center transition-colors outline-none",
        "hover:border-primary/50 hover:bg-accent/40 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40",
        dragging && "border-primary bg-accent/60",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      {input}
      <div className="flex size-14 items-center justify-center rounded-full bg-accent text-primary transition-transform group-hover:scale-105">
        <UploadCloud className="size-7" aria-hidden />
      </div>
      <div className="space-y-1">
        <p className="text-base font-medium text-foreground">
          {dragging ? "Suelta el archivo aquí" : "Arrastra tu documento aquí"}
        </p>
        <p className="text-sm text-muted-foreground">o</p>
      </div>
      <Button
        type="button"
        size="lg"
        variant="outline"
        className="px-4"
        onClick={(e) => {
          e.stopPropagation();
          openPicker();
        }}
        tabIndex={-1}
      >
        Seleccionar documento
      </Button>
      <div className="flex flex-wrap justify-center gap-1.5" aria-label="Formatos compatibles">
        {FORMAT_CHIPS.map((f) => (
          <span key={f} className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {f}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Tamaño máximo: {maxFileSizeMb} MB</p>
    </div>
  );
}
