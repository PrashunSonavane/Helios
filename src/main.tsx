import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { initPWAInstallListener } from './hooks/usePWAInstall';
import App from './App.tsx';
import './index.css';

// Capture `beforeinstallprompt` before React mounts so mobile install triggers are never missed.
initPWAInstallListener();

// Register the PWA service worker immediately and check periodically for updates.
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    window.setInterval(() => {
      void registration.update();
    }, 60 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
