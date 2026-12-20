import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '../ui/style.css'
createRoot(document.getElementById('root')).render(
  <App initialId={document.documentElement.dataset.start} />,
)
