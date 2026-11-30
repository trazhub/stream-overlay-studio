import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './editor.css';
import { consumeTwitchRedirect } from './state/useTwitchCount';

consumeTwitchRedirect();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
