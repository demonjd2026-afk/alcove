import { BrandMark } from './Icon';
import ThemeToggle from './ThemeToggle';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="frame">
        <a className="brand" href="/" aria-label="Alcove, home">
          <BrandMark className="brand-mark" />
          <span className="brand-text">
            <span className="brand-name">
              Alcove<span className="dot">.</span>
            </span>
            <span className="brand-tag">Your own space on a shared phone</span>
          </span>
        </a>
        <div className="header-end">
          <a className="header-link" href="#how">How it works</a>
          <span className="status-chip">
            <span className="pulse" aria-hidden="true" />
            On this device only
          </span>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
