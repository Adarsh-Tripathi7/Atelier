interface AtelierLogoProps {
  tone?: 'on-light' | 'on-dark';
  size?: number;
  showWordmark?: boolean;
  label?: string;
}

export function AtelierLogo({
  tone = 'on-light',
  size = 26,
  showWordmark = true,
  label = 'Atelier',
}: AtelierLogoProps) {
  const primary = tone === 'on-dark' ? '#ffffff' : '#141413';
  const textColor = tone === 'on-dark' ? 'text-[#ffffff]' : 'text-[#141413]';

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
        {/* Sculptural architectural gable chevron */}
        <path
          d="M16 4.5L27 26.5H21.6L16 14.8L10.4 26.5H5L16 4.5Z"
          fill={primary}
        />
        {/* Floating Rausch keystone threshold */}
        <path
          d="M13.7 21.8H18.3L20.1 26H11.9L13.7 21.8Z"
          fill="#FF385C"
        />
      </svg>
      {showWordmark && (
        <span className={`text-[16px] font-semibold tracking-[-0.03em] ${textColor}`}>
          {label}
        </span>
      )}
    </span>
  );
}
