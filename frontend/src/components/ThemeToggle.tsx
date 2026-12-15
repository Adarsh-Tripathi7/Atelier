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
      style={{
        backgroundColor: isDark ? '#232327' : '#f3ece9',
        borderColor: isDark ? '#3a3a40' : '#e6ddd9',
      }}
      className="pressable relative inline-flex h-8 w-14 items-center rounded-full border p-1 transition-colors"
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        style={{
          backgroundColor: isDark ? '#3a3a42' : '#ffffff',
          color: isDark ? '#fde68a' : '#1d1d1f',
        }}
        className={`flex h-6 w-6 items-center justify-center rounded-full shadow-xs ${
          isDark ? 'translate-x-6' : 'translate-x-0'
        }`}
      >
        {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
      </motion.span>
    </button>
  );
}
