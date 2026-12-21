import { useTheme, type Theme } from './useTheme';

const LABEL: Record<Theme, string> = {
  system: 'Theme: following your device. Change to light.',
  light: 'Theme: light. Change to dark.',
  dark: 'Theme: dark. Change to follow your device.',
};

const GLYPH: Record<Theme, string> = { system: '◐', light: '☀', dark: '☾' };

export default function ThemeToggle() {
  const { theme, cycle } = useTheme();
  return (
    <button type="button" className="theme-toggle" onClick={cycle} aria-label={LABEL[theme]}>
      <span aria-hidden="true" style={{ fontSize: '1.125rem', lineHeight: 1 }}>
        {GLYPH[theme]}
      </span>
    </button>
  );
}
