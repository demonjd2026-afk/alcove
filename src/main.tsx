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
