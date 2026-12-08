import { createRoot } from 'react-dom/client'
import './index.css'
import './lib/install'
import App from './App'
import { DataProvider } from './data'

createRoot(document.getElementById('root')!).render(
  <DataProvider>
    <App />
  </DataProvider>,
)
