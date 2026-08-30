import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

import { ToastProvider } from './components/ui/Toast'
import { KeyboardScopeProvider } from './keyboard/KeyboardScopeProvider'
import { installTextMeasureE2eBridge } from './utils/e2eTextMeasureBridge'

installTextMeasureE2eBridge()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <KeyboardScopeProvider>
        <App />
      </KeyboardScopeProvider>
    </ToastProvider>
  </StrictMode>
)
