import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ToastProvider } from './components/ui'
import { DBProvider } from './data/store'
import './index.css'

// Depois de uma publicação, uma aba aberta pode pedir um arquivo de tela que não existe mais
// ("Failed to fetch dynamically imported module"). Recarrega uma vez para buscar a versão nova.
window.addEventListener('vite:preloadError', (e) => {
  let ultima = 0
  try { ultima = Number(sessionStorage.getItem('refugio:recarga-versao')) || 0 } catch { /* sem armazenamento: recarrega mesmo assim */ }
  if (Date.now() - ultima < 30_000) return
  try { sessionStorage.setItem('refugio:recarga-versao', String(Date.now())) } catch { /* ignora */ }
  e.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <DBProvider>
        <App />
      </DBProvider>
    </ToastProvider>
  </StrictMode>,
)
