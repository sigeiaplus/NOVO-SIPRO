import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundaryTela } from './components/ui/ErrorBoundaryTela.tsx';
import './index.css';
import {instalarMaiusculas} from './lib/maiusculas.ts';
import {instalarScrollbarFluida} from './lib/scrollbarFluida.ts';

instalarMaiusculas();
instalarScrollbarFluida();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundaryTela tela="SIREDE">
      <App />
    </ErrorBoundaryTela>
  </StrictMode>,
);
