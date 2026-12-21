import Icon from './Icon';
import { useTheme, type Theme } from './useTheme';

const LABEL: Record<Theme, string> = {
  system: 'Theme follows your device. Switch to light.',
  light: 'Light theme. Switch to dark.',
  dark: 'Dark theme. Switch to follow your device.',
};
const ICON = { system: 'auto', light: 'sun', dark: 'moon' } as const;

export default function ThemeToggle() {
  const { theme, cycle } = useTheme();
  return (
    <button type="button" className="icon-btn" onClick={cycle} aria-label={LABEL[theme]} title={LABEL[theme]}>
      <Icon name={ICON[theme]} />
    </button>
  );
}
