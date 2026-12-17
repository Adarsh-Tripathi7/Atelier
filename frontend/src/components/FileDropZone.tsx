import { useState, type ReactNode } from 'react';

interface FileDropZoneProps {
  accept?: string;
  disabled?: boolean;
  className?: string;
  activeClassName?: string;
  onFileSelected: (file: File) => void;
  onInvalidFile?: (message: string) => void;
  children: (isDragging: boolean) => ReactNode;
}

function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true;
  const tokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (!tokens.length) return true;
  const name = file.name.toLowerCase();
  return tokens.some((tok) => {
    if (tok.startsWith('.')) return name.endsWith(tok);
    if (tok.endsWith('/*')) return file.type.toLowerCase().startsWith(tok.slice(0, -1));
    return file.type.toLowerCase() === tok;
  });
}

/** Accessible click-and-drag file drop target with nested-child flicker prevention. */
export function FileDropZone({
  accept,
  disabled = false,
  className = '',
  activeClassName = '!border-2 !border-[#ff385c] !bg-[#fef2f2]',
  onFileSelected,
  onInvalidFile,
  children,
}: FileDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragEnter = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragging) setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    if (!matchesAccept(f, accept)) {
      onInvalidFile?.(`Unsupported file '${f.name}'. Expected: ${accept}`);
      return;
    }
    onFileSelected(f);
  };

  return (
    <label
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`${className} ${isDragging ? activeClassName : ''}`}
    >
      {children(isDragging)}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileSelected(f);
          e.target.value = '';
        }}
      />
    </label>
  );
}
