import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

import { ToastProvider } from './components/ui/Toast'
import { KeyboardScopeProvider } from './keyboard/KeyboardScopeProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <KeyboardScopeProvider>
        <App />
      </KeyboardScopeProvider>
    </ToastProvider>
  </StrictMode>
)
