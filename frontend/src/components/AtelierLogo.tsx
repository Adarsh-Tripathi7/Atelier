import { useTheme } from '../theme';

interface AtelierLogoProps {
  tone?: 'auto' | 'on-light' | 'on-dark';
  size?: number;
  showWordmark?: boolean;
  label?: string;
}

export function AtelierLogo({
  tone = 'auto',
  size = 26,
  showWordmark = true,
  label = 'Atelier',
}: AtelierLogoProps) {
  const { theme } = useTheme();
  const resolved = tone === 'auto' ? (theme === 'dark' ? 'on-dark' : 'on-light') : tone;
  const primary = resolved === 'on-dark' ? '#F5F5F7' : '#141413';
  const textColor = resolved === 'on-dark' ? 'text-[#f5f5f7]' : 'text-[#1d1d1f]';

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
        <path
          d="M16 4.5L27 26.5H21.6L16 14.8L10.4 26.5H5L16 4.5Z"
          fill={primary}
        />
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
