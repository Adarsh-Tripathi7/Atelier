interface AtelierLogoProps {
  tone?: 'on-light' | 'on-dark';
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

export function AtelierLogo({
  tone = 'on-light',
  size = 28,
  showWordmark = true,
  subtitle,
}: AtelierLogoProps) {
  const bg = tone === 'on-dark' ? '#FAF9F5' : '#141413';
  const stroke = tone === 'on-dark' ? '#141413' : '#FAF9F5';
  const textColor = tone === 'on-dark' ? 'text-[#faf9f5]' : 'text-[#141413]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill={bg} />
        <path
          d="M8.5 23.5L16 8L23.5 23.5"
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11.6 19.2H20.4"
          stroke="#FF385C"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className={`flex items-baseline gap-1.5 tracking-[-0.02em] ${textColor}`}>
          <span className="text-[15px] font-bold">Atelier</span>
          <span className="font-serif-editorial text-[15px] font-normal italic opacity-85">
            {subtitle || 'RFQ'}
          </span>
        </span>
      )}
    </span>
  );
}
