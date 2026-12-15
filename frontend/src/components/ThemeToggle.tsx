import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../theme';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Coral White mode' : 'Switch to Dark mode'}
      className="pressable relative inline-flex h-8 w-14 items-center rounded-full border border-[#ede6e3] bg-[#f9f4f2] p-1 transition-colors dark:border-[#2e2e32] dark:bg-[#232326]"
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        className={`flex h-6 w-6 items-center justify-center rounded-full shadow-xs ${
          isDark
            ? 'translate-x-6 bg-[#f5f5f7] text-[#111112]'
            : 'translate-x-0 bg-white text-[#1d1d1f]'
        }`}
      >
        {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
      </motion.span>
    </button>
  );
}
