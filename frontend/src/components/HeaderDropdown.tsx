import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

interface Option {
  id: string;
  label: string;
  sub?: string;
}

interface HeaderDropdownProps {
  icon?: React.ReactNode;
  value: string;
  options: Option[];
  onChange: (id: string) => void;
  ariaLabel: string;
  maxWidthClass?: string;
}

export function HeaderDropdown({
  icon,
  value,
  options,
  onChange,
  ariaLabel,
  maxWidthClass = 'max-w-[240px]',
}: HeaderDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const current = options.find((o) => o.id === value) || options[0];
  if (!current) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="pressable group flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[#1d1d1f] transition-colors hover:bg-[#f3ece9] focus:outline-none"
      >
        {icon}
        <span className={`${maxWidthClass} truncate`}>{current.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#86868b] transition-transform duration-150 group-hover:text-[#1d1d1f] ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="surface-float absolute left-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-[#ede6e3] bg-white p-1.5"
          >
            {options.map((opt) => {
              const selected = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
                    selected
                      ? 'bg-[#f9f4f2] font-semibold text-[#1d1d1f]'
                      : 'text-[#3a3a3c] hover:bg-[#faebd7]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{opt.label}</div>
                    {opt.sub && (
                      <div className="truncate text-[11px] font-normal text-[#86868b]">
                        {opt.sub}
                      </div>
                    )}
                  </div>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#ff385c]" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
