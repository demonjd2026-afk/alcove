import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { loadInitialRoster } from './domain/roster';
import './styles/base.css';
import './styles/app.css';

const root = createRoot(document.getElementById('root')!);

// The roster is a local read that takes milliseconds. Waiting for it means the
// first paint shows the real panel instead of a placeholder that later grows
// and pushes the rest of the page down.
void loadInitialRoster().then((initial) => {
  root.render(
    <StrictMode>
      <App initial={initial} />
    </StrictMode>,
  );
});

// Lets the app open with no network after one visit. Production only, so
// development always runs the code on disk.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* without it the app still works online; it just won't open offline */
    });
  });
}
