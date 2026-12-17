import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/global.css'
import App from './App.jsx'

// After a deploy, a tab opened earlier asks for page code that no longer exists.
// Reload once to pick up the new version instead of showing an error.
window.addEventListener('vite:preloadError', event => {
  const last = Number(sessionStorage.getItem('reloadedForUpdate') || 0)
  if (Date.now() - last < 10000) return
  event.preventDefault()
  sessionStorage.setItem('reloadedForUpdate', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)