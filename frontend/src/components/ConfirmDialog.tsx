import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'success' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const badgeTone =
    tone === 'danger'
      ? 'bg-[#fef2f2] text-[#c13515]'
      : tone === 'success'
        ? 'bg-[#eef7f2] text-[#1b6b46]'
        : 'bg-[#fef9ec] text-[#7c4606]';

  const confirmBtnTone =
    tone === 'danger'
      ? 'bg-[#c13515] hover:bg-[#9f280e] text-white'
      : tone === 'success'
        ? 'bg-[#1b6b46] hover:opacity-90 text-white'
        : 'bg-[#ff385c] hover:bg-[#e00b41] text-white';

  const Icon = tone === 'danger' ? ShieldAlert : tone === 'success' ? CheckCircle2 : AlertTriangle;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${badgeTone}`}>
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-[17px] font-semibold text-[#141413]">{title}</h3>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-full p-1 text-[#87867f] hover:bg-[#f7f7f7] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-[13.5px] leading-relaxed text-[#5e5d59]">{description}</p>

        {details && details.length > 0 && (
          <div className="mt-4 divide-y divide-[#e5e5e5] rounded-xl border border-[#e5e5e5] bg-[#f7f7f7]">
            {details.map((d) => (
              <div key={d.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]">
                <span className="text-[#5e5d59]">{d.label}</span>
                <span className="text-right font-semibold text-[#141413]">{d.value}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="pressable inline-flex h-10 items-center rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-5 text-[13px] font-medium text-[#141413] hover:border-[#141413] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`pressable inline-flex h-10 items-center rounded-full px-5 text-[13px] font-semibold disabled:opacity-50 ${confirmBtnTone}`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
