import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './themes.css'
import './index.css'
import PreferencesProvider from './PreferencesProvider'
import App from './App'
import AccountGate from './AccountGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccountGate><PreferencesProvider>
      <App />
    </PreferencesProvider></AccountGate>
  </StrictMode>,
)