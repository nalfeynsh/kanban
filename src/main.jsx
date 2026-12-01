import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)

// PWA: офлайн-оболочка и быстрый запуск установленного приложения.
// В нативной оболочке Capacitor service worker не нужен.
if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  !import.meta.env.VITE_FORCE_NATIVE &&
  !window.Capacitor?.isNativePlatform?.()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // без service worker приложение продолжает работать онлайн
    })
  })
}
