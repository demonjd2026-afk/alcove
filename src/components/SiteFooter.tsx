import Icon, { BrandMark } from './Icon';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="frame">
        <div className="foot-brand">
          <BrandMark />
          <span>Alcove keeps each person’s space on this phone, sealed with their own passphrase.</span>
        </div>
        <ul className="facts" aria-label="What Alcove does not do">
          <li><Icon name="shield" size={16} /> No account</li>
          <li><Icon name="server" size={16} /> No server</li>
          <li><Icon name="eyeOff" size={16} /> No tracking</li>
        </ul>
        <nav className="foot-links" aria-label="Project">
          <a href="https://github.com/demonjd2026-afk/alcove" rel="noopener noreferrer" target="_blank">
            <Icon name="github" size={18} /> Source<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </nav>
      </div>
    </footer>
  );
}
