import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '../ui/style.css'
window.removeEventListener('error', window.entryError, true)
if (!document.documentElement.dataset.entryError)
  createRoot(document.getElementById('root')).render(<App splash={window.garageStart} />)
