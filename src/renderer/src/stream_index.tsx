import React from 'react'
import ReactDOM from 'react-dom/client'
import './assets/main.css'
import StreamApp from './StreamApp'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <StreamApp />
  </React.StrictMode>
)
