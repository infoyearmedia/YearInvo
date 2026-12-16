import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import InstallAppButton from './components/common/InstallAppButton.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <InstallAppButton />
  </StrictMode>,
);

// Register the service worker so YearInvo can be installed as an app.
// It caches static assets only — never API/auth/database responses.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installation is optional; the site works without the service worker.
    });
  });
}
