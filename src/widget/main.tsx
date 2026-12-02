import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { WidgetApp } from './WidgetApp';
import './widget.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary silent>
      <WidgetApp />
    </ErrorBoundary>
  </StrictMode>,
);
